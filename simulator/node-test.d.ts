// The installed Node type definitions predate the built-in test runner, so the two modules the
// tests need are declared here. Delete this file once @types/node is a direct dependency.
declare module 'node:test' {
  export function test(name: string, run: () => void | Promise<void>): void;
  export function test(
    name: string,
    options: { skip?: boolean | string },
    run: () => void | Promise<void>,
  ): void;
}
declare module 'node:assert/strict' {
  const assert: typeof import('assert').strict;
  export default assert;
}
