// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ClientRuntimeConstants, CookieConstants } from '@fromcode119/core/client';
import { SessionBootScript } from '@/lib/document/session-boot-script';

describe('SessionBootScript', () => {
  const attribute = ClientRuntimeConstants.FRONTEND.ATTRIBUTES.SESSION;
  const run = (): string | null => {
    new Function(SessionBootScript.inlineScript())();
    return document.documentElement.getAttribute(attribute);
  };

  afterEach(() => {
    document.cookie = `${CookieConstants.CLIENT_SESSION_MARKER}=; max-age=0`;
    document.documentElement.removeAttribute(attribute);
  });

  it('says there is no session when the browser holds no marker', () => {
    expect(run()).toBe('none');
  });

  it('says a session exists when the marker is set', () => {
    document.cookie = `${CookieConstants.CLIENT_SESSION_MARKER}=1`;
    expect(run()).toBe('present');
  });
});
