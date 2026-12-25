// The harness and the candidate's own print/console.log calls share stdout, so
// the harness wraps the return value in a marker. Random per run: the
// candidate's code can't collide with it by accident.
export function createReturnMarker(): string {
  return `__return_${crypto.randomUUID()}__`;
}

export interface HarnessOutput {
  /** The function's return value as the harness encoded it, or null if the code never got that far. */
  returned: string | null;
  /** Everything else on stdout: what the candidate's code printed. */
  consoleOutput: string;
}

export function splitHarnessOutput(stdout: string, marker: string): HarnessOutput {
  const start = stdout.indexOf(marker);
  const end = start === -1 ? -1 : stdout.indexOf(marker, start + marker.length);
  if (end === -1) return { returned: null, consoleOutput: stdout };

  const before = stdout.slice(0, start);
  // Python's print() ends the return value with a newline of its own.
  const after = stdout.slice(end + marker.length).replace(/^\r?\n/, '');
  return { returned: stdout.slice(start + marker.length, end), consoleOutput: before + after };
}
