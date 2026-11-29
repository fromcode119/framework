import { describe, expect, it } from 'vitest';
import { PluginApprovalGate } from '@core/plugin/services/runtime/plugin-approval-gate';

/** "Approve & enable" opens the consent dialog; a held plugin must always give it something to approve. */
describe('consent summary of a held plugin', () => {
  const manifest: any = { slug: 'ledger', name: 'Ledger', version: '1.0.0', capabilities: ['database', 'hooks'] };

  it('asks for approval while the plugin is held, even when everything it asks for was approved', () => {
    const summary = PluginApprovalGate.summaryOf({ manifest, approvedCapabilities: ['database', 'hooks'], heldReason: 'awaiting_approval' } as any);
    expect(summary.requiresApproval).toBe(true);
    expect(summary.consent).toEqual(['database', 'hooks']);
  });

  it('asks for nothing when the plugin runs with everything approved', () => {
    const summary = PluginApprovalGate.summaryOf({ manifest, approvedCapabilities: ['database', 'hooks'] } as any);
    expect(summary.requiresApproval).toBe(false);
  });
});
