import { Request, Response } from 'express';
import fs from 'fs';
import { BaseController, PluginManager, Logger, CoercionUtils, PluginRegistryHealth, PluginState, PluginTenantAccess, PluginTenantStateService, PluginToggleScopeConstants, TenantMembershipService, TenantMode, TenantPluginRefusal, PluginConsentRequiredError } from '@fromcode119/core';
import { PluginArchiveSupport } from '@api/controllers/plugins/plugin-archive-support';
import { PluginsChangedSignal } from '@api/services/plugins-changed-signal';

/**
 * Enabling, disabling, re-approving and removing an installed plugin — platform-wide and per tenant.
 *
 * Split out of PluginController (483 lines) 2026-09-09, the same way PluginArchiveSupport was.
 * Routed directly by PluginRouter.
 */
export class PluginLifecycleController extends BaseController {
  private logger = new Logger({ namespace: 'plugin-controller' });

  // `extends BaseController` is load-bearing, not decoration: PluginRouter passes these handlers to
  // Express UNBOUND (`this.lifecycleController.toggle`), and BaseController binds subclass methods
  // during construction so `this` survives. Dropping it in the 2026-09-09 split out of
  // PluginController made every route here throw
  // `Cannot read properties of undefined (reading 'toggleForTenant')` on the first `this.` access.
  constructor(private manager: PluginManager) {
    super();
  }

  /**
   * Serve the version installed on disk instead of the one this process loaded.
   *
   * Files replaced outside the admin (a CLI pack, a deploy) leave the plugin running its old build;
   * the health screen reports it as restart-pending. That used to end at "restart to apply". The same
   * step a marketplace update ends with is done here instead: an ISOLATED plugin's process is replaced
   * on the new code while the api and every other plugin keep serving; a plugin that runs INSIDE the
   * api can only load new code in a new api process, so the api schedules its own restart — and the
   * response says which happened.
   */
  async loadInstalled(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    if (!this.manager.getPlugins().some((plugin) => plugin.manifest.slug === slug)) {
      return res.status(404).json({ error: 'Plugin not found' });
    }
    const isolated = Boolean(this.manager.pluginHosts.get(slug));
    try {
      await PluginsChangedSignal.around(slug, () => this.manager.finalizeInstalledPlugin(slug));
      // A release that asks for a capability the operator has not approved is loaded but held, not run.
      const held = Boolean(this.manager.getPlugins().find((plugin) => plugin.manifest.slug === slug)?.heldReason);
      res.json({ success: true, held, restartScheduled: !isolated && !held });
    } catch (err: any) {
      this.logger.error(`Could not load the installed version of "${slug}": ${err?.message ?? err}`);
      res.status(500).json({ error: err?.message || 'The installed version could not be loaded.' });
    }
  }

  /**
   * Turn a plugin on or off.
   *
   * ON A MULTI-TENANT DEPLOYMENT THIS IS A PER-TENANT ACTION. `_system_plugins` records installation
   * — one container, one filesystem, one copy of the code — and a tenant cannot install code, only
   * turn on code the operator already installed. So the toggle writes the tenant's enablement row
   * and touches the platform state not at all.
   *
   * No restart, and nothing is loaded or unloaded: the route/hook/namespace gates are consulted per
   * request, so invalidating the cache is the whole deployment step.
   */
  async toggle(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    const { enabled, force, recursive } = req.body;
    const approve = PluginLifecycleController.approvalOf(req.body?.approve);

    // `scope: 'platform'` is the operator-wide axis — is this plugin loadable AT ALL. It is a
    // platform-admin action and is refused for anyone else, because one customer must never be able
    // to take a plugin down for every other customer. On a multi-tenant deployment a toggle with a
    // site bound means "for the site I am currently in"; with NO site bound (the admin's platform
    // scope) there is no site it could mean, so it is the platform axis too. It used to answer
    // `no_tenant_selected`, which left a newly installed plugin with no way to be activated from the
    // admin: Sites → Access and the plugin's own page both run in the platform scope.
    const siteBound = Boolean(String((req as any).tenantId || '').trim());
    const platformScope = String((req.body as any)?.scope || '').trim() === PluginToggleScopeConstants.PLATFORM || !siteBound;

    if (TenantMode.isEnabled() && !platformScope) {
      return this.toggleForTenant(req, res, String(slug), CoercionUtils.toBoolean(enabled) === true);
    }

    if (TenantMode.isEnabled() && platformScope) {
      const memberships = new TenantMembershipService((this.manager as any).schemaDb ?? this.manager.db);
      const isPlatformAdmin = await memberships.isPlatformAdminAccount(String((req as any).user?.id ?? ''));
      if (!isPlatformAdmin) {
        return res.status(403).json({ error: 'platform_admin_required' });
      }
      // Falls through to the platform path below, and every tenant's cached answer is dropped:
      // taking a plugin off the platform axis must not leave a tenant's gate saying yes.
      PluginTenantAccess.invalidate();
    }

    try {
      await PluginsChangedSignal.around(slug, async () => {
        if (enabled) {
          await this.manager.enable(slug, {
            force: CoercionUtils.toBoolean(force),
            recursive: CoercionUtils.toBoolean(recursive),
            approve,
          });
        } else {
          await this.manager.disable(slug);
        }
      });
      // Enabling can end HELD instead of active (a core too old for it, say). Answering "active" then made
      // the console report success and flip the switch on for a plugin that serves nothing.
      const after = this.manager.plugins.get(slug);
      if (enabled && after && after.state !== PluginState.ACTIVE) {
        const reason = after.heldReason?.value ?? after.state.value;
        return res.status(409).json({ code: 'PLUGIN_NOT_ENABLED', heldReason: after.heldReason?.value, error: after.heldDetail || `Plugin "${slug}" was not enabled: ${reason}.` });
      }
      res.json({ success: true, state: enabled ? 'active' : 'inactive' });
    } catch (err: any) {
      // Not a failure: the plugin asks for something nobody approved, and the console shows what.
      if (PluginConsentRequiredError.is(err)) return res.status(409).json({ code: err.code, error: err.message, summary: err.summary });
      if (err.message.startsWith('DEPENDENCY_ISSUES:')) {
        try {
          const json = err.message.replace('DEPENDENCY_ISSUES: ', '');
          const issues = JSON.parse(json);
          return res.status(409).json({
            code: 'DEPENDENCY_REQUIRED',
            message: 'One or more required plugins are missing or inactive.',
            issues,
            plugin: slug
          });
        } catch (e) {}
      }

      const status = err.message.toLowerCase().includes('not found') ||
                     err.message.toLowerCase().includes('missing dependency') ||
                     err.message.toLowerCase().includes('incompatible') ? 400 : 500;
      this.logger.error(`Toggle failed for plugin "${slug}": ${err.message}`);
      res.status(status).json({ error: err.message });
    }
  }


