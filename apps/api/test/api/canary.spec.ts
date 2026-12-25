import {
  createExecutionContext,
  env,
  introspectWorkflow,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { roomTable } from '@coderscreen/db/room.db';
import { eq } from 'drizzle-orm';
import { getServerByName } from 'partyserver';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { aiCanary } from '@/canary/ai';
import { CANARY } from '@/canary/fixtures';
import { runCanaryChecks } from '@/jobs';
import { CodeRunService } from '@/services/CodeRun.service';
import { captureEmails, db, stubCodeRunner } from './helpers';

// They poll for grading and for the recordings, like in production.
vi.setConfig({ testTimeout: 30_000 });

const run = async () => {
  await using finalizes = await introspectWorkflow(env.RECORDING_FINALIZE);
  await finalizes.modifyAll((m) => m.disableSleeps());
  const ctx = createExecutionContext();
  const failed = await runCanaryChecks(env, ctx);
  await waitOnExecutionContext(ctx);
  return failed;
};

/**
 * Stands in for running a room's code: reads the room's main.py and prints
 * what its `print("...")` would. `broken` makes it fail instead.
 */
function stubRoomRunner(opts: { broken?: boolean } = {}) {
  return vi.spyOn(CodeRunService.prototype, 'runCode').mockImplementation(async ({ roomId }) => {
    const doc = new Y.Doc();
    const room = await getServerByName(env.Room, roomId);
    Y.applyUpdate(doc, await room.encodeState());
    let text = '';
    doc.getMap<{ name: string }>('fs').forEach((entry, id) => {
      if (entry.name === 'main.py') text = doc.getText(`file:${id}`).toJSON();
    });
    const printed = /print\("(.*)"\)/.exec(text)?.[1] ?? '';
    return {
      success: !opts.broken,
      timestamp: new Date().toISOString(),
      stdout: opts.broken ? '' : `${printed}\n`,
      stderr: opts.broken ? 'Traceback: boom' : '',
      exitCode: opts.broken ? 1 : 0,
      elapsedTime: 1,
    };
  });
}

/** Stands in for OpenRouter; `content: ''` is a model that gives no reply. */
function stubAiReply(content = 'OK') {
  return vi.spyOn(aiCanary, 'reply').mockResolvedValue({ content, finishReason: 'stop' });
}

const canaryAttempts = () =>
  db()
    .select()
    .from(assessmentSubmissionTable)
    .where(eq(assessmentSubmissionTable.organizationId, CANARY.orgId));

describe('production checks', () => {
  it('pass when the assessment and interview flows work', async () => {
    stubCodeRunner((code) => code.includes('a + b'));
    stubRoomRunner();
    stubAiReply();
    const emails = captureEmails();

    expect(await run()).toEqual([]);

    // The attempt was graded from the best answer, not the broken final code.
    const attempts = await canaryAttempts();
    expect(attempts[attempts.length - 1]).toMatchObject({
      totalScore: 100,
      maxScore: 100,
      gradingError: null,
    });
    // The room is cleaned up, and the canary never emails anyone.
    const rooms = await db()
      .select()
      .from(roomTable)
      .where(eq(roomTable.organizationId, CANARY.orgId));
    expect(rooms).toHaveLength(0);
    expect(emails).toHaveLength(0);
  });

  it('report the assessment flow when grading is broken', async () => {
    stubCodeRunner(() => false);
    stubRoomRunner();
    stubAiReply();

    expect(await run()).toEqual(['assessment-flow']);
  });

  it('report the interview room when its code does not run', async () => {
    stubCodeRunner((code) => code.includes('a + b'));
    stubRoomRunner({ broken: true });
    stubAiReply();

    expect(await run()).toEqual(['interview-room']);
  });

  it('report the AI chat when the model gives no reply', async () => {
    stubCodeRunner((code) => code.includes('a + b'));
    stubRoomRunner();
    stubAiReply('');

    expect(await run()).toEqual(['ai-chat']);
  });

  it('report the AI chat when OpenRouter rejects the key', async () => {
    stubCodeRunner((code) => code.includes('a + b'));
    stubRoomRunner();
    vi.spyOn(aiCanary, 'reply').mockRejectedValue(new Error('401 User not found.'));

    expect(await run()).toEqual(['ai-chat']);
  });

  it('set up the canary org once and reuse it', async () => {
    stubCodeRunner((code) => code.includes('a + b'));
    stubRoomRunner();
    stubAiReply();

    expect(await run()).toEqual([]);
    expect(await run()).toEqual([]);
  }, 30_000);
});
