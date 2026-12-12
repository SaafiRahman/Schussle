// Minimal Node typings for the scripts, so we don't need @types/node.
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string): void;
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, opts?: { recursive?: boolean }): void;
  export function readdirSync(path: string): string[];
}
declare module 'node:child_process' {
  export function execFileSync(file: string, args: string[], opts?: { stdio?: 'inherit' | 'pipe' }): unknown;
}
declare module 'node:crypto' {
  export function createHash(alg: string): { update(data: string): { digest(enc: 'hex'): string } };
}
declare const process: { argv: string[]; exitCode?: number; env: Record<string, string | undefined>; execPath: string; exit(code?: number): never };
