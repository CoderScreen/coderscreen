import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { Id } from '@coderscreen/common/id';
import { recordingTable } from '@coderscreen/db/recording.db';
import {
  type Actor,
  decodeSegment,
  RECORDINGS_ROOT,
  replayStream,
  StreamCursor,
  type StreamMeta,
} from '@coderscreen/recording';
import { yjsDocKind } from '@coderscreen/recording/yjs-doc';
import { eq } from 'drizzle-orm';
import { getServerByName } from 'partyserver';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as Y from 'yjs';
import { finalizeRecording } from '@/recording/finalize';
import { RecordingObjects } from '@/recording/objects';
import { LiveRecorder } from '@/recording/recorder';
import { sweepRecordings } from '@/recording/sweep';
import { createOrg, db, type TestOrg } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

const HOUR = 60 * 60 * 1000;

async function createRoom(org: TestOrg) {
  const res = await org.api.rooms.$post({
    json: { title: 'Recorded', language: 'python', notes: '' } as never,
  });
  const { id } = (await res.json()) as { id: Id<'room'> };
  return { id, stub: await getServerByName(env.Room, id) };
}

const recordingOf = (roomId: Id<'room'>) =>
  db()
    .select()
    .from(recordingTable)
    .where(eq(recordingTable.roomId, roomId))
    .then((rows) => rows[0]);

/** Wait for the finalize Workflow, which runs on its own like in production. */
async function finished(roomId: Id<'room'>, run = 1) {
  return vi.waitFor(
    async () => {
      const recording = await recordingOf(roomId);
      expect(recording.finalizeCount).toBe(run);
      expect(['ready', 'incomplete', 'failed']).toContain(recording.status);
      return recording;
    },
    { timeout: 15_000, interval: 100 }
  );
}

const objectsOf = (org: TestOrg, recordingId: string) =>
  new RecordingObjects(env.RECORDINGS_BUCKET, org.id, recordingId);

async function replay(org: TestOrg, recordingId: string) {
  const objects = objectsOf(org, recordingId);
  const meta = (await objects.listStreams()).find((s) => s.name === 'doc') as StreamMeta;
  return { meta, ...(await replayStream({ kind: yjsDocKind, meta, source: objects })) };
}

/** Edits the way a browser does: change a copy, send the difference. */
async function edit(stub: DurableObjectStub, change: (doc: Y.Doc) => void) {
  const room = stub as unknown as {
    encodeState(): Promise<Uint8Array>;
    applyUpdate(update: Uint8Array): Promise<void>;
  };
  const doc = new Y.Doc();
  Y.applyUpdate(doc, await room.encodeState());
  const before = Y.encodeStateVector(doc);
  change(doc);
  await room.applyUpdate(Y.encodeStateAsUpdate(doc, before));
}

const type = (stub: DurableObjectStub, text: string) =>
  edit(stub, (doc) => doc.getText('file:test').insert(doc.getText('file:test').length, text));

