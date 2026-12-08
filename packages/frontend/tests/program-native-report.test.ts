import { describe, expect, it } from 'vitest';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { ProgramNativeReport } from '@/lib/ssr/program/program-native-report';

/** The counts the console shows beside the Renderer setting: per site, and for the program it runs now. */
describe('ProgramNativeReport', () => {
  const generation = (version: string) => ThemeSsrGeneration.from({ activeTheme: { slug: 'example-theme', version }, plugins: [] }, () => '');

  it('counts each site on its own', () => {
    const g = generation('1.0.0');
    ProgramNativeReport.page('site-a', 'compare', true, g);
    ProgramNativeReport.page('site-b', 'native', true, g);
    ProgramNativeReport.checked('site-a', 'identical', '/');
    ProgramNativeReport.checked('site-a', 'different', '/shop', 'html at character 120 (node 900, native 880 characters)');
    ProgramNativeReport.served('site-b', true);
    ProgramNativeReport.served('site-b', false);

    const a = ProgramNativeReport.recordOf('site-a');
    expect(a?.checks).toEqual({ identical: 1, different: 1, notRendered: 0, failed: 0 });
    expect(a?.lastDifferent?.path).toBe('/shop');
    expect(a?.lastDifferent?.where).toBe('html at character 120 (node 900, native 880 characters)');
    expect(a?.served).toEqual({ native: 0, node: 0 });
    expect(ProgramNativeReport.recordOf('site-b')?.served).toEqual({ native: 1, node: 1 });
  });

  it('starts the counts again when the site runs another generation', () => {
    ProgramNativeReport.page('site-c', 'compare', true, generation('1.0.0'));
    ProgramNativeReport.checked('site-c', 'different', '/a', 'html at character 1');
    ProgramNativeReport.page('site-c', 'compare', true, generation('1.0.1'));
    const record = ProgramNativeReport.recordOf('site-c');
    expect(record?.checks.different).toBe(0);
    expect(record?.lastDifferent).toBeNull();
  });

  it('keeps the setting of the latest page', () => {
    const g = generation('2.0.0');
    ProgramNativeReport.page('site-d', 'compare', true, g);
    ProgramNativeReport.page('site-d', 'native', false, g);
    expect(ProgramNativeReport.recordOf('site-d')?.mode).toBe('native');
    expect(ProgramNativeReport.recordOf('site-d')?.available).toBe(false);
  });
});
