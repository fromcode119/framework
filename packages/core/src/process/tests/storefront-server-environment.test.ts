import { describe, expect, it } from 'vitest';
import { StorefrontServerEnvironment } from '@core/process/storefront-server-environment';
import { SpawnerTrust } from '@core/process/spawner-trust';
import { SystemConstants } from '@core/constants/system.constants';

describe('StorefrontServerEnvironment', () => {
  it('hands the Rust server the values the Node spawner is configured with, and nothing else', () => {
    const env = StorefrontServerEnvironment.spawner('/run/test-fc');
    const trust = SpawnerTrust.configured('/run/test-fc');
    expect(Object.keys(env).sort()).toEqual(['FC_SPAWNER_APP_USER', 'FC_SPAWNER_CWD_ROOTS', 'FC_SPAWNER_DATA_ROOTS', 'FC_SPAWNER_RUNTIME_DIR']);
    expect(env.FC_SPAWNER_RUNTIME_DIR).toBe('/run/test-fc');
    expect(env.FC_SPAWNER_APP_USER).toBe(SystemConstants.PROCESS_ISOLATION.RUN_AS_USER);
    expect(env.FC_SPAWNER_DATA_ROOTS.split(':')).toEqual(trust.dataRoots);
    expect(env.FC_SPAWNER_CWD_ROOTS.split(':')).toEqual(trust.cwdRoots);
    expect(env.FC_SPAWNER_CWD_ROOTS.split(':')).toContain('/run/test-fc');
  });
  it('defaults the runtime directory to the one the Node spawner uses', () => {
    expect(StorefrontServerEnvironment.spawner().FC_SPAWNER_RUNTIME_DIR).toBe(SystemConstants.PROCESS_ISOLATION.RUNTIME_DIR);
  });
});
