import { describe, expect, it } from 'vitest';
import { resolveStarterCode } from '@/sandbox/harnesses';

describe('starter code', () => {
  it('is blank in every allowed language when the question has no function', () => {
    const starter = resolveStarterCode(
      { functionName: '', parameters: [], returnType: 'null' },
      { php: '<?php\n' },
      ['python', 'java', 'php']
    );

    expect(starter).toEqual({ python: '', java: '', php: '<?php\n' });
  });

  it('is generated from the signature otherwise', () => {
    const starter = resolveStarterCode(
      { functionName: 'add', parameters: [{ name: 'a', type: 'int' }], returnType: 'int' },
      {},
      ['python']
    );

    expect(starter.python).toContain('def add(a: int) -> int:');
  });

  it('is blank when the author turns the stub off, even with a function', () => {
    const starter = resolveStarterCode(
      { functionName: 'add', parameters: [{ name: 'a', type: 'int' }], returnType: 'int' },
      {},
      ['python'],
      { blank: true }
    );

    expect(starter).toEqual({ python: '' });
  });
});