describe('recording an interview', () => {
  it('replays to exactly what the room had, with who did what', async () => {
    const org = await createOrg();
    const room = await createRoom(org);

    // A real websocket, so the edit is credited to the person behind it.
    const res = await room.stub.fetch('http://do/', {
      headers: { Upgrade: 'websocket', 'x-partykit-room': room.id },
    });
    const ws = res.webSocket;
    if (!ws) throw new Error('no websocket');
    ws.accept();
    const client = new Y.Doc();
    const send = (kind: number, body: Uint8Array, sync?: number) => {
      const parts = [kind, ...(sync === undefined ? [] : [sync])];
      const length: number[] = [];
      let n = body.length;
      while (n > 127) {
        length.push((n & 127) | 128);
        n >>>= 7;
      }
      ws.send(new Uint8Array([...parts, ...length, n, ...body]));
    };
    const awareness = new awarenessProtocol.Awareness(client);
    awareness.setLocalState({ user: { id: 'guest-1', name: 'Sam', email: '', color: '#000' } });
    send(1, awarenessProtocol.encodeAwarenessUpdate(awareness, [client.clientID]));
    client.on('update', (update: Uint8Array) => send(0, update, 2));
    client.getText('file:test').insert(0, 'print(1)');
    client.getArray('ai_chat_messages').push([{ role: 'user', content: 'What is a dict?' }]);
    // Not something our own page would ever send.
    client.getArray('ai_chat_messages').push([null, { role: 'user', content: 5 }]);
    client.getArray('executionHistory').push([{ success: true, exitCode: 0 }]);
    await vi.waitFor(async () => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, await room.stub.encodeState());
      expect(doc.getArray('executionHistory').length).toBe(1);
    });
    awareness.destroy();
    ws.close(1000);

    await org.api.rooms[':id'].end.$post({ param: { id: room.id } });
    const recording = await finished(room.id);
    expect(recording).toMatchObject({ status: 'ready', problems: null, organizationId: org.id });
    expect(recording.summary?.room.data).toEqual({
      runs: 1,
      aiPrompts: 2,
      typing: [{ actorId: 'guest-1', name: 'Sam', chars: 8 }],
    });
    expect(recording.summary?.events.data).toEqual({
      people: [{ actorId: 'guest-1', name: 'Sam' }],
    });

    const { state, issues } = await replay(org, recording.id);
    expect(issues).toEqual([]);
    const live = new Y.Doc();
    Y.applyUpdate(live, await room.stub.encodeState());
    expect(await yjsDocKind.fingerprint(state)).toBe(await yjsDocKind.fingerprint(live));

    const index = (await (
      await env.RECORDINGS_BUCKET.get(`${RECORDINGS_ROOT}${org.id}/${recording.id}/index.json`)
    )?.json()) as { markers: { label: string }[] };
    expect(index.markers.map((m) => m.label)).toEqual(
      expect.arrayContaining([
        'Sam joined',
        'Asked the AI: What is a dict?',
        'Ran the code',
        'Interview ended',
      ])
    );
  });

  it('finishes an interview nobody ended, and picks up again if they come back', async () => {
    const org = await createOrg();
    const room = await createRoom(org);
    await type(room.stub, 'first');

    // The last person left two hours ago.
    const leave = () =>
      runInDurableObject(room.stub, async (_, state) => {
        await state.storage.put('recordingDueAt', Date.now() - 1);
        await state.storage.setAlarm(Date.now() + HOUR);
      });
    await leave();
    await runDurableObjectAlarm(room.stub);
    expect((await finished(room.id)).status).toBe('ready');

    await type(room.stub, ' second');
    await leave();
    await runDurableObjectAlarm(room.stub);
    const recording = await finished(room.id, 2);
    expect(recording.status).toBe('ready');
    const { state, meta, issues } = await replay(org, recording.id);
    expect(issues).toEqual([]);
    expect(meta.segments.map((s) => s.seq)).toEqual([0, 1]);
    expect(state.getText('file:test').toString()).toBe('first second');
  });

  it('keeps an earlier alarm, and waits for the full two hours', async () => {
    const org = await createOrg();
    const room = await createRoom(org);
    const dueAt = Date.now() + HOUR;
    await runInDurableObject(room.stub, async (_, state) => {
      await state.storage.put('recordingDueAt', dueAt);
      await state.storage.setAlarm(Date.now() + 1000 * 60);
    });
    await runDurableObjectAlarm(room.stub);
    expect((await recordingOf(room.id)).status).toBe('recording');
    expect(await runInDurableObject(room.stub, (_, state) => state.storage.getAlarm())).toBe(dueAt);
  });

  it('retries later when the recording cannot be uploaded', async () => {
    const org = await createOrg();
    const room = await createRoom(org);
    await type(room.stub, 'keep me');
    const put = vi
      .spyOn(RecordingObjects.prototype, 'putSegment')
      .mockRejectedValue(new Error('R2 is down'));
    const ended = await org.api.rooms[':id'].end.$post({ param: { id: room.id } });
    expect(ended.status).toBe(200);
    await vi.waitFor(async () => {
      const due = await runInDurableObject(room.stub, (_, s) => s.storage.get('recordingDueAt'));
      expect(due).toBeGreaterThan(Date.now());
    });
    expect((await recordingOf(room.id)).status).toBe('recording');

    put.mockRestore();
    await runInDurableObject(room.stub, (_, s) => s.storage.put('recordingDueAt', Date.now() - 1));
    await runDurableObjectAlarm(room.stub);
    const recording = await finished(room.id);
    expect(recording.status).toBe('ready');
    const { state } = await replay(org, recording.id);
    expect(state.getText('file:test').toString()).toBe('keep me');
  });

  it("doesn't stop the interview when recording can't start", async () => {
    const org = await createOrg();
    vi.spyOn(LiveRecorder.prototype, 'begin').mockImplementation(() => {
      throw new Error('no recording today');
    });
    const room = await createRoom(org);
    await type(room.stub, 'still works');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, await room.stub.encodeState());
    expect(doc.getText('file:test').toString()).toBe('still works');
  });

  it('marks a recording with a missing segment incomplete', async () => {
    const org = await createOrg();
    const room = await createRoom(org);
    await type(room.stub, 'x');
    await org.api.rooms[':id'].end.$post({ param: { id: room.id } });
    const { id } = await finished(room.id);
    await env.RECORDINGS_BUCKET.delete(`${RECORDINGS_ROOT}${org.id}/${id}/doc/000000.seg`);
    await finalizeRecording(env, { recordingId: id, run: 1, fingerprints: { doc: 'x' } });
    expect(await recordingOf(room.id)).toMatchObject({
      status: 'incomplete',
      problems: [{ type: 'final_state_mismatch', stream: 'doc' }],
    });
  });

  it("deletes a room's recording with the room, and sweeps up anything left", async () => {
    const org = await createOrg();
    const room = await createRoom(org);
    const kept = await createRoom(org);
    for (const { id, stub } of [room, kept]) {
      await type(stub, 'x');
      await org.api.rooms[':id'].end.$post({ param: { id } });
      await finished(id);
    }
    const files = async () =>
      (await env.RECORDINGS_BUCKET.list({ prefix: `${RECORDINGS_ROOT}${org.id}/` })).objects.length;
    const { id: keptId } = await recordingOf(kept.id);
    const all = await files();
    await org.api.rooms[':id'].$delete({ param: { id: room.id } });
    await vi.waitFor(async () => expect(await files()).toBeLessThan(all));
    expect(await recordingOf(room.id)).toBeUndefined();

    const left = await files();
    await env.RECORDINGS_BUCKET.put(`${RECORDINGS_ROOT}${org.id}/rec_gone/doc/000000.seg`, 'x');
    await sweepRecordings(env, db());
    expect(await files()).toBe(left);
    expect((await replay(org, keptId)).issues).toEqual([]);
  });
});

