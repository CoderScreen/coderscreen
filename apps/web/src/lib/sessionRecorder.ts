import type { RecordBatchSchema } from '@coderscreen/api/schema/assessment';
import type { KnownEvent } from '@coderscreen/recording';
import { diffText, type EditorTextRecord } from '@coderscreen/recording/editor-texts';

type BatchRecord = RecordBatchSchema['records'][number];
type Batch = Omit<RecordBatchSchema, 'sentAt'>;

/**
 * `rejected` means the server can't use this batch, `stop` that it doesn't
 * want any more: the attempt is over or isn't recorded.
 */
export type SendResult = 'sent' | 'retry' | 'rejected' | 'stop';

/** `keepalive` asks for a request that finishes even if the page closes. */
type Send = (batch: RecordBatchSchema, options: { keepalive: boolean }) => Promise<SendResult>;

const FLUSH_DELAY_MS = 5000;
const MAX_RETRY_DELAY_MS = 60_000;
const MAX_BATCH_RECORDS = 1000;
// Well under the server's 2 MB, at up to 6 bytes a character.
const MAX_BATCH_CHARS = 200_000;
const MAX_INSERT_CHARS = 100_000;

const textLength = ({ data }: BatchRecord) => {
  const { text, insert } = data as { text?: string; insert?: string };
  return (text ?? insert ?? '').length;
};

/**
 * Records how a candidate works on an assessment: every change to their
 * answers, and events like pastes. Batches are sent every few seconds and
 * retried until they arrive. Order doesn't matter, the server sorts by `seq`.
 *
 * It must never get in the candidate's way, so nothing here throws.
 */
export class SessionRecorder {
  private readonly writerId = crypto.randomUUID();
  private readonly texts = new Map<string, string>();
  private seq = 0;
  private queue: BatchRecord[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  /** Wakes batches that are waiting to be sent again. */
  private readonly retryNow = new Set<() => void>();

  constructor(private readonly send: Send) {}

  /** Tell it what an answer's text is now. Only the difference is recorded. */
  text(key: string, text: string) {
    const previous = this.texts.get(key);
    if (previous === text) return;
    this.texts.set(key, text);

    // A huge text goes in as several pieces, so each always fits in a batch.
    const { from, to, insert } = diffText(previous ?? '', text) ?? { from: 0, to: 0, insert: '' };
    const first = insert.slice(0, MAX_INSERT_CHARS);
    if (previous === undefined) this.add('editor', { op: 'set', key, text: first });
    else this.add('editor', { op: 'edit', key, from, to, insert: first });
    for (let done = MAX_INSERT_CHARS; done < insert.length; done += MAX_INSERT_CHARS) {
      const at = from + done;
      const piece = insert.slice(done, done + MAX_INSERT_CHARS);
      this.add('editor', { op: 'edit', key, from: at, to: at, insert: piece });
    }
  }

  event(event: KnownEvent) {
    this.add('events', event);
  }

  /** Send everything now, including what's waiting for another try. */
  flush() {
    this.sendQueue();
    for (const wake of this.retryNow) wake();
  }

  private add(stream: BatchRecord['stream'], data: EditorTextRecord | KnownEvent) {
    if (this.stopped) return;
    this.queue.push({ t: Date.now(), stream, data });
    this.timer ??= setTimeout(() => this.sendQueue(), FLUSH_DELAY_MS);
  }

  private sendQueue() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    while (this.queue.length > 0 && !this.stopped) {
      const records = this.takeBatch();
      void this.deliver({ writerId: this.writerId, seq: this.seq++, records });
    }
  }

  private takeBatch(): BatchRecord[] {
    let count = 1;
    let chars = textLength(this.queue[0]);
    while (count < Math.min(this.queue.length, MAX_BATCH_RECORDS)) {
      chars += textLength(this.queue[count]);
      if (chars > MAX_BATCH_CHARS) break;
      count++;
    }
    return this.queue.splice(0, count);
  }

  private async deliver(batch: Batch) {
    // Not on ordinary retries, in case that's why it failed.
    let keepalive = true;
    for (let delay = FLUSH_DELAY_MS; !this.stopped; delay *= 2) {
      const result = await this.send({ ...batch, sentAt: Date.now() }, { keepalive }).catch(
        () => 'retry'
      );
      if (result === 'sent') return;
      if (result === 'rejected') {
        // Later edits build on this one, so start over from the full text.
        this.texts.clear();
        return;
      }
      if (result === 'stop') {
        this.stopped = true;
        this.queue = [];
        this.flush();
        return;
      }
      keepalive = await this.waitToRetry(Math.min(delay, MAX_RETRY_DELAY_MS));
    }
  }

  /** Resolves to true when `flush` cut the wait short. */
  private waitToRetry(delay: number): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (woken: boolean) => {
        clearTimeout(timer);
        this.retryNow.delete(wake);
        resolve(woken);
      };
      const wake = () => finish(true);
      const timer = setTimeout(() => finish(false), delay);
      this.retryNow.add(wake);
    });
  }
}
