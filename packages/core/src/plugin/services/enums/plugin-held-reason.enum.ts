import { Enum } from '@fromcode119/react-class-components/lang';

/**
 * Machine-readable reason a plugin is HELD (inactive + WARNING) — i.e. why it isn't running, so the
 * operator sees a real cause instead of what looks like a deliberate disable.
 */
export class PluginHeldReason extends Enum {
  /** The manifest's capabilities differ from the approved set; an admin must re-approve. */
  static readonly CAPABILITY_DRIFT = new PluginHeldReason('capability_drift');
  /** Installed but never approved (a Sources build, an upload): it runs once an admin approves it. */
  static readonly AWAITING_APPROVAL = new PluginHeldReason('awaiting_approval');
  /** The build needs a newer core than this installation runs (`manifest.engines.core`); update the core first. */
  static readonly CORE_TOO_OLD = new PluginHeldReason('core_too_old');
  /** A copy handed over to run on its owner's server, and no key here covers it (ExtensionLicenceCheck). */
  static readonly NEEDS_KEY = new PluginHeldReason('needs_key');

  private constructor(value: string) {
    super(value);
  }

  /**
   * Something about this installation is in the way, not an approval: approving changes nothing, and the
   * plugin was on its way to being enabled, so it is tried again at every start.
   */
  get isInstallation(): boolean {
    return this === PluginHeldReason.CORE_TOO_OLD || this === PluginHeldReason.NEEDS_KEY;
  }

  /** Resolve a persisted/raw value to a member, or `undefined` when the plugin is not held. */
  static resolve(value: unknown): PluginHeldReason | undefined {
    if (value instanceof PluginHeldReason) return value;
    return PluginHeldReason.fromValue(String(value ?? '').trim().toLowerCase()) as PluginHeldReason | undefined;
  }
}
