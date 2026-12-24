import { SystemSettingRegistry, SystemSettingsExposureUtils } from '@fromcode119/core';

/**
 * Which settings the assistant may read and write.
 *
 * The settings table also holds credentials, tokens and conversations, and what the assistant reads
 * goes to an outside model. So both answers come from the settings' own declarations, and anything
 * undeclared is refused. A platform-wide setting is written on its own page, which checks more.
 */
export class AssistantSettingKeys {
  /** The settings a change can be prepared for. */
  static writable(): string[] {
    return [...SystemSettingsExposureUtils.getExposableKeys()].filter((key) => AssistantSettingKeys.isWritten(key));
  }

  static whyNotRead(key: string): string | null {
    if (SystemSettingsExposureUtils.isExposable(key)) return null;
    return `"${key}" is not a setting. The settings are: ${[...SystemSettingsExposureUtils.getExposableKeys()].join(', ')}.`;
  }

  static whyNotWrite(key: string, value: unknown): string | null {
    const unreadable = AssistantSettingKeys.whyNotRead(key);
    if (unreadable) return unreadable;
    if (!AssistantSettingKeys.isWritten(key)) return `"${key}" can be changed only on its own settings page.`;
    const [outside] = SystemSettingRegistry.rangeViolations({ [key]: value });
    return outside ? `"${key}" has to be at least ${outside.min}${outside.max === undefined ? '' : ` and at most ${outside.max}`}.` : null;
  }

  private static isWritten(key: string): boolean {
    const platformOnly = SystemSettingRegistry.platformKeys().includes(key) && !SystemSettingRegistry.inheritedKeys().includes(key);
    return !platformOnly && !SystemSettingRegistry.platformAdminWrittenKeys().has(key) && SystemSettingRegistry.isWritable(key);
  }
}
