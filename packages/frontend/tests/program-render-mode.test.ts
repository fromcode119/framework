import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@fromcode119/core/client';
import { ProgramRenderMode } from '@/lib/ssr/program/program-render-mode';

const config = (value?: unknown) => ({ publicSettings: value === undefined ? {} : { ssr_renderer: value } });

describe('ProgramRenderMode', () => {
  it('draws natively when the site has no value of its own, or one nobody recognises', () => {
    expect(ProgramRenderMode.of({})).toBe(SystemConstants.SSR_RENDERER_NATIVE);
    expect(ProgramRenderMode.of(config())).toBe(SystemConstants.SSR_RENDERER_NATIVE);
    expect(ProgramRenderMode.of(config(''))).toBe(SystemConstants.SSR_RENDERER_NATIVE);
    expect(ProgramRenderMode.of(config('  '))).toBe(SystemConstants.SSR_RENDERER_NATIVE);
    expect(ProgramRenderMode.of(config(null))).toBe(SystemConstants.SSR_RENDERER_NATIVE);
    expect(ProgramRenderMode.of(config('something-else'))).toBe(SystemConstants.SSR_RENDERER_NATIVE);
  });

  it('keeps a value the operator chose', () => {
    expect(ProgramRenderMode.of(config('node'))).toBe(SystemConstants.SSR_RENDERER_NODE);
    expect(ProgramRenderMode.of(config('compare'))).toBe(SystemConstants.SSR_RENDERER_COMPARE);
    expect(ProgramRenderMode.of(config(' native '))).toBe(SystemConstants.SSR_RENDERER_NATIVE);
  });
});
