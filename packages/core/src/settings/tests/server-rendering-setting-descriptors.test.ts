import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { ServerRenderingSettingDescriptors } from '@core/settings/server-rendering-setting-descriptors';

describe('ServerRenderingSettingDescriptors', () => {
  it('seeds the renderer with the default the storefront falls back to, which is the native one', () => {
    const descriptor = ServerRenderingSettingDescriptors.ALL[SystemConstants.META_KEY.SSR_RENDERER];
    expect(descriptor.seed.value).toBe(SystemConstants.SSR_RENDERER_DEFAULT);
    expect(SystemConstants.SSR_RENDERER_DEFAULT).toBe(SystemConstants.SSR_RENDERER_NATIVE);
  });
});
