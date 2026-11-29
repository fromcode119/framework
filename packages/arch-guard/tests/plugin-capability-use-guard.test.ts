import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PluginCapabilityUseGuard } from '../src/plugin-capability-use-guard';

describe('PluginCapabilityUseGuard', () => {
  it('refuses a guarded member the manifest does not declare (the onInit that took the shop down)', () => {
    const source = 'export async function onInit(context) {\n  await context.email.send({ to: "a" });\n}';
    const found = PluginCapabilityUseGuard.findUncovered(source, ['database', 'hooks']);
    expect(found).toEqual([expect.objectContaining({ line: 2, label: 'email.send', needs: ['email'] })]);
  });

  it('passes a member the manifest declares, including through a wildcard', () => {
    expect(PluginCapabilityUseGuard.findUncovered('ctx.email.send(x)', ['email'])).toEqual([]);
    expect(PluginCapabilityUseGuard.findUncovered('ctx.fetch(url)', ['*'])).toEqual([]);
    expect(PluginCapabilityUseGuard.findUncovered('context.db.find("t")', ['database'])).toEqual([]);
  });

  it('lets a plugin declare an email template without the email capability', () => {
    expect(PluginCapabilityUseGuard.findUncovered('context.email.registerTemplate(t)', [])).toEqual([]);
  });

  it('ignores comments', () => {
    expect(PluginCapabilityUseGuard.findUncovered('// context.fetch(url)', [])).toEqual([]);
  });

  it('checks every capability the plugin context guards, so it cannot fall behind the runtime', () => {
    const contextRoot = path.resolve(__dirname, '../../core/src/plugin');
    const files = [path.join(contextRoot, 'context.ts'), ...fs.readdirSync(path.join(contextRoot, 'context'))
      .filter((name) => name.endsWith('.ts')).map((name) => path.join(contextRoot, 'context', name))];
    const guarded = new Set<string>();
    for (const file of files) {
      for (const match of fs.readFileSync(file, 'utf8').matchAll(/handleViolation\('([a-z:]+)'\)/g)) guarded.add(match[1]!);
    }
    const checked = PluginCapabilityUseGuard.checkedCapabilities();
    const missing = [...guarded].filter((cap) => !checked.has(cap) && !PluginCapabilityUseGuard.NOT_CHECKED.has(cap));
    expect(missing).toEqual([]);
  });
});
