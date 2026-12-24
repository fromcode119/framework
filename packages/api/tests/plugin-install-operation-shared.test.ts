import { describe, expect, it } from 'vitest';
import { PluginInstallOperationService } from '@api/services/plugin-install-operation-service';

/** Two workers sharing one store: the admin's progress poll finds the operation whichever worker it reaches. */
describe('plugin install progress across api workers', () => {
  const store = () => {
    const values = new Map<string, unknown>();
    return {
      get: async (key: string) => (values.has(key) ? JSON.parse(JSON.stringify(values.get(key))) : null),
      set: async (key: string, value: unknown) => { values.set(key, JSON.parse(JSON.stringify(value))); },
    };
  };

  it('another worker reads the running and the finished operation', async () => {
    const shared = store();
    const running = new (PluginInstallOperationService as any)() as PluginInstallOperationService;
    const polled = new (PluginInstallOperationService as any)() as PluginInstallOperationService;
    running.useSharedStore(shared);
    polled.useSharedStore(shared);
    let finish!: () => void;
    const operation = running.start('finance', 'marketplace install', async (report) => {
      report({ phase: 'running-migrations', message: 'Running migration x', messageKey: 'runningMigration', messageParams: { migrationName: 'x' }, pluginSlug: 'finance', migrationName: 'x' });
      await new Promise<void>((resolve) => { finish = resolve; });
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await polled.get(operation.id)).toMatchObject({ status: 'running', phase: 'running-migrations', migrationNames: ['x'], messageKey: 'runningMigration', messageParams: { migrationName: 'x' } });
    finish();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await polled.get(operation.id)).toMatchObject({ status: 'completed', phase: 'completed' });
  });

  it('a batch that only held updates for the core finishes as held, carrying the summary', async () => {
    const worker = new (PluginInstallOperationService as any)() as PluginInstallOperationService;
    const heldForCore = { slugs: ['sample-a'], required: '0.2.721', running: '0.2.700' };
    const operation = worker.start('all', 'marketplace update-all', async (report) => {
      report({ phase: 'held-for-core', message: 'held', messageKey: 'updatesHeldForCore', pluginSlug: 'all', heldForCore });
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    // Overwriting the phase with 'completed' made the console report "0 updates installed" beside the notice.
    expect(await worker.get(operation.id)).toMatchObject({ status: 'completed', phase: 'held-for-core', heldForCore });
  });

  it('another worker finds the running batch without knowing its id, until it ends', async () => {
    const shared = store();
    const running = new (PluginInstallOperationService as any)() as PluginInstallOperationService;
    const asked = new (PluginInstallOperationService as any)() as PluginInstallOperationService;
    running.useSharedStore(shared);
    asked.useSharedStore(shared);
    let finish!: () => void;
    const operation = running.start('all', 'automatic plugin update', async (report) => {
      report({ phase: 'updating-plugin', message: 'x', messageKey: 'updatingPlugin', messageParams: { remaining: 1, pluginSlug: 'sample-a', version: '1.1.0' }, pluginSlug: 'sample-a', targets: { 'sample-a': '1.1.0' } });
      report({ phase: 'downloading-package', message: 'y', messageKey: 'downloading', pluginSlug: 'sample-a' });
      await new Promise<void>((resolve) => { finish = resolve; });
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await asked.runningBatch()).toMatchObject({ id: operation.id, targets: { 'sample-a': '1.1.0' }, phase: 'downloading-package', batchStep: { remaining: 1, pluginSlug: 'sample-a' } });
    finish();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await asked.runningBatch()).toBeNull();
  });

  it('without a shared store, an unknown id is simply not found', async () => {
    const worker = new (PluginInstallOperationService as any)() as PluginInstallOperationService;
    expect(await worker.get('missing')).toBeNull();
  });
});
