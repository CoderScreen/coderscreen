import { decodeSegment, type SegmentData, type StreamMeta } from '@coderscreen/recording';
import { apiClient } from '@/query/client';

const PARALLEL_DOWNLOADS = 8;

export interface LoadedRecording {
  streams: StreamMeta[];
  /** Null for a segment that's missing or can't be read. */
  segment: (stream: string, seq: number) => SegmentData | null;
  /** When every change was made, in order. */
  times: number[];
}

async function download(recordingId: string, stream: string, seq: number) {
  const response = await apiClient.recordings[':id'].streams[':stream'].segments[':seq'].$get({
    param: { id: recordingId, stream, seq: String(seq) },
  });
  // Gone for good: play around it. Anything else is worth telling the viewer about.
  const status: number = response.status;
  if (status === 404) return null;
  if (!response.ok) throw new Error(`Failed to load the recording (${status})`);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Download a whole recording. An hour of interview is a few hundred KB, and
 * having all of it makes every jump instant and shows where the activity was.
 */
export async function loadRecording(
  recordingId: string,
  streams: StreamMeta[],
  options: {
    onProgress?: (done: number, total: number) => void;
    fetchSegment?: typeof download;
  } = {}
): Promise<LoadedRecording> {
  const { onProgress, fetchSegment = download } = options;
  const wanted = streams.flatMap(({ name, segments }) =>
    segments.map(({ seq }) => ({ name, seq }))
  );
  const loaded = new Map<string, SegmentData>();
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const { name, seq } = wanted[next++];
      const bytes = await fetchSegment(recordingId, name, seq);
      const segment = bytes && (await decodeSegment(bytes).catch(() => null));
      if (segment) loaded.set(`${name}/${seq}`, segment);
      onProgress?.(++done, wanted.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));

  const times: number[] = [];
  for (const segment of loaded.values()) for (const record of segment.records) times.push(record.t);
  return {
    streams,
    segment: (stream, seq) => loaded.get(`${stream}/${seq}`) ?? null,
    times: times.sort((a, b) => a - b),
  };
}
