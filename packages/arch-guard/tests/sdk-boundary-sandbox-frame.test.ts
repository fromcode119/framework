import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SdkBoundaryGuard } from '../src/sdk-boundary-guard';
import { GuardScope } from '../src/cli/guard-scope';

/**
 * A script written for a sandboxed frame's own window (kept in `sandbox/`) may give that frame a
 * storage: it never runs in the page. Only the browser-state patterns are waived there.
 */
describe('SdkBoundaryGuard and sandboxed frame scripts', () => {
  let root = '';

  const theme = (files: Record<string, string>): void => {
    root = mkdtempSync(path.join(tmpdir(), 'sdk-boundary-'));
    const dir = path.join(root, 'themes', 'demo');
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), body);
    }
    vi.stubEnv(GuardScope.ENV, dir);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    if (root) rmSync(root, { recursive: true, force: true });
  });

  it('does not report storage names in a script for a sandboxed frame', () => {
    theme({ 'src/lib/sandbox/frame.ts': "export class Frame { static script = '<script>window.localStorage; window.sessionStorage;</script>'; }\n" });
    expect(SdkBoundaryGuard.run()).toBe(0);
  });

  it('still reports page storage outside sandbox/', () => {
    theme({ 'src/lib/ui/frame.ts': "export class Frame { static best = () => localStorage.getItem('best'); }\n" });
    expect(SdkBoundaryGuard.run()).toBe(1);
  });

  it('does not report browser state in a head script, which runs before the SDK exists', () => {
    theme({ 'src/boot/head.ts': "export class Head { static member = () => document.cookie || localStorage.getItem('draft'); }\n" });
    expect(SdkBoundaryGuard.run()).toBe(0);
  });

  it('still reports browser state in another file beside the head script', () => {
    theme({ 'src/boot/menu.ts': "export class Menu { static open = () => localStorage.getItem('open'); }\n" });
    expect(SdkBoundaryGuard.run()).toBe(1);
  });

  it('still reports a forbidden framework import inside sandbox/', () => {
    theme({ 'src/lib/sandbox/frame.ts': "import { Something } from '@fromcode119/core';\nexport class Frame { static x = Something; }\n" });
    expect(SdkBoundaryGuard.run()).toBe(1);
  });

  it('still reports a hardcoded API path inside sandbox/', () => {
    theme({ 'src/lib/sandbox/frame.ts': "export class Frame { static p = '/api/v1/things'; }\n" });
    expect(SdkBoundaryGuard.run()).toBe(1);
  });
});
