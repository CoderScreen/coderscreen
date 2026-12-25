import { env, introspectWorkflow } from 'cloudflare:test';
import type { Id } from '@coderscreen/common/id';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { recordingBatchTable, recordingTable } from '@coderscreen/db/recording.db';
import { RECORDINGS_ROOT, type RecordingIndex, replayStream } from '@coderscreen/recording';
import { editorTextsKind } from '@coderscreen/recording/editor-texts';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeRecording } from '@/recording/finalize';
import { RecordingObjects } from '@/recording/objects';
import { sweepRecordings } from '@/recording/sweep';
import type { RecordBatchSchema } from '@/schema/assessment.zod';
import { AssessmentCodeRunService } from '@/services/AssessmentCodeRun.service';
import { addQuestion, addTestCases, createAssessment, createSubmission } from './factories';
import { apiClient, createOrg, db, minutesAgo, runCron, stubCodeRunner } from './helpers';

type Data = RecordBatchSchema['records'][number];

// Each attempt goes through grading and a Workflow, which takes CI a while.
vi.setConfig({ testTimeout: 20_000 });

// Saved code gets graded when an attempt ends.
beforeEach(() => {
  stubCodeRunner();
});

const emptyBatch = (recordingId: Id<'recording'>, writerId: string) => ({
  recordingId,
  writerId,
  seq: 0,
  records: [],
  firstMs: Date.now(),
  chars: 0,
  sentMs: Date.now(),
  receivedMs: Date.now(),
});

/** A candidate who has just agreed to be recorded and started. */
async function startAttempt({ agreedToRecording = true } = {}) {
  const org = await createOrg();
  const assessment = await createAssessment(org);
  const question = await addQuestion(org, assessment.id);
  await addTestCases(question.questionId);
  const sub = await createSubmission(org, {
    assessmentId: assessment.id,
    status: 'not_started',
    startedAt: null,
    submittedAt: null,
  });
  const take = apiClient().assessments[':subId'].take;
  const args = { param: { subId: sub.id }, query: { token: sub.accessToken } };
  const started = await take.start.$post({
    ...args,
    json: { selectedLanguage: 'python', agreedToRecording },
  });
  expect(started.status).toBe(200);
  await db()
    .update(assessmentSubmissionTable)
    .set({ startedAt: minutesAgo(1) })
    .where(eq(assessmentSubmissionTable.id, sub.id));

  const key = `${question.id}:python`;
  const recording = () =>
    db()
      .select()
      .from(recordingTable)
      .where(eq(recordingTable.assessmentSubmissionId, sub.id))
      .then((rows) => rows[0]);
  const serverEvents = async () => {
    const rows = await db()
      .select()
      .from(recordingBatchTable)
      .where(eq(recordingBatchTable.recordingId, (await recording()).id));
    return rows.filter((r) => r.writerId.startsWith('server-')).flatMap((r) => r.records);
  };
  /** One browser tab. `clockMs` is how far its clock is off. */
  const openTab = (clockMs = 0) => {
    const writerId = crypto.randomUUID();
    let seq = 0;
    return {
      skip: () => seq++,
      send: (records: Array<Pick<Data, 'stream' | 'data'> & { agoMs?: number }>) => {
        const sentAt = Date.now() + clockMs;
        return take.recording.$post({
          ...args,
          json: {
            writerId,
            seq: seq++,
            sentAt,
            records: records.map(({ agoMs = 0, ...r }) => ({ ...r, t: sentAt - agoMs })),
          },
        });
      },
    };
  };
  const set = (text: string): Pick<Data, 'stream' | 'data'> => ({
    stream: 'editor',
    data: { op: 'set', key, text },
  });
  const edit = (from: number, to: number, insert: string): Pick<Data, 'stream' | 'data'> => ({
    stream: 'editor',
    data: { op: 'edit', key, from, to, insert },
  });
  const event = (data: object): Pick<Data, 'stream' | 'data'> => ({ stream: 'events', data });

  return {
    org,
    sub,
    question,
    recording,
    serverEvents,
    openTab,
    set,
    edit,
    event,
    take,
    args,
    save: (code: string) =>
      take.save.$post({ ...args, json: { questionId: question.id, code } } as never),
    /** End the attempt and wait for its recording. */
    finish: async (end: () => Promise<unknown> = () => take.submit.$post(args)) => {
      await using finalizes = await introspectWorkflow(env.RECORDING_FINALIZE);
      await finalizes.modifyAll((m) => m.disableSleeps());
      const before = (await recording()).finalizeCount;
      await end();
      const finished = await vi.waitFor(
        async () => {
          const row = await recording();
          expect(row?.finalizeCount).toBe(before + 1);
          expect(['ready', 'incomplete', 'failed']).toContain(row?.status);
          return row;
        },
        { timeout: 15_000, interval: 100 }
      );
      const objects = new RecordingObjects(env.RECORDINGS_BUCKET, org.id, finished.id);
      const streams = await objects.listStreams();
      const meta = streams.find((s) => s.name === 'editor');
      const states: string[] = [];
      const times: number[] = [];
      const replayed =
        meta &&
        (await replayStream({
          kind: editorTextsKind,
          meta,
          source: objects,
          onRecord: (entry, _, state) => {
            states.push(state.get(key) ?? '');
            times.push(entry.t);
          },
        }));
      const index = (await (
        await env.RECORDINGS_BUCKET.get(`${RECORDINGS_ROOT}${org.id}/${finished.id}/index.json`)
      )?.json()) as RecordingIndex;
      return { recording: finished, streams, states, times, text: replayed?.state.get(key), index };
    },
  };
}

