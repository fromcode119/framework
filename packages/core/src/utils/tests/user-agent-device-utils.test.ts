import { describe, expect, it } from 'vitest';
import { UserAgentDeviceUtils } from '@core/utils/user-agent-device-utils';

const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const WINDOWS_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';

describe('UserAgentDeviceUtils', () => {
  it('names the browser and the operating system', () => {
    expect([UserAgentDeviceUtils.browser(MAC_CHROME), UserAgentDeviceUtils.os(MAC_CHROME)]).toEqual(['Chrome', 'macOS']);
    expect([UserAgentDeviceUtils.browser(ANDROID_CHROME), UserAgentDeviceUtils.os(ANDROID_CHROME)]).toEqual(['Chrome', 'Android']);
    expect([UserAgentDeviceUtils.browser(IPHONE_SAFARI), UserAgentDeviceUtils.os(IPHONE_SAFARI)]).toEqual(['Safari', 'iOS']);
    expect([UserAgentDeviceUtils.browser(IPHONE_CHROME), UserAgentDeviceUtils.os(IPHONE_CHROME)]).toEqual(['Chrome', 'iOS']);
    expect([UserAgentDeviceUtils.browser(WINDOWS_EDGE), UserAgentDeviceUtils.os(WINDOWS_EDGE)]).toEqual(['Edge', 'Windows']);
  });

  it('returns empty parts for a client it does not recognise', () => {
    expect([UserAgentDeviceUtils.browser('okhttp/4.9.2'), UserAgentDeviceUtils.os('okhttp/4.9.2')]).toEqual(['', '']);
    expect([UserAgentDeviceUtils.browser(undefined), UserAgentDeviceUtils.os(null)]).toEqual(['', '']);
  });
});
