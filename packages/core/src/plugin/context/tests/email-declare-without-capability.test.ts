import { afterEach, describe, expect, it } from 'vitest';
import { HookManager } from '@core/hooks/hook-manager';
import { PluginContextFactory } from '@core/plugin/context';
import { MiddlewareManager } from '@core/plugin/services/runtime/middleware-manager';
import { EmailTemplateRegistry } from '@core/email/email-template-registry';

/**
 * A plugin that mails only its administrators (through notifications) holds no `email` capability.
 * Declaring those emails for the catalog sends nothing, so it must not stop the plugin; sending mail
 * itself still needs the capability.
 */
describe('context.email without the email capability', () => {
  const logger: any = { child: () => ({ info() {}, warn() {}, error() {}, debug() {} }), info() {}, warn() {}, error() {}, debug() {} };

  function contextFor(capabilities: string[]) {
    const plugin: any = { manifest: { slug: 'ledger', capabilities }, approvedCapabilities: capabilities, state: 'active' };
    const manager: any = {
      hooks: new HookManager(), plugins: new Map([['ledger', plugin]]), db: {}, jobs: {}, logger: { child: () => ({}) },
      middlewares: new MiddlewareManager(), registeredCollections: new Map(), audit: { logAction() {} }, disableWithError() {},
    };
    return PluginContextFactory.createPluginContext(plugin, manager, logger) as any;
  }

  afterEach(() => EmailTemplateRegistry.clear());

  it('lets it declare an email for the catalog', () => {
    const context = contextFor(['hooks']);
    expect(() => context.email.registerTemplate({
      key: 'records-left', labelKey: 'ledger.emails.recordsLeft.label', triggerKey: 'ledger.emails.recordsLeft.trigger', sample: {}, method: 'renderEmail',
    })).not.toThrow();
    expect(EmailTemplateRegistry.get('ledger:records-left')).toBeDefined();
  });

  it('still refuses sending mail', () => {
    const context = contextFor(['hooks']);
    expect(() => context.email.send).toThrow(/email/);
  });

  it('gives a plugin that holds the capability everything', () => {
    const context = contextFor(['hooks', 'email']);
    expect(typeof context.email.send).toBe('function');
  });
});

describe('context.email without the capability hands over no sending object', () => {
  const logger: any = { child: () => ({ info() {}, warn() {}, error() {}, debug() {} }), info() {}, warn() {}, error() {}, debug() {} };
  it('exposes nothing but registerTemplate, even through property descriptors', () => {
    const plugin: any = { manifest: { slug: 'ledger', capabilities: ['hooks'] }, approvedCapabilities: ['hooks'], state: 'active' };
    const manager: any = {
      hooks: new HookManager(), plugins: new Map([['ledger', plugin]]), db: {}, jobs: {}, logger: { child: () => ({}) },
      middlewares: new MiddlewareManager(), registeredCollections: new Map(), audit: { logAction() {} }, disableWithError() {},
    };
    const email = (PluginContextFactory.createPluginContext(plugin, manager, logger) as any).email;
    expect(Object.keys(email).sort()).toEqual(['registerTemplate', 'send']);
    expect(() => Object.getOwnPropertyDescriptor(email, 'send')!.get!()).toThrow(/email/);
    expect(Object.getOwnPropertyDescriptor(email, 'readMailbox')).toBeUndefined();
  });
});
