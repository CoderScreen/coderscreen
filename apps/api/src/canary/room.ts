import { getSandbox } from '@cloudflare/sandbox';
import { generateId } from '@coderscreen/common/id';
import { recordingTable } from '@coderscreen/db/recording.db';
import { roomTable } from '@coderscreen/db/room.db';
import { roomContentTable } from '@coderscreen/db/roomContent.db';
import { eq } from 'drizzle-orm';
import type { Context } from 'hono';
import { getServerByName } from 'partyserver';
import * as Y from 'yjs';
import { useDb } from '@/db/client';
import type { AppContext } from '@/index';
import { getSandboxId } from '@/lib/sandbox';
import { RecordingObjects } from '@/recording/objects';
import { LANGUAGE_CONFIG } from '@/sandbox/languageCommands';
import { CodeRunService } from '@/services/CodeRun.service';
import { CanaryFailure, expect, sleep, step } from './check';
import { CANARY } from './fixtures';

// Finishing a recording takes a few seconds, plus its retries.
const RECORDING_TIMEOUT_MS = 2 * 60 * 1000;

/** The text of the room's entry file (e.g. main.py), or null if there is none. */
function entryFileText(doc: Y.Doc, fileName: string): Y.Text | null {
  let fileId: string | null = null;
  doc.getMap<{ type: string; name: string; parentId: string | null }>('fs').forEach((entry, id) => {
    if (entry.type === 'file' && entry.name === fileName && entry.parentId === null) fileId = id;
  });
  return fileId ? doc.getText(`file:${fileId}`) : null;
}

/**
 * Runs an interview the way people do: write code and notes in a new room, run
 * the code in the sandbox, end the interview, then read back what was saved to
 * Postgres and check the interview's recording. Ending an interview losing the code and notes is what happened to
 * customers before, so that is the most important step.
 */
export async function checkInterviewRoom(ctx: Context<AppContext>) {
  const db = useDb(ctx);
  const env = ctx.env;
  const roomId = generateId('room');
  const marker = `canary-${Date.now().toString(36)}`;
  const fileName = LANGUAGE_CONFIG.python?.fileName ?? 'main.py';

  await step('create', () =>
    db.insert(roomTable).values({
      id: roomId,
      title: 'Canary',
      language: 'python',
      status: 'active',
      organizationId: CANARY.orgId,
      userId: CANARY.userId,
    })
  );

  const findRecording = () =>
    db
      .select()
      .from(recordingTable)
      .where(eq(recordingTable.roomId, roomId))
      .then((r) => r[0]);

  const room = await step('open', () => getServerByName(env.Room, roomId));

  try {
    // Edit like a browser: take the room's state, change it locally, send the diff.
    await step('edit', async () => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, await room.encodeState());
      const before = Y.encodeStateVector(doc);
      const code = entryFileText(doc, fileName);
      if (!code) throw new Error(`the new room has no ${fileName}`);
      doc.transact(() => {
        code.delete(0, code.length);
        code.insert(0, `print("${marker}")\n`);
        const notes = doc.getXmlFragment('instructions');
        notes.delete(0, notes.length);
        const paragraph = new Y.XmlElement('paragraph');
        paragraph.insert(0, [new Y.XmlText(`Notes ${marker}`)]);
        notes.insert(0, [paragraph]);
      });
      await room.applyUpdate(Y.encodeStateAsUpdate(doc, before));
    });

    const output = await step('run', () =>
      new CodeRunService(ctx).runCode({ roomId, language: 'python' })
    );
    expect(
      output.success && output.stdout.includes(marker),
      'run',
      'the code did not print what it should',
      { stdout: output.stdout.slice(0, 500), stderr: output.stderr.slice(0, 500) }
    );

    await step('end', async () => {
      await db.update(roomTable).set({ status: 'completed' }).where(eq(roomTable.id, roomId));
      await room.handleStatusUpdate('completed');
    });

    await step('saved', async () => {
      const row = await db
        .select({ rawContent: roomContentTable.rawContent, status: roomContentTable.status })
        .from(roomContentTable)
        .where(eq(roomContentTable.roomId, roomId))
        .then((r) => r[0]);
      if (!row) throw new Error('nothing was saved to Postgres');

      // Load it the way a room does when its own storage is gone.
      const saved = new Y.Doc();
      Y.applyUpdate(saved, new Uint8Array(Buffer.from(row.rawContent, 'base64')));
      const code = entryFileText(saved, fileName)?.toJSON() ?? '';
      const notes = saved.getXmlFragment('instructions').toString();
      if (!code.includes(marker)) throw new CanaryFailure('saved', 'the code was not saved');
      if (!notes.includes(marker)) throw new CanaryFailure('saved', 'the notes were not saved');
      if (row.status !== 'completed') {
        throw new CanaryFailure('saved', `saved status is ${row.status}, not completed`);
      }
    });

    // `ready` means the recording was replayed from R2 and ended on exactly
    // the document the room had.
    await step('recorded', async () => {
      const deadline = Date.now() + RECORDING_TIMEOUT_MS;
      let recording = await findRecording();
      while (recording?.status === 'recording' || recording?.status === 'finalizing') {
        if (Date.now() > deadline) break;
        await sleep(1000);
        recording = await findRecording();
      }
      expect(recording?.status === 'ready', 'recorded', 'the recording is not ready', {
        status: recording?.status ?? 'missing',
        problems: recording?.problems,
      });
    });
  } finally {
    const recording = await findRecording().catch(() => undefined);
    // Leave nothing behind: the room row (and its saved content), the room's
    // stored document, and the sandbox container.
    await room.purge().catch(() => {});
    if (recording) {
      await new RecordingObjects(env.RECORDINGS_BUCKET, CANARY.orgId, recording.id)
        .deleteAll()
        .catch(() => {});
    }
    await db
      .delete(roomTable)
      .where(eq(roomTable.id, roomId))
      .catch(() => {});
    await getSandbox(env.SANDBOX, getSandboxId(roomId), { normalizeId: true })
      .destroy()
      .catch(() => {});
  }
}
