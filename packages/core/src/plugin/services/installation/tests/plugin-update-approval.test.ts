import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BackupService } from '@core/management/backup-service';
import { PluginUpdateApproval } from '@core/plugin/services/installation/plugin-update-approval';
import { PluginConsentRequiredError } from '@core/plugin/consent/plugin-consent-required-error';
import { PluginConsentSet } from '@core/plugin/consent/plugin-consent-set';

/** A new version asking for more than was approved waits; the running one is never replaced or stopped. */
describe('PluginUpdateApproval', () => {
  let root = '';
  const logger: any = { warn: vi.fn(), info: vi.fn() };
  const running = { manifest: { slug: 'shop', version: '0.1.1', capabilities: ['database'] }, approvedCapabilities: ['database'] } as any;
  const next = { slug: 'shop', version: '0.1.2', capabilities: ['database', 'email'] } as any;
  const packageDir = (manifest: Record<string, unknown> = next) => {
    const dir = path.join(root, 'package');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'index.js'), 'new');
    return dir;
  };
  const setup = () => {
    const db = { update: vi.fn(async () => undefined) };
    const gate = { carryForward: vi.fn(async (_s: string, _m: unknown, approved: string[]) => approved), notify: vi.fn(async () => undefined) };
    const plugins = new Map([['shop', { ...running, approvedCapabilities: [...running.approvedCapabilities] }]]);
    return { db, gate, plugins, approval: new PluginUpdateApproval(plugins as any, db, gate as any, logger) };
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'update-approval-'));
    vi.spyOn(BackupService as any, 'getBackupsDir').mockReturnValue(path.join(root, 'backups'));
  });
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(root, { recursive: true, force: true }); });

  it('refuses to replace the running version, keeps the new one waiting and asks the admins once', async () => {
    const { approval, gate } = setup();
    await expect(approval.checkBeforeReplace(next, packageDir())).rejects.toSatisfy((error: unknown) => PluginConsentRequiredError.is(error));
    await expect(approval.checkBeforeReplace(next, packageDir())).rejects.toThrow();
    expect(PluginUpdateApproval.waiting('shop')?.version).toBe('0.1.2');
    expect(gate.notify).toHaveBeenCalledTimes(1);
    expect(gate.notify).toHaveBeenCalledWith(PluginUpdateApproval.TEMPLATE, expect.objectContaining({ version: '0.1.2', running: '0.1.1', missing: 'email' }));
  });

  it('ten versions waiting in a row: the newest waits, approving installs it, and the admins got one email', async () => {
    const { approval, gate } = setup();
    for (let patch = 2; patch <= 11; patch++) {
      const release = { ...next, version: `0.1.${patch}` };
      await approval.checkBeforeReplace(release, packageDir(release)).catch(() => undefined);
    }
    expect(PluginUpdateApproval.waiting('shop')?.version).toBe('0.1.11');
    expect(gate.notify).toHaveBeenCalledTimes(1);
    const dir = await approval.approve('shop', PluginConsentSet.of(next));
    expect(JSON.parse(fs.readFileSync(path.join(dir!, 'manifest.json'), 'utf8')).version).toBe('0.1.11');
  });

  it('lets an update through that asks for nothing new', async () => {
    const { approval } = setup();
    await expect(approval.checkBeforeReplace({ ...next, capabilities: ['database'] }, packageDir())).resolves.toBeUndefined();
    expect(PluginUpdateApproval.waiting('shop')).toBeNull();
  });

  it('approving exactly what it asks for records the approval and hands back the waiting version', async () => {
    const { approval, db, plugins } = setup();
    await approval.checkBeforeReplace(next, packageDir()).catch(() => undefined);
    await expect(approval.approve('shop', ['database'])).rejects.toSatisfy((error: unknown) => PluginConsentRequiredError.is(error));
    const dir = await approval.approve('shop', PluginConsentSet.of(next));
    expect(fs.readFileSync(path.join(dir!, 'index.js'), 'utf8')).toBe('new');
    expect(plugins.get('shop')!.approvedCapabilities).toEqual(PluginConsentSet.of(next));
    expect(db.update).toHaveBeenCalled();
    // Now approved, the same version is let through and nothing waits once it is in place.
    await expect(approval.checkBeforeReplace(next, dir!)).resolves.toBeUndefined();
    PluginUpdateApproval.clear('shop', '0.1.2');
    expect(PluginUpdateApproval.waiting('shop')).toBeNull();
  });

  it('keeps a waiting version newer than the one installed', async () => {
    const { approval } = setup();
    await approval.checkBeforeReplace(next, packageDir()).catch(() => undefined);
    PluginUpdateApproval.clear('shop', '0.1.1');
    expect(PluginUpdateApproval.waiting('shop')?.version).toBe('0.1.2');
  });

  it('does not let a package exempt itself by declaring bundled', async () => {
    const { approval } = setup();
    await expect(approval.checkBeforeReplace({ ...next, bundled: true }, packageDir())).rejects.toSatisfy((error: unknown) => PluginConsentRequiredError.is(error));
  });
});