describe('LiveRecorder', () => {
  const alice: Actor = { id: 'a', kind: 'human', name: 'Alice' };

  /** A recorder in its own object, with a document it records. */
  async function withRecorder(
    fn: (tools: {
      doc: Y.Doc;
      objects: RecordingObjects;
      open: () => LiveRecorder;
      errors: unknown[];
    }) => Promise<void>
  ) {
    const orgId = `org_${crypto.randomUUID()}`;
    const stub = env.PrivateRoom.get(env.PrivateRoom.newUniqueId());
    await runInDurableObject(stub, async (_, ctx) => {
      const doc = new Y.Doc();
      const errors: unknown[] = [];
      let current: LiveRecorder | undefined;
      const open = () => {
        const recorder = new LiveRecorder(
          ctx,
          env.RECORDINGS_BUCKET,
          [{ name: 'doc', kind: yjsDocKind }],
          (err) => errors.push(err)
        );
        if (!recorder.resume()) {
          const snapshots = { doc: yjsDocKind.encodeSnapshot(doc) };
          recorder.begin({ orgId, recordingId: 'rec_1', snapshots, existing: [] });
        }
        current = recorder;
        return recorder;
      };
      doc.on('updateV2', (update: Uint8Array) => current?.add('doc', alice, update));
      await fn({
        doc,
        errors,
        open,
        objects: new RecordingObjects(env.RECORDINGS_BUCKET, orgId, 'rec_1'),
      });
    });
  }

  const check = async (objects: RecordingObjects, doc: Y.Doc) => {
    const [meta] = await objects.listStreams();
    const { state, issues } = await replayStream({ kind: yjsDocKind, meta, source: objects });
    expect(issues).toEqual([]);
    expect(await yjsDocKind.fingerprint(state)).toBe(await yjsDocKind.fingerprint(doc));
    return meta;
  };
  const finalize = (recorder: LiveRecorder, doc: Y.Doc) =>
    recorder.finalize(
      () => yjsDocKind.fingerprint(doc),
      async () => {}
    );

  it('splits a long session, and can seek to any moment of it', async () => {
    await withRecorder(async ({ doc, objects, open, errors }) => {
      const recorder = open();
      let now = Date.now();
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      const seen: Array<[number, string]> = [];
      for (let i = 0; i < 40; i++) {
        now += 30_000;
        doc.getText('t').insert(0, String.fromCharCode(97 + (i % 26)));
        seen.push([now, doc.getText('t').toString()]);
        recorder.flush();
        await recorder.catchUp();
      }
      await finalize(recorder, doc);
      expect(errors).toEqual([]);
      const meta = await check(objects, doc);
      expect(meta.segments.length).toBeGreaterThan(2);

      const cursor = new StreamCursor(yjsDocKind, meta, async (seq) => {
        const bytes = await objects.get('doc', seq);
        return bytes && decodeSegment(bytes);
      });
      for (const [t, text] of [seen[35], seen[3], seen[20], seen[0], seen[39]]) {
        const result = await cursor.seek(t);
        expect(result.status === 'ok' && result.state.getText('t').toString()).toBe(text);
      }
    });
  });

  it('loses and repeats nothing when it dies during an upload', async () => {
    await withRecorder(async ({ doc, objects, open }) => {
      const first = open();
      doc.getText('t').insert(0, 'before');
      const put = RecordingObjects.prototype.putSegment;
      for (const reachedR2 of [false, true]) {
        const spy = vi
          .spyOn(RecordingObjects.prototype, 'putSegment')
          .mockImplementation(async function (this: RecordingObjects, segment) {
            if (reachedR2) await put.call(this, segment);
            throw new Error('died');
          });
        await expect(finalize(reachedR2 ? open() : first, doc)).rejects.toThrow('died');
        spy.mockRestore();
        const next = open();
        doc.getText('t').insert(0, 'more ');
        next.flush();
        await next.catchUp();
        await finalize(next, doc);
        await check(objects, doc);
        if (!reachedR2) doc.getText('t').insert(0, 'again ');
        next.flush();
      }
      expect(doc.getText('t').toString()).toBe('more again more before');
    });
  });

  it('includes edits made while it is finishing in the next run, not half of them in this one', async () => {
    await withRecorder(async ({ doc, objects, open }) => {
      const recorder = open();
      doc.getText('t').insert(0, 'a');
      let atCut = '';
      await recorder.finalize(
        () => yjsDocKind.fingerprint(doc),
        async (_, fingerprint) => {
          atCut = fingerprint;
          doc.getText('t').insert(0, 'late');
        }
      );
      const [meta] = await objects.listStreams();
      const { state } = await replayStream({ kind: yjsDocKind, meta, source: objects });
      expect(await yjsDocKind.fingerprint(state)).toBe(atCut);
      expect(recorder.hasChanges).toBe(true);
      await finalize(recorder, doc);
      await check(objects, doc);
      expect(recorder.hasChanges).toBe(false);
    });
  });
});

