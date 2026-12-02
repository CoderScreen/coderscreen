/** A canary failure, labelled with the step that broke so issues group by it. */
export class CanaryFailure extends Error {
  constructor(
    readonly step: string,
    message: string,
    readonly details: Record<string, unknown> = {}
  ) {
    super(`${step}: ${message}`);
    this.name = 'CanaryFailure';
  }
}

/** Runs one step, turning any error it throws into a CanaryFailure for that step. */
export async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CanaryFailure) throw err;
    throw new CanaryFailure(name, err instanceof Error ? err.message : String(err));
  }
}

export function expect(condition: unknown, stepName: string, message: string, details = {}) {
  if (!condition) throw new CanaryFailure(stepName, message, details);
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
