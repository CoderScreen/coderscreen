import {
  type Actor,
  buildSegment,
  decodeRecords,
  encodeRecords,
  type RecordEntry,
  SEGMENT_MAX_BYTES,
  SEGMENT_MAX_MS,
  type StreamKind,
  type StreamMeta,
} from '@coderscreen/recording';
import { RecordingObjects } from './objects';

const FLUSH_DELAY_MS = 1000;

export interface RecorderStream {
  name: string;
  kind: StreamKind;
}

type StreamRow = {
  next_seq: number;
  /** State at the last segment's end, where the pending records start from. */
  snapshot: ArrayBuffer;
  end_ms: number;
  /** Rows up to this id are being written to R2 as segment `next_seq`. */
  cut: number | null;
};

/**
 * Records a live session from inside a Durable Object.
 *
 * Records are buffered in memory and written to SQLite about once a second.
 * When a stream's pending rows span 5 minutes or 256 KB they become a segment
 * in R2. Which rows a segment covers is stored before the upload (`cut`), so
 * an object that dies halfway writes that same segment again on its next load
 * instead of losing or repeating records.
 *
 * Nothing here may break the session being recorded: `add` and `flush` report
 * their errors and stop recording rather than throw.
 */
export class LiveRecorder {
  private readonly sql: SqlStorage;
  private readonly buffers = new Map<string, RecordEntry[]>();
  private readonly pending = new Map<string, { firstMs: number; bytes: number }>();
  private objects: RecordingObjects | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private changed = false;