describe('playing an interview back', () => {
  const getRecording = async (org: TestOrg, id: Id<'room'>) =>
    (await org.api.rooms[':id'].recording.$get({ param: { id } })).json();
  const getSegment = (org: TestOrg, id: string, seq: string) =>
    org.api.recordings[':id'].streams[':stream'].segments[':seq'].$get({
      param: { id, stream: 'doc', seq },
    });

  it('serves a finished recording to its organization only', async () => {
    const [org, other] = await Promise.all([createOrg(), createOrg()]);
    const room = await createRoom(org);
    await type(room.stub, 'hello');
    expect(await getRecording(org, room.id)).toMatchObject({ status: 'recording', index: null });
    expect(await (await org.api.rooms.recorded.$get()).json()).toEqual([]);

    await org.api.rooms[':id'].end.$post({ param: { id: room.id } });
    const { id } = await finished(room.id);
    const recording = await getRecording(org, room.id);
    expect(recording?.index?.markers.map((m) => m.type)).toContain('ended');
    expect(await (await org.api.rooms.recorded.$get()).json()).toEqual([room.id]);

    const res = await getSegment(org, id, '0');
    const segment = await decodeSegment(new Uint8Array(await res.arrayBuffer()));
    expect(segment.records.length).toBe(
      recording?.streams.find((s) => s.name === 'doc')?.segments[0].records
    );
    expect((await getSegment(org, id, '99')).status).toBe(404);

    expect(await getRecording(other, room.id)).toBeNull();
    expect(await (await other.api.rooms.recorded.$get()).json()).toEqual([]);
    expect((await getSegment(other, id, '0')).status).toBe(404);
  });
});
