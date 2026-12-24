import { PluginRegistryHealth } from '@core/plugin/services/enums/plugin-registry-health.enum';
import { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginContext } from '@core/plugin/plugin-context';
import { IFromcodePlugin } from '@core/interfaces/fromcode-plugin.interface';

/**
 * Represents an installed plugin at runtime, combining manifest data with system state.
 */
export interface ILoadedPlugin extends IFromcodePlugin {
  instanceId: string;
  state: PluginState;

  /**
   * Is this plugin's code actually LOADED and able to answer right now?
   *
   * Absent means in-process: there is no separate thing to be down, so it is always running. An
   * ISOLATED plugin answers from its host, and is false while its guest process is starting,
   * restarting or stopped.
   *
   * A FUNCTION and not a getter, deliberately. This record is built by SPREADING the host's stubs
   * (`PluginHostRegistry`), and a spread copies a getter's value at that instant — it would freeze
   * "running" as whatever was true when the plugin was first registered and never change again. A
   * function survives the copy and is asked each time.
   */
  isRunning?: () => boolean;
  /** For a plugin in its own process that is not running yet: starts it and runs the `onInit` it owes, ahead of `onEnable`. */
  startBeforeEnable?: (ctx: PluginContext) => Promise<void>;
  path?: string; // Absolute path to the plugin folder
  approvedCapabilities?: string[];
  /**
   * Its registration hooks (`onInstall` / `onUpdate` / `onInit`) did not run, because its manifest asks
   * for something nobody approved yet. They run when it is approved and enabled (PluginApprovalGate).
   */
  registrationDeferred?: { isFreshInstall: boolean; savedVersion?: string };
  /** A capability it used without declaring while it was starting; its start fails even if the hook caught the refusal. */
  securityViolation?: string;
  /** A newer version that asks for more than was approved; not installed until it is (PluginUpdateApproval). */
  waitingUpdate?: { version: string; missing: string[] } | null;
  error?: string; // Error message when state is PluginState.ERROR
  /**
   * Its code never loaded (the scan or the registration failed): this record is only the manifest,
   * with no module, no collections and no hooks behind it. Enabling it cannot run anything — it has to
   * be LOADED again first, or it would report ACTIVE while serving nothing ("collection not found").
   */
  loadFailed?: boolean;
  /**
   * The platform switched it off while it ran (a crash loop, a resource limit, a violation) — not a
   * load that failed. A rescan retries a plugin that failed to load; it must not restart this one, or
   * opening the Plugins page would bring back what was just stopped. Cleared when it is enabled again.
   */
  stoppedByPlatform?: boolean;
  isSandboxed?: boolean;
  entryPath?: string;
  healthStatus?: PluginRegistryHealth;
  /** When health is WARNING, the machine-readable reason the plugin is held. */
  heldReason?: PluginHeldReason;
  /** What is in the way in plain words, for a hold about this installation (PluginRunRequirements). */
  heldDetail?: string;
  iconUrl?: string; // Resolved absolute URL for the plugin icon
  // Runtime-populated fields from API/management
  config?: Record<string, any>;
  sandbox?: boolean | { memoryLimit?: number; timeout?: number; allowNative?: boolean; enabled?: boolean; reason?: string };
}
