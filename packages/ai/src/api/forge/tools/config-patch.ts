import { PathObjectHelpers } from '@ai/admin-assistant-runtime/helpers/path-object-helpers';

/**
 * A change to an extension's configuration: what will be stored, and every value that differs from now.
 *
 * Both come from the same patch, so what a person approves is what is written. Replacing the whole
 * configuration is refused: it would drop every setting the change does not name.
 */
export class ConfigPatch {
  static of(current: Record<string, any>, input: any): { nextConfig: Record<string, any>; changedFields: Array<{ field: string; before: any; after: any }> } {
    if (input?.merge === false) throw new Error('The whole configuration cannot be replaced. Send only the settings that change.');
    const patch = [input?.config, input?.data].find((entry) => entry && typeof entry === 'object') ?? {};
    return {
      nextConfig: { ...current, ...PathObjectHelpers.expandPaths(current, patch) },
      changedFields: PathObjectHelpers.diffPaths(current, patch),
    };
  }
}
