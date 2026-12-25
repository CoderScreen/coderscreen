import * as Y from 'yjs';
import { sha256Hex } from '../bytes';
import { registerKind, type StreamKind, UnknownRecordTypeError } from '../kinds';

/**
 * A Yjs document, recorded as the V2 updates that built it. Updates depend on
 * earlier ones, so a stream must contain every update in order: skipping one
 * leaves the replay unable to apply anything that came after it.
 */
const UPDATE = 0;

export const yjsDocKind: StreamKind<Y.Doc, Uint8Array> = {
  id: 'yjs-doc@1',
  create: () => new Y.Doc(),
  encodeSnapshot: (doc) => Y.encodeStateAsUpdateV2(doc),
  loadSnapshot: (bytes) => {
    const doc = new Y.Doc();
    if (bytes.byteLength > 0) Y.applyUpdateV2(doc, bytes);
    return doc;
  },
  encodeRecord: (update) => ({ type: UPDATE, payload: update }),
  decodeRecord: (type, payload) => {
    if (type !== UPDATE) throw new UnknownRecordTypeError('yjs-doc@1', type);
    return payload;
  },
  apply: (doc, update, actor) => {
    Y.applyUpdateV2(doc, update, actor);
    return doc;
  },
  isIncomplete: (doc) => doc.store.pendingStructs !== null || doc.store.pendingDs !== null,
  // A Yjs snapshot is the state vector plus the delete set: it covers both
  // insertions and deletions, and doesn't depend on how the doc was built.
  fingerprint: (doc) => sha256Hex(Y.encodeSnapshotV2(Y.snapshot(doc))),
};

registerKind(yjsDocKind);
