import type { RecordBatchSchema } from '@coderscreen/api/schema/assessment';
import { type EditorTextRecord, editorTextsKind } from '@coderscreen/recording/editor-texts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type SendResult, SessionRecorder } from './sessionRecorder';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const replay = (batches: RecordBatchSchema[]) => {
  const texts = editorTextsKind.create();
  for (const { records } of [...batches].sort((a, b) => a.seq - b.seq)) {
    for (const { stream, data } of records) {
      if (stream !== 'editor') continue;
      editorTextsKind.apply(texts, data as EditorTextRecord, { id: 'c', kind: 'human' });
    }
  }
  return Object.fromEntries(texts);
};

describe('SessionRecorder', () => {
  it('sends changes that rebuild every answer', async () => {
    const batches: RecordBatchSchema[] = [];
    const recorder = new SessionRecorder(async (batch) => {
      batches.push(batch);
      return 'sent';
    });
    recorder.text('q1:python', 'def f():\n');
    recorder.text('q1:python', 'def f():\n  return 1');
    recorder.text('q1:python', 'def f():\n  return 1');
    expect(batches).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    recorder.text('q2:written', 'Because');
    recorder.text('q1:python', 'return 1 👍');
    recorder.text('q1:python', 'return 1 👎');
    recorder.flush();
    expect(replay(batches)).toEqual({ 'q1:python': 'return 1 👎', 'q2:written': 'Because' });
    expect(batches.map((b) => b.seq)).toEqual([0, 1]);
  });

  it('retries a failed batch while carrying on with new ones', async () => {
    const results: SendResult[] = ['retry', 'sent', 'sent'];
    const sent: RecordBatchSchema[] = [];
    const recorder = new SessionRecorder(async (batch) => {
      const result = results.shift() ?? 'sent';
      if (result === 'sent') sent.push(batch);
      return result;
    });
    recorder.text('q1:python', 'a');
    recorder.flush();
    await vi.advanceTimersByTimeAsync(1);
    recorder.text('q1:python', 'ab');
    await vi.advanceTimersByTimeAsync(6000);
    sent.sort((a, b) => b.seq - a.seq);
    expect(sent.map((b) => b.seq)).toEqual([1, 0]);
    expect(replay(sent)).toEqual({ 'q1:python': 'ab' });
    // Sent again with the time of the retry, so the server can still work out when.
    expect(sent[1].sentAt - sent[1].records[0].t).toBeGreaterThanOrEqual(5000);
  });

  it('gives up when the server says the attempt is not recorded', async () => {
    const send = vi.fn(async (): Promise<SendResult> => 'stop');
    const recorder = new SessionRecorder(send);
    recorder.text('q1:python', 'a');
    recorder.flush();
    await vi.advanceTimersByTimeAsync(1);
    recorder.text('q1:python', 'ab');
    recorder.event({ type: 'blur' });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('splits a long backlog', async () => {
    const batches: RecordBatchSchema[] = [];
    const recorder = new SessionRecorder(async (batch) => {
      batches.push(batch);
      return 'sent';
    });
    let text = '';
    for (let i = 0; i < 2500; i++) {
      text += 'x';
      recorder.text('q1:python', text);
    }
    const huge = 'y'.repeat(1_100_000);
    recorder.text('q1:python', huge);
    recorder.flush();
    expect(batches.every((b) => b.records.length <= 1000)).toBe(true);
    // At 6 bytes a character it still fits the server's 2 MB limit.
    expect(Math.max(...batches.map((b) => JSON.stringify(b).length))).toBeLessThan(330_000);
    expect(replay(batches)).toEqual({ 'q1:python': huge });

    recorder.text('q1:python', 'undone');
    recorder.flush();
    expect(replay(batches)).toEqual({ 'q1:python': 'undone' });
  });

  it('carries on after a batch the server cannot use', async () => {
    const sent: RecordBatchSchema[] = [];
    const results: SendResult[] = ['sent', 'rejected'];
    const recorder = new SessionRecorder(async (batch) => {
      const result = results.shift() ?? 'sent';
      if (result === 'sent') sent.push(batch);
      return result;
    });
    for (const text of ['a', 'ab', 'abc']) {
      recorder.text('q1:python', text);
      recorder.flush();
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(sent.map((b) => b.seq)).toEqual([0, 2]);
    expect(replay(sent)).toEqual({ 'q1:python': 'abc' });
  });

  it('sends waiting batches again when the page is about to close', async () => {
    let online = false;
    const sent: Array<{ seq: number; keepalive: boolean }> = [];
    const recorder = new SessionRecorder(async ({ seq }, { keepalive }) => {
      if (!online) throw new TypeError('Failed to fetch');
      sent.push({ seq, keepalive });
      return 'sent';
    });
    for (const text of ['a', 'ab', 'abc']) {
      recorder.text('q1:python', text);
      await vi.advanceTimersByTimeAsync(30_000);
    }
    online = true;
    recorder.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent.sort((a, b) => a.seq - b.seq)).toEqual(
      [0, 1, 2].map((seq) => ({ seq, keepalive: true }))
    );
  });

  it("doesn't use keepalive for ordinary retries", async () => {
    const used: boolean[] = [];
    const recorder = new SessionRecorder(async (_, { keepalive }) => {
      used.push(keepalive);
      return used.length < 3 ? 'retry' : 'sent';
    });
    recorder.text('q1:python', 'a');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(used).toEqual([true, false, false]);
  });
});
