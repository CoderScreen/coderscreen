import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { gunzip, gzip } from './bytes';
import type { Actor, RecordEntry, SegmentData, Trust } from './model';

export const FORMAT_VERSION = 1;

const MAGIC = [0x43, 0x53, 0x52, 0x53]; // "CSRS"

/** A segment written by a newer format than this reader knows. Readers skip it and report it. */
export class UnsupportedFormatError extends Error {
  constructor(readonly version: number) {
    super(`Unsupported recording format version ${version}`);
  }
}

/**
 * Records in a stream are kept in the order they happened, which is the order
 * that matters for replay (Yjs updates depend on earlier ones). Clamping
 * timestamps so they never go backwards keeps that order and the time order
 * the same even if a clock jumps.
 */
export function clampTimes(records: RecordEntry[], notBeforeMs = 0): RecordEntry[] {
  let prev = Math.max(0, Math.round(notBeforeMs));
  return records.map((record) => {
    prev = Math.max(prev, Math.round(record.t));
    return record.t === prev ? record : { ...record, t: prev };
  });
}

export function encodeRecords(records: RecordEntry[]): Uint8Array {
  const encoder = encoding.createEncoder();
  // Keyed by every detail, not just the id: a name or an agent's model can
  // change partway through.
  const actorIndex = new Map<string, number>();
  const actorOf = records.map((record) => {
    const key = JSON.stringify(record.actor);
    const index = actorIndex.get(key) ?? actorIndex.size;
    actorIndex.set(key, index);
    return index;
  });

  encoding.writeVarUint(encoder, actorIndex.size);
  for (const actor of actorIndex.keys()) encoding.writeVarString(encoder, actor);

  encoding.writeVarUint(encoder, records.length);
  const clamped = clampTimes(records);
  let prev = clamped[0]?.t ?? 0;
  encoding.writeVarUint(encoder, prev);
  clamped.forEach((record, i) => {
    encoding.writeVarUint(encoder, record.t - prev);
    encoding.writeVarUint(encoder, record.type);
    encoding.writeVarUint(encoder, actorOf[i]);
    encoding.writeVarUint8Array(encoder, record.payload);
    prev = record.t;
  });
  return encoding.toUint8Array(encoder);
}

export function decodeRecords(bytes: Uint8Array): RecordEntry[] {
  const decoder = decoding.createDecoder(bytes);
  const actorCount = decoding.readVarUint(decoder);
  const actors: Actor[] = [];
  for (let i = 0; i < actorCount; i++) {
    actors.push(JSON.parse(decoding.readVarString(decoder)) as Actor);
  }

  const count = decoding.readVarUint(decoder);
  let t = decoding.readVarUint(decoder);
  const records: RecordEntry[] = [];
  for (let i = 0; i < count; i++) {
    t += decoding.readVarUint(decoder);
    const type = decoding.readVarUint(decoder);
    const actor = actors[decoding.readVarUint(decoder)];
    const payload = decoding.readVarUint8Array(decoder);
    records.push({ t, type, actor, payload });
  }
  return records;
}

export async function encodeSegment(
  segment: Omit<SegmentData, 'formatVersion'>
): Promise<Uint8Array> {
  const encoder = encoding.createEncoder();
  for (const byte of MAGIC) encoding.writeUint8(encoder, byte);
  encoding.writeVarUint(encoder, FORMAT_VERSION);
  encoding.writeVarString(encoder, segment.kindId);
  encoding.writeVarString(encoder, segment.stream);
  encoding.writeVarUint(encoder, segment.seq);
  encoding.writeVarUint(encoder, Math.round(segment.startMs));
  encoding.writeVarUint(encoder, Math.round(segment.endMs));
  encoding.writeVarString(encoder, segment.trust);
  encoding.writeVarUint8Array(encoder, segment.snapshot);
  encoding.writeVarUint8Array(encoder, encodeRecords(segment.records));
  return gzip(encoding.toUint8Array(encoder));
}

export async function decodeSegment(compressed: Uint8Array): Promise<SegmentData> {
  const bytes = await gunzip(compressed);
  const decoder = decoding.createDecoder(bytes);
  for (const byte of MAGIC) {
    if (decoding.readUint8(decoder) !== byte) {
      throw new Error('Not a recording segment');
    }
  }
  const formatVersion = decoding.readVarUint(decoder);
  if (formatVersion > FORMAT_VERSION) {
    throw new UnsupportedFormatError(formatVersion);
  }
  return {
    formatVersion,
    kindId: decoding.readVarString(decoder),
    stream: decoding.readVarString(decoder),
    seq: decoding.readVarUint(decoder),
    startMs: decoding.readVarUint(decoder),
    endMs: decoding.readVarUint(decoder),
    trust: decoding.readVarString(decoder) as Trust,
    snapshot: decoding.readVarUint8Array(decoder),
    records: decodeRecords(decoding.readVarUint8Array(decoder)),
  };
}
