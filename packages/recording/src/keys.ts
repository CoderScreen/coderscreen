/**
 * Object keys for recordings. The org id comes first so everything an org
 * owns can be found (and deleted) by one prefix.
 */
const ROOT = 'recordings/v1';

export const orgPrefix = (orgId: string) => `${ROOT}/${orgId}/`;

export const recordingPrefix = (orgId: string, recordingId: string) =>
  `${ROOT}/${orgId}/${recordingId}/`;

export const segmentKey = (orgId: string, recordingId: string, stream: string, seq: number) =>
  `${recordingPrefix(orgId, recordingId)}${stream}/${String(seq).padStart(6, '0')}.seg`;

export const indexKey = (orgId: string, recordingId: string) =>
  `${recordingPrefix(orgId, recordingId)}index.json`;

export const RECORDINGS_ROOT = `${ROOT}/`;
