import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Signature } from '@coderscreen/common/types';
import type { AssessmentLanguage } from '@coderscreen/db/assessment.db';
import { afterAll, describe, expect, it } from 'vitest';
import { getHarness, preprocessCandidateCode } from '@/sandbox/harnesses';
import { splitHarnessOutput } from '@/sandbox/harnessOutput';

const signature: Signature = {
  functionName: 'add',
  parameters: [
    { name: 'a', type: 'int' },
    { name: 'b', type: 'int' },
  ],
  returnType: 'int',
};
const MARKER = '__return_test__';
const dir = mkdtempSync(join(tmpdir(), 'harness-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function run(language: AssessmentLanguage, command: string, file: string, code: string) {
  const path = join(dir, file);
  const harness = getHarness(language);
  if (!harness) throw new Error(`no harness for ${language}`);
  writeFileSync(
    path,
    preprocessCandidateCode(code, language) + harness.buildHarness(signature, MARKER)
  );
  const result = spawnSync(command, [path], {
    input: '[1, 2]',
    encoding: 'utf8',
    // CI forces colors, which the sandbox doesn't.
    env: { ...process.env, FORCE_COLOR: undefined },
  });
  return { status: result.status, ...splitHarnessOutput(result.stdout, MARKER) };
}

const isInstalled = (command: string) => !spawnSync(command, ['--version']).error;

const PRINTING: [AssessmentLanguage, string, string, string][] = [
  ['javascript', 'node', 'p.cjs', 'function add(a, b) { console.log("debug", a); return a + b; }'],
  [
    'typescript',
    'node',
    'p.cts',
    'function add(a: number, b: number) { console.log("debug", a); return a + b; }',
  ],
  ['python', 'python3', 'p.py', 'def add(a, b):\n    print("debug", a)\n    return a + b\n'],
  ['ruby', 'ruby', 'p.rb', 'def add(a, b)\n  puts "debug #{a}"\n  a + b\nend\n'],
  [
    'php',
    'php',
    'p.php',
    '<?php\nfunction add($a, $b) { echo "debug $a\\n"; return $a + $b; }\n?>\n',
  ],
];

// Starting an interpreter can take seconds on a cold machine.
describe('test harness', { timeout: 20_000 }, () => {
  for (const [language, command, file, code] of PRINTING) {
    it.skipIf(!isInstalled(command))(`keeps ${language} prints apart from the return value`, () => {
      const result = run(language, command, file, code);

      expect(result.returned).toBe('3');
      expect(result.consoleOutput).toBe('debug 1\n');
    });
  }

  it('keeps output printed after the function returned', () => {
    const result = run(
      'javascript',
      'node',
      'late.cjs',
      'function add(a, b) { setTimeout(() => console.log("late"), 1); return a + b; }'
    );

    expect(result.returned).toBe('3');
    expect(result.consoleOutput).toBe('late\n');
  });

  it('reports a function that returns nothing', () => {
    const result = run('javascript', 'node', 'void.cjs', 'function add() {}');

    expect(result.returned).toBe('undefined');
    expect(result.consoleOutput).toBe('');
  });

  it('has no return value when the code crashes, but keeps what it printed', () => {
    const result = run(
      'javascript',
      'node',
      'crash.cjs',
      'function add() { console.log("before"); throw new Error("boom"); }'
    );

    expect(result.status).not.toBe(0);
    expect(result.returned).toBeNull();
    expect(result.consoleOutput).toBe('before\n');
  });
});
