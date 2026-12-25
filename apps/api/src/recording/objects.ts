import {
  type BuiltSegment,
  indexKey,
  type RecordingIndex,
  recordingPrefix,
  type SegmentSource,
  type StreamMeta,
  segmentKey,
  type Trust,
} from '@coderscreen/recording';

/** One recording's files in R2, which are the source of truth for what was recorded. */
export class RecordingObjects implements SegmentSource {
  constructor(
    private readonly bucket: R2Bucket,
    private readonly orgId: string,
    readonly recordingId: string
  ) {}

  /** Safe to repeat: a retried segment is rebuilt from the same records. */
  async putSegment({ data, bytes }: BuiltSegment): Promise<void> {
    await this.bucket.put(segmentKey(this.orgId, this.recordingId, data.stream, data.seq), bytes, {
      // Lets listStreams describe a recording without opening its segments.
      customMetadata: {
        kind: data.kindId,
        trust: data.trust,
        startMs: String(data.startMs),
        endMs: String(data.endMs),
        records: String(data.records.length),
      },
    });
  }

  async get(stream: string, seq: number): Promise<Uint8Array | null> {
    const object = await this.bucket.get(segmentKey(this.orgId, this.recordingId, stream, seq));
    return object ? new Uint8Array(await object.arrayBuffer()) : null;
  }

  async listStreams(): Promise<StreamMeta[]> {
    const prefix = recordingPrefix(this.orgId, this.recordingId);
    const streams = new Map<string, StreamMeta>();
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix, cursor, include: ['customMetadata'] });
      for (const { key, size, customMetadata: meta = {} } of page.objects) {
        const match = key.slice(prefix.length).match(/^([^/]+)\/(\d+)\.seg$/);
        if (!match) continue;
        const [, name, seq] = match;
        const stream: StreamMeta = streams.get(name) ?? {
          name,
          kind: meta.kind,
          trust: meta.trust as Trust,
          segments: [],
        };
        stream.segments.push({
          seq: Number(seq),
          startMs: Number(meta.startMs),
          endMs: Number(meta.endMs),
          bytes: size,
          records: Number(meta.records),
        });
        streams.set(name, stream);
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    // Keys are listed in order, and seq is zero-padded, so segments are sorted.
    return [...streams.values()];
  }

  async putIndex(index: RecordingIndex): Promise<void> {
    await this.bucket.put(indexKey(this.orgId, this.recordingId), JSON.stringify(index), {
      httpMetadata: { contentType: 'application/json' },
    });
  }

  async getIndex(): Promise<RecordingIndex | null> {
    const object = await this.bucket.get(indexKey(this.orgId, this.recordingId));
    return object?.json<RecordingIndex>() ?? null;
  }

  async deleteAll(): Promise<void> {
    const prefix = recordingPrefix(this.orgId, this.recordingId);
    for (;;) {
      const page = await this.bucket.list({ prefix });
      if (page.objects.length === 0) return;
      await this.bucket.delete(page.objects.map((object) => object.key));
    }
  }
}