  constructor(
    private readonly ctx: DurableObjectState,
    private readonly bucket: R2Bucket,
    private readonly streams: RecorderStream[],
    private readonly onError: (err: unknown, step: string) => void
  ) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS rec_meta (key TEXT PRIMARY KEY, value TEXT)');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rec_streams (
      name TEXT PRIMARY KEY, next_seq INTEGER NOT NULL, snapshot BLOB NOT NULL,
      end_ms INTEGER NOT NULL, cut INTEGER)`);
    // No index on `stream`: index rows are billed as writes, and there are
    // only ever a few hundred rows here.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rec_pending (
      id INTEGER PRIMARY KEY, stream TEXT NOT NULL, first_ms INTEGER NOT NULL,
      bytes BLOB NOT NULL)`);
  }

  get recordingId(): string | null {
    return this.objects?.recordingId ?? null;
  }

  /** Whether anything was recorded since the recording was last finalized. */
  get hasChanges(): boolean {
    return this.changed || this.buffers.size > 0;
  }

  /** Carry on with the recording this object already has, if any. */
  resume(): boolean {
    const recordingId = this.getMeta('recordingId');
    const orgId = this.getMeta('orgId');
    if (!recordingId || !orgId) return false;
    this.objects = new RecordingObjects(this.bucket, orgId, recordingId);
    this.changed = this.getMeta('changed') !== null;
    for (const { name } of this.streams) this.countPending(name);
    return true;
  }

  /**
   * Start a recording from the streams' states right now. `existing` is what
   * R2 already holds, for an object that lost its storage.
   */
  begin(params: {
    orgId: string;
    recordingId: string;
    snapshots: Record<string, Uint8Array>;
    existing: StreamMeta[];
  }): void {
    this.ctx.storage.transactionSync(() => {
      this.setMeta('recordingId', params.recordingId);
      this.setMeta('orgId', params.orgId);
      for (const { name, kind } of this.streams) {
        const segments = params.existing.find((s) => s.name === name)?.segments ?? [];
        const last = segments[segments.length - 1];
        this.sql.exec(
          'INSERT OR REPLACE INTO rec_streams (name, next_seq, snapshot, end_ms, cut) VALUES (?, ?, ?, ?, NULL)',
          name,
          last ? last.seq + 1 : 0,
          params.snapshots[name] ?? kind.encodeSnapshot(kind.create()),
          last?.endMs ?? 0
        );
      }
    });
    this.resume();
  }

  /** Finish an upload that was cut short, and any segment that is overdue. */
  catchUp(): Promise<void> {
    return this.enqueue(async () => {
      await this.uploadCuts();
      this.cut(this.streams.filter(({ name }) => this.isDue(name)));
      await this.uploadCuts();
    });
  }

  add(stream: string, actor: Actor, record: unknown): void {
    if (!this.objects || this.stopped) return;
    try {
      const kind = this.streams.find((s) => s.name === stream)?.kind;
      if (!kind) throw new Error(`Unknown recording stream ${stream}`);
      const buffer = this.buffers.get(stream) ?? [];
      buffer.push({ t: Date.now(), actor, ...kind.encodeRecord(record) });
      this.buffers.set(stream, buffer);
      // The pending timer also keeps the object from hibernating before the flush.
      this.timer ??= setTimeout(() => this.flush(), FLUSH_DELAY_MS);
    } catch (err) {
      this.fail(err, 'add');
    }
  }

  /**
   * Write buffered records to storage. Call it before saving the live state,
   * so what's saved never contains a change the recording doesn't have.
   */
  flush(): void {
    if (this.stopped) return;
    try {
      this.writeBuffers();
    } catch (err) {
      this.fail(err, 'flush');
      return;
    }
    if (this.streams.some(({ name }) => this.isDue(name))) {
      this.ctx.waitUntil(this.catchUp().catch((err) => this.onError(err, 'upload')));
    }
  }

  /**
   * Upload everything recorded so far, then call `start`. `fingerprint` is
   * read at the same instant as the last record is taken, so the finished
   * recording can be checked against exactly where the live session was.
   */
  finalize(
    fingerprint: () => Promise<string>,
    start: (recordingId: string, fingerprint: string) => Promise<void>
  ): Promise<void> {
    return this.enqueue(async () => {
      await this.uploadCuts();
      if (this.stopped || !this.objects || !this.hasChanges) return;

      this.writeBuffers();
      this.cut(this.streams);
      const expected = fingerprint();
      this.setChanged(false);
      try {
        await this.uploadCuts();
        await start(this.objects.recordingId, await expected);
      } catch (err) {
        if (!this.stopped) this.setChanged(true);
        throw err;
      }
    });
  }

  /** Stop for good, dropping anything not written yet. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.buffers.clear();
  }

  private fail(err: unknown, step: string): void {
    this.stop();
    this.onError(err, step);
  }

  /** One job at a time, so segments are cut and written in order. */
  private enqueue(job: () => Promise<void>): Promise<void> {
    const next = this.queue.then(job);
    this.queue = next.catch(() => {});
    return next;
  }

  private writeBuffers(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.buffers.size === 0) return;
    if (!this.changed) this.setChanged(true);
    for (const [stream, records] of this.buffers) {
      const bytes = encodeRecords(records);
      const firstMs = records[0].t;
      this.sql.exec(
        'INSERT INTO rec_pending (stream, first_ms, bytes) VALUES (?, ?, ?)',
        stream,
        firstMs,
        bytes
      );
      const pending = this.pending.get(stream);
      this.pending.set(stream, {
        firstMs: pending?.firstMs ?? firstMs,
        bytes: (pending?.bytes ?? 0) + bytes.byteLength,
      });
    }
    this.buffers.clear();
  }

  private isDue(stream: string): boolean {
    const pending = this.pending.get(stream);
    if (!pending) return false;
    return Date.now() - pending.firstMs >= SEGMENT_MAX_MS || pending.bytes >= SEGMENT_MAX_BYTES;
  }

  private countPending(stream: string): void {
    const row = this.sql
      .exec<{ first_ms: number | null; bytes: number | null }>(
        'SELECT MIN(first_ms) AS first_ms, SUM(LENGTH(bytes)) AS bytes FROM rec_pending WHERE stream = ?',
        stream
      )
      .one();
    if (row.first_ms === null) this.pending.delete(stream);
    else this.pending.set(stream, { firstMs: row.first_ms, bytes: row.bytes ?? 0 });
  }

  /** Decide which rows each stream's next segment covers. */
  private cut(streams: RecorderStream[]): void {
    if (this.stopped) return;
    for (const { name } of streams) {
      this.sql.exec(
        `UPDATE rec_streams SET cut = (SELECT MAX(id) FROM rec_pending WHERE stream = rec_streams.name)
         WHERE name = ? AND cut IS NULL`,
        name
      );
    }
  }

  private async uploadCuts(): Promise<void> {
    for (const { name, kind } of this.streams) {
      if (this.stopped || !this.objects) return;
      const row = this.sql
        .exec<StreamRow>(
          'SELECT next_seq, snapshot, end_ms, cut FROM rec_streams WHERE name = ?',
          name
        )
        .toArray()[0];
      if (!row || row.cut === null) continue;

      const records = this.sql
        .exec<{ bytes: ArrayBuffer }>(
          'SELECT bytes FROM rec_pending WHERE stream = ? AND id <= ? ORDER BY id',
          name,
          row.cut
        )
        .toArray()
        .flatMap(({ bytes }) => decodeRecords(new Uint8Array(bytes)));
      const segment = await buildSegment({
        kind,
        stream: name,
        seq: row.next_seq,
        trust: 'server',
        snapshot: new Uint8Array(row.snapshot),
        records,
        notBeforeMs: row.end_ms,
      });
      await this.objects.putSegment(segment);

      if (this.stopped) return;
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('DELETE FROM rec_pending WHERE stream = ? AND id <= ?', name, row.cut);
        this.sql.exec(
          'UPDATE rec_streams SET next_seq = ?, snapshot = ?, end_ms = ?, cut = NULL WHERE name = ?',
          row.next_seq + 1,
          segment.nextSnapshot,
          segment.data.endMs,
          name
        );
      });
      this.countPending(name);
    }
  }

  private setChanged(changed: boolean): void {
    this.changed = changed;
    this.setMeta('changed', changed ? '1' : null);
  }

  private getMeta(key: string): string | null {
    const rows = this.sql.exec<{ value: string }>('SELECT value FROM rec_meta WHERE key = ?', key);
    return rows.toArray()[0]?.value ?? null;
  }

  private setMeta(key: string, value: string | null): void {
    if (value === null) this.sql.exec('DELETE FROM rec_meta WHERE key = ?', key);
    else this.sql.exec('INSERT OR REPLACE INTO rec_meta (key, value) VALUES (?, ?)', key, value);
  }
}
