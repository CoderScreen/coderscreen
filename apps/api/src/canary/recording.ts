import type { RecordingEntity } from '@coderscreen/db/recording.db';
import { expect, sleep } from './check';

/**
 * Waits for a recording to be finished. `ready` means it was replayed from R2
 * and matched what was saved without it.
 */
export async function expectRecorded(
  find: () => Promise<RecordingEntity | undefined>,
  timeoutMs: number
) {
  const deadline = Date.now() + timeoutMs;
  let recording = await find();
  while (recording?.status === 'recording' || recording?.status === 'finalizing') {
    if (Date.now() > deadline) break;
    await sleep(1000);
    recording = await find();
  }
  expect(recording?.status === 'ready', 'recorded', 'the recording is not ready', {
    status: recording?.status ?? 'missing',
    problems: recording?.problems,
  });
}
