const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const encodeJson = (value: unknown): Uint8Array => encoder.encode(JSON.stringify(value));

export const decodeJson = <T>(bytes: Uint8Array): T => JSON.parse(decoder.decode(bytes)) as T;

// Loosely typed because this is compiled against both the browser's and the
// Workers runtime's stream types, which don't quite agree.
type Transform = { readable: ReadableStream; writable: WritableStream };

async function pipe(bytes: Uint8Array, transform: Transform): Promise<Uint8Array> {
  const output: ReadableStream = new Blob([bytes as never]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(output).arrayBuffer());
}

export const gzip = (bytes: Uint8Array) => pipe(bytes, new CompressionStream('gzip'));

export const gunzip = (bytes: Uint8Array) => pipe(bytes, new DecompressionStream('gzip'));

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as never);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
