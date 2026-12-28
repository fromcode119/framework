// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { AuthShell } from '@fromcode119/react';
import { AuthShellImplementation } from '@fromcode119/react/auth/auth-shell-implementation';
import { RuntimeBridgeStaticRefs } from '@fromcode119/react/context/runtime-bridge-static-refs';

const page = (markup: string): HTMLElement => {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return host;
};

describe('RuntimeBridgeStaticRefs.loadDrawnShells', () => {
  it('renders a shell the markup draws directly, and keeps it so on the next install', async () => {
    RuntimeBridgeStaticRefs.shells();
    const lazy = AuthShell.implementation.component;
    await RuntimeBridgeStaticRefs.loadDrawnShells(page('<p>no shell</p>'));
    expect(AuthShell.implementation.component).toBe(lazy);

    await RuntimeBridgeStaticRefs.loadDrawnShells(page('<div data-auth-view="login"></div>'));
    expect(AuthShell.implementation.component).toBe(AuthShellImplementation);
    RuntimeBridgeStaticRefs.shells();
    expect(AuthShell.implementation.component).toBe(AuthShellImplementation);
  });
});