  /**
   * The per-tenant half of `toggle`.
   *
   * A plugin that is not loadable at all (missing, or held for an integrity failure) cannot be
   * enabled for anyone — the two axes are independent and neither overrides the other. Saying so
   * here, rather than writing a row that the gate will refuse anyway, is the difference between an
   * operator seeing "this plugin is broken" and seeing a switch that turns on and does nothing.
   */
  private async toggleForTenant(req: Request, res: Response, slug: string, enabled: boolean) {
    const tenantId = String((req as any).tenantId || '').trim();

    const plugin = this.manager.plugins.get(slug);
    if (!plugin) {
      return res.status(404).json({ error: `Plugin "${slug}" is not installed on this platform.` });
    }
    if (enabled && plugin.state !== PluginState.ACTIVE) {
      return res.status(409).json({
        code: 'PLUGIN_NOT_AVAILABLE',
        error: `Plugin "${slug}" is installed but not available on this platform`
          + `${plugin.heldReason ? ` (${plugin.heldReason})` : ''}. It cannot be enabled for a site `
          + 'until that is resolved.',
      });
    }

    const service = new PluginTenantStateService((this.manager as any).schemaDb ?? this.manager.db);
    try {
      if (enabled) await service.enable(tenantId, slug);
      else await service.disable(tenantId, slug);
      // The site gets the plugin's default pages now, not at the next restart (idempotent, every site).
      if (enabled) await this.manager.materializeDefaultPages();
      return res.json({ success: true, tenantId, state: enabled ? 'active' : 'inactive' });
    } catch (err: any) {
      // A refusal (another site's own plugin) is an answer, not a failure of the server.
      if (err instanceof TenantPluginRefusal) return res.status(403).json({ error: err.reason.value, message: err.message });
      this.logger.error(`Tenant toggle failed for plugin "${slug}" on tenant "${tenantId}": ${err?.message}`);
      return res.status(500).json({ error: err?.message || String(err) });
    }
  }


  /**
   * Approve and enable every held plugin, each with the exact list the console showed for it
   * (`approvals: { [slug]: string[] }`). One without a list, or whose request changed since it was
   * shown, is reported with its summary instead of being approved.
   */
  async reapproveAll(req: Request, res: Response) {
    const approvals = (req.body?.approvals && typeof req.body.approvals === 'object') ? req.body.approvals : {};
    const held = this.manager.getPlugins().filter(
      (p) => p.healthStatus === PluginRegistryHealth.WARNING || Boolean(p.heldReason),
    );
    const results: Array<{ slug: string; ok: boolean; error?: string; summary?: unknown }> = [];
    for (const p of held) {
      const slug = p.manifest.slug;
      try {
        const approve = PluginLifecycleController.approvalOf(approvals[slug]);
        await PluginsChangedSignal.around(slug, () => this.manager.enable(slug, { force: false, recursive: false, approve }));
        results.push({ slug, ok: true });
      } catch (err: any) {
        results.push({ slug, ok: false, error: err?.message || String(err), summary: PluginConsentRequiredError.is(err) ? err.summary : undefined });
      }
    }
    res.json({ success: results.every((r) => r.ok), reapproved: results });
  }

  /** What the consent dialog shows for an installed plugin. */
  async consent(req: Request, res: Response) {
    const summary = this.manager.consentSummary(CoercionUtils.toString(req.params.slug));
    if (!summary) return res.status(404).json({ error: 'Plugin not found' });
    res.json(summary);
  }

  /** The consent list a request sends, as strings; undefined when it sends none. */
  static approvalOf(value: unknown): string[] | undefined {
    return Array.isArray(value) ? value.map((entry) => CoercionUtils.toString(entry)) : undefined;
  }


  async delete(req: Request, res: Response) {
    const slug = CoercionUtils.toString(req.params.slug);
    try {
      await PluginsChangedSignal.around(slug, () => this.manager.delete(slug));
      res.json({ success: true });
    } catch (err: any) {
      const isValidationError = err.message.toLowerCase().includes('cannot delete') ||
                               err.message.toLowerCase().includes('required by') ||
                               err.message.toLowerCase().includes('not found');

      const status = isValidationError ? 400 : 500;
      this.logger.error(`Delete failed for plugin "${slug}": ${err.message}`);
      res.status(status).json({ error: err.message });
    }
  }
}
