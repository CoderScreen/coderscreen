import type { Signature } from '@coderscreen/common/types';

export function buildStarter(signature: Signature): string {
  const params = signature.parameters.map((p) => p.name).join(', ');
  return `def ${signature.functionName}(${params})
  # your code here
end
`;
}

export function buildHarness(signature: Signature, returnMarker: string): string {
  return `

# --- harness (auto-appended) ---
require 'json'
__args = JSON.parse(STDIN.read)
print '${returnMarker}' + JSON.generate(${signature.functionName}(*__args)) + '${returnMarker}'
`;
}
