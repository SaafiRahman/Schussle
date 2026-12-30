// Minimal Node typings for the scripts, so we don't need @types/node.
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string): void;
  export function existsSync(path: string): boolean;
  export function appendFileSync(path: string, data: string): void;
  export function mkdirSync(path: string, opts?: { recursive?: boolean }): void;
  export function readdirSync(path: string): string[];
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: string, opts?: { recursive?: boolean; force?: boolean }): void;
}
declare module 'node:child_process' {
  export function execFile(file: string, args: string[], opts: { maxBuffer?: number }, done: (err: Error | null, stdout: string) => void): unknown;
  export function execFileSync(file: string, args: string[], opts?: { stdio?: 'inherit' | 'pipe' }): unknown;
  export function spawn(file: string, args: string[]): { kill(): void };
  export function exec(command: string): unknown;
  export function spawnSync(file: string, args: string[], opts: { encoding: 'utf8' }): { status: number | null; stdout: string; stderr: string };
}
declare module 'node:os' {
  export function tmpdir(): string;
  export function homedir(): string;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
}
declare module 'node:crypto' {
  export function createHash(alg: string): { update(data: string): { digest(enc: 'hex'): string } };
  export function randomBytes(size: number): { toString(enc: 'hex'): string };
}
declare const process: { argv: string[]; exitCode?: number; env: Record<string, string | undefined>; execPath: string; platform: string; exit(code?: number): never; stdout: { write(s: string): void } };
