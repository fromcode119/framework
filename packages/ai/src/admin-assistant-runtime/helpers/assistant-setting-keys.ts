import { SettingScreens, SystemSettingRegistry, SystemSettingsExposureUtils } from '@fromcode119/core';

/**
 * Which settings the assistant may read and write.
 *
 * The settings table also holds credentials, tokens and conversations, and what the assistant reads
 * goes to an outside model. So both answers come from the settings' own declarations, and anything
 * undeclared is refused. A platform-wide setting is written on its own page, which checks more. One that
 * no page shows is not written either: the person could not see it, or change it back.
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
    if (!AssistantSettingKeys.isWritten(key)) return `"${key}" cannot be changed here. The settings that can be: ${AssistantSettingKeys.writable().join(', ')}.`;
    const [outside] = SystemSettingRegistry.rangeViolations({ [key]: value });
    return outside ? `"${key}" has to be at least ${outside.min}${outside.max === undefined ? '' : ` and at most ${outside.max}`}.` : null;
  }

  private static isWritten(key: string): boolean {
    if (!SettingScreens.of(key)) return false;
    const platformOnly = SystemSettingRegistry.platformKeys().includes(key) && !SystemSettingRegistry.inheritedKeys().includes(key);
    return !platformOnly && !SystemSettingRegistry.platformAdminWrittenKeys().has(key) && SystemSettingRegistry.isWritable(key);
  }
}
