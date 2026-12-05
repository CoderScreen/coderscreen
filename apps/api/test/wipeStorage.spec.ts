import { describe, expect, it } from 'vitest';
import { wipeStorage } from '@/partykit/internal/docStore';

describe('wipeStorage', () => {
  it('removes a pending alarm along with the stored data', async () => {
    const data = new Map<string, unknown>([['doc', new Uint8Array([1])]]);
    let alarm: number | null = Date.now() + 60_000;
    const storage = {
      deleteAll: async () => data.clear(),
      deleteAlarm: async () => {
        alarm = null;
      },
    } as unknown as DurableObjectStorage;

    await wipeStorage(storage);

    expect(data.size).toBe(0);
    expect(alarm).toBeNull();
  });
});
