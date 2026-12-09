import { SystemConstants } from '@core/constants/system.constants';
import { SpawnerTrust } from '@core/process/spawner-trust';

/**
 * What the launcher tells the Rust storefront server about its privileged spawner, in the environment it starts it
 * with (`FC_SPAWNER_*`, read by `spawner_config.rs`). The same values the Node spawner is configured with, from the
 * same places: the runtime directory and user from `PROCESS_ISOLATION`, the directories from `SpawnerTrust.configured`.
 * No second list to keep in step.
 */
export class StorefrontServerEnvironment {
  static spawner(runtimeDir: string = SystemConstants.PROCESS_ISOLATION.RUNTIME_DIR): Record<string, string> {
    const trust = SpawnerTrust.configured(runtimeDir);
    return {
      FC_SPAWNER_RUNTIME_DIR: runtimeDir,
      FC_SPAWNER_APP_USER: SystemConstants.PROCESS_ISOLATION.RUN_AS_USER,
      FC_SPAWNER_DATA_ROOTS: trust.dataRoots.join(':'),
      FC_SPAWNER_CWD_ROOTS: trust.cwdRoots.join(':'),
    };
  }
}