describe('recording an assessment', () => {
  it('rebuilds how the answer was written, with pastes, tab switches and test runs', async () => {
    const a = await startAttempt();
    const tab = a.openTab();
    await tab.send([
      { ...a.event({ type: 'join' }), agoMs: 5000 },
      { ...a.set('def f():\n'), agoMs: 5000 },
      { ...a.edit(9, 9, '  retur'), agoMs: 4000 },
      { ...a.edit(16, 16, 'n 1'), agoMs: 3000 },
    ]);
    await a.take.run.$post({
      ...a.args,
      json: { questionId: a.question.id as `aq_${string}`, code: 'GOOD' },
    });
    await tab.send([
      { ...a.event({ type: 'blur' }), agoMs: 2000 },
      a.event({ type: 'focus' }),
      a.event({ type: 'paste', chars: 12 }),
      a.edit(18, 19, '2 # pasted!!'),
    ]);
    await a.save('def f():\n  return 2 # pasted!!');
    const { recording, streams, states, index } = await a.finish();

    expect(recording).toMatchObject({ status: 'ready', problems: null, roomId: null });
    expect(states).toEqual([
      'def f():\n',
      'def f():\n  retur',
      'def f():\n  return 1',
      'def f():\n  return 2 # pasted!!',
    ]);
    expect(streams.map((s) => [s.name, s.trust])).toEqual([
      ['editor', 'client'],
      ['events', 'client'],
      ['server', 'server'],
    ]);
    expect(recording.summary?.assessment.data).toMatchObject({
      pastes: { count: 1, chars: 12, largest: 12 },
      away: { count: 1 },
      runs: 1,
      questions: { [a.question.id]: { edits: 3 } },
    });
    const labels = index.markers.map((m) => m.label);
    expect(labels).toEqual(
      expect.arrayContaining(['Pasted 12 characters', 'Ran tests: 3/3 passed', 'Left the tab'])
    );
    expect(labels).toContain('Submitted the assessment');
    expect(index.actors).toMatchObject([{ id: a.sub.candidateId, role: 'candidate' }]);
    // Everything is in R2 now.
    const left = await db()
      .select()
      .from(recordingBatchTable)
      .where(eq(recordingBatchTable.recordingId, recording.id));
    expect(left).toHaveLength(0);
  });

  it('is only done for candidates who agreed to it', async () => {
    const a = await startAttempt({ agreedToRecording: false });
    expect((await a.openTab().send([a.set('x')])).status).toBe(409);
    await a.take.submit.$post(a.args);
    expect(await a.recording()).toBeUndefined();
  });

  it("goes by our clock when the candidate's is wrong", async () => {
    const a = await startAttempt();
    const before = Date.now();
    for (const clockMs of [-3 * 3_600_000, 9 * 86_400_000]) {
      await a.openTab(clockMs).send([a.set('x')]);
    }
    const { recording } = await a.finish();
    expect(Date.parse(recording.startedAt ?? '')).toBeGreaterThan(before - 61_000);
    expect(Date.parse(recording.endedAt ?? '')).toBeLessThanOrEqual(Date.now());
  });

  it('keeps two tabs apart', async () => {
    const a = await startAttempt();
    const [one, two] = [a.openTab(), a.openTab()];
    await one.send([{ ...a.set('one'), agoMs: 900 }]);
    await two.send([{ ...a.set('second'), agoMs: 800 }]);
    await one.send([{ ...a.edit(3, 3, '!'), agoMs: 300 }]);
    await two.send([{ ...a.edit(6, 6, '?'), agoMs: 200 }]);
    await one.send([{ ...a.edit(4, 4, '!'), agoMs: 100 }]);
    await a.save('one!!');
    const { recording, states } = await a.finish();
    expect(states).toEqual(['one', 'second', 'one!', 'second?', 'one!!']);
    expect(recording.status).toBe('ready');
  });

  it('stores a batch once, however often and in whatever order it arrives', async () => {
    const a = await startAttempt();
    const writerId = crypto.randomUUID();
    const send = (seq: number, records: Array<Pick<Data, 'stream' | 'data'>>) =>
      a.take.recording.$post({
        ...a.args,
        json: {
          writerId,
          seq,
          sentAt: Date.now(),
          records: records.map((r) => ({ ...r, t: Date.now() - 1000 + seq })),
        },
      });
    for (const seq of [2, 0, 2, 1, 0]) {
      expect((await send(seq, [seq === 0 ? a.set('a') : a.edit(seq, seq, 'b')])).status).toBe(200);
    }
    const { text, recording } = await a.finish();
    expect(text).toBe('abb');
    expect(recording.status).toBe('ready');
  });

  it('says so when part of the attempt is missing', async () => {
    const a = await startAttempt();
    const tab = a.openTab();
    await tab.send([a.set('a')]);
    tab.skip();
    await tab.send([a.edit(1, 1, 'c')]);
    await a.save('abc');
    const { recording } = await a.finish();
    expect(recording.status).toBe('incomplete');
    expect(recording.problems).toEqual([
      { type: 'missing_batches', writerId: expect.any(String), from: 1, to: 1 },
      { type: 'saved_code_not_recorded', questionId: a.question.id },
    ]);
  });

  it('stops accepting batches once an attempt has stored too many', async () => {
    const a = await startAttempt();
    const { id } = await a.recording();
    await db()
      .insert(recordingBatchTable)
      .values(Array.from({ length: 6000 }, (_, seq) => ({ ...emptyBatch(id, 'full'), seq })));
    expect((await a.openTab().send([a.set('x')])).status).toBe(409);

    const b = await startAttempt();
    await db()
      .insert(recordingBatchTable)
      .values({ ...emptyBatch((await b.recording()).id, 'big'), chars: 19_999_990 });
    expect((await b.openTab().send([b.set('x')])).status).toBe(409);
    const c = await startAttempt();
    const { id: cId } = await c.recording();
    await db()
      .insert(recordingBatchTable)
      .values(
        Array.from({ length: 5998 }, (_, seq) => ({
          ...emptyBatch(cId, 'nearly'),
          seq,
        }))
      );
    const burst = await Promise.all(
      Array.from({ length: 12 }, () => c.openTab().send([c.set('x')]))
    );
    expect(burst.filter((res) => res.status === 200)).toHaveLength(2);

    // What the server saw always gets in.
    await b.take.run.$post({
      ...b.args,
      json: { questionId: b.question.id as `aq_${string}`, code: 'GOOD' },
    });
    await vi.waitFor(async () => expect(await b.serverEvents()).toHaveLength(1));
  });

  it('survives anything people can type or paste', async () => {
    const a = await startAttempt();
    const text = 'a\u0000b \ud83d half 👍 \u2028 "\\u0000"';
    expect((await a.openTab().send([a.set(text)])).status).toBe(200);
    expect((await a.finish()).text).toBe(text);
  });

  it('rejects data the page would never send', async () => {
    const a = await startAttempt();
    const bad = [
      a.edit(5, 1, 'x'),
      { stream: 'editor' as const, data: { op: 'set', key: 'k', text: 5 } },
      { stream: 'editor' as const, data: null },
      a.event({ type: 'run', passed: 3, total: 3 }),
      a.event({ type: 'paste', chars: 'lots' }),
      a.event({ type: 'language', language: 'x'.repeat(5000) }),
    ];
    for (const record of bad) {
      expect((await a.openTab().send([record])).status).toBe(400);
    }
    const wrongToken = await a.take.recording.$post({
      param: a.args.param,
      query: { token: 'nope' },
      json: {
        writerId: crypto.randomUUID(),
        seq: 0,
        sentAt: 0,
        records: [{ ...a.set('x'), t: 0 }],
      },
    });
    expect(wrongToken.status).toBe(401);
  });

  it('finishes when time runs out, with edits made after the last save', async () => {
    const a = await startAttempt();
    const tab = a.openTab();
    await tab.send([a.set('saved'), a.edit(5, 5, ' and more')]);
    await a.save('saved');
    const { recording, text } = await a.finish(async () => {
      await db()
        .update(assessmentSubmissionTable)
        .set({ startedAt: minutesAgo(30), expiresAt: new Date(Date.now() - 1000).toISOString() })
        .where(eq(assessmentSubmissionTable.id, a.sub.id));
      // The tab's last batch, just after the deadline.
      expect((await tab.send([a.edit(0, 0, '# ')])).status).toBe(200);
      await runCron('*/10 * * * *');
    });
    expect(recording.status).toBe('ready');
    expect(text).toBe('# saved and more');

    await db()
      .update(assessmentSubmissionTable)
      .set({ expiresAt: minutesAgo(2) })
      .where(eq(assessmentSubmissionTable.id, a.sub.id));
    expect((await tab.send([a.edit(0, 0, 'late')])).status).toBe(409);
  });

  it('is picked up by the daily sweep if finishing it never started', async () => {
    const a = await startAttempt();
    await a.openTab().send([a.set('x')]);
    const { recording } = await a.finish(async () => {
      await db()
        .update(assessmentSubmissionTable)
        .set({ status: 'submitted', submittedAt: minutesAgo(90), updatedAt: minutesAgo(90) })
        .where(eq(assessmentSubmissionTable.id, a.sub.id));
      await db()
        .update(recordingTable)
        .set({ updatedAt: minutesAgo(90) })
        .where(eq(recordingTable.assessmentSubmissionId, a.sub.id));
      await sweepRecordings(env, db());
    });
    expect(recording.status).toBe('ready');
  });

  it("keeps the time between edits exact, however slow each batch's trip was", async () => {
    const a = await startAttempt();
    const { id } = await a.recording();
    const start = Date.now() - 30_000;
    const writerId = crypto.randomUUID();
    // A clock an hour ahead, and trips of 2 s, 10 ms and 900 ms.
    const batch = (seq: number, at: number, tripMs: number, data: unknown) => ({
      ...emptyBatch(id, writerId),
      seq,
      records: [{ t: start + at + 3_600_000, stream: 'editor', data }],
      firstMs: start + at + 3_600_000,
      sentMs: start + at + 3_600_000,
      receivedMs: start + at + tripMs,
    });
    await db()
      .insert(recordingBatchTable)
      .values([
        batch(0, 0, 2000, a.set('').data),
        batch(1, 100, 10, a.edit(0, 0, 'a').data),
        batch(2, 5000, 900, a.edit(1, 1, 'b').data),
      ]);
    const { times } = await a.finish();
    expect(times.map((t) => t - start)).toEqual([10, 110, 5010]);
  });

  it('only counts someone as away when none of their tabs is showing', async () => {
    const a = await startAttempt();
    const [one, two] = [a.openTab(), a.openTab()];
    const ago = (s: number, type: string) => ({ ...a.event({ type }), agoMs: s * 1000 });
    // Two windows side by side; one is closed. Then a 5 s absence, a reload,
    // and leaving for good 10 s before the end.
    await two.send([ago(48, 'join'), ago(40, 'blur')]);
    await one.send([
      ago(50, 'join'),
      ago(30, 'blur'),
      ago(25, 'focus'),
      ago(20, 'blur'),
      ago(19, 'join'),
      ago(10, 'blur'),
    ]);
    const { recording } = await a.finish();
    const { away } = recording.summary?.assessment.data as { away: { count: number; ms: number } };
    expect(away.count).toBe(2);
    expect(away.ms).toBeGreaterThanOrEqual(15_000);
    expect(away.ms).toBeLessThan(17_000);
  });

  it('includes a test run that outlasts the attempt', async () => {
    const a = await startAttempt();
    await a.openTab().send([a.set('x')]);
    let release = () => {};
    // Only this attempt's run hangs: earlier tests' attempts may still be
    // getting graded, and they share one queue with every other test.
    vi.spyOn(AssessmentCodeRunService.prototype, 'runTestCases').mockImplementation(
      async ({ submissionId }) => {
        if (submissionId === a.sub.id) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return [];
      }
    );
    const run = a.take.run.$post({
      ...a.args,
      json: { questionId: a.question.id as `aq_${string}`, code: 'x' },
    });
    await vi.waitFor(async () => expect(await a.serverEvents()).toHaveLength(1));
    const { recording } = await a.finish();
    release();
    await run;
    expect(recording.summary?.assessment.data).toMatchObject({ runs: 1 });
    expect(await a.serverEvents()).toHaveLength(0);
  });

  it('is finished a week after someone abandons an attempt with no time limit', async () => {
    const a = await startAttempt();
    const { id } = await a.recording();
    await a.openTab().send([a.set('x')]);
    const longAgo = minutesAgo(8 * 24 * 60);
    await db()
      .update(assessmentSubmissionTable)
      .set({ expiresAt: null, startedAt: longAgo })
      .where(eq(assessmentSubmissionTable.id, a.sub.id));
    await db()
      .update(recordingTable)
      .set({ createdAt: longAgo, updatedAt: longAgo })
      .where(eq(recordingTable.id, id));

    // They worked on it today.
    await sweepRecordings(env, db());
    expect((await a.recording()).status).toBe('recording');

    await db()
      .update(recordingBatchTable)
      .set({ receivedMs: Date.parse(longAgo) })
      .where(eq(recordingBatchTable.recordingId, id));
    const { recording, text } = await a.finish(() => sweepRecordings(env, db()));
    expect(recording.status).toBe('ready');
    expect(text).toBe('x');

    // Coming back later doesn't replace what was recorded, and it shows.
    expect((await a.openTab().send([a.set('y')])).status).toBe(409);
    await a.save('y');
    const again = await a.finish();
    expect(again.text).toBe('x');
    expect(again.recording.problems).toEqual([
      { type: 'saved_code_not_recorded', questionId: a.question.id },
    ]);
  });

  it('remembers what was missing when it is finished again, and submits only finish it once', async () => {
    const a = await startAttempt();
    const tab = a.openTab();
    tab.skip();
    await tab.send([a.set('x')]);
    const { recording } = await a.finish(() =>
      Promise.all([a.take.submit.$post(a.args), a.take.submit.$post(a.args)])
    );
    expect(recording).toMatchObject({ status: 'incomplete', finalizeCount: 1 });
    await finalizeRecording(env, { recordingId: recording.id, run: 1 });
    expect((await a.recording()).problems).toEqual(recording.problems);

    // A run that has been overtaken leaves the result and the batches alone.
    await db().insert(recordingBatchTable).values(emptyBatch(recording.id, 'w'));
    await db()
      .update(recordingTable)
      .set({ finalizeCount: 2 })
      .where(eq(recordingTable.id, recording.id));
    await finalizeRecording(env, { recordingId: recording.id, run: 1 });
    const left = await db()
      .select()
      .from(recordingBatchTable)
      .where(
        and(
          eq(recordingBatchTable.recordingId, recording.id),
          eq(recordingBatchTable.writerId, 'w')
        )
      );
    expect(left).toHaveLength(1);
  });

  it('builds a very long attempt a piece at a time', async () => {
    const a = await startAttempt();
    const { id } = await a.recording();
    const writerId = crypto.randomUUID();
    const start = Date.now() - 50_000;
    let length = 0;
    await db()
      .insert(recordingBatchTable)
      .values(
        Array.from({ length: 400 }, (_, seq) => {
          const records = Array.from({ length: 20 }, (_, i) => ({
            t: start + seq * 100 + i,
            stream: 'editor',
            data: a.edit(length, length++, 'x').data,
          }));
          return {
            ...emptyBatch(id, writerId),
            seq,
            records,
            firstMs: records[0].t,
            chars: 40_000,
            sentMs: start,
            receivedMs: start,
          };
        })
      );
    const { recording, text, streams } = await a.finish();
    expect(recording.status).toBe('ready');
    expect(text).toBe('x'.repeat(8000));
    expect(streams[0].segments.length).toBeGreaterThan(1);
  });
});
