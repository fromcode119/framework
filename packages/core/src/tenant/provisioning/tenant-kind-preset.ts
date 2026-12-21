import { TenantKind } from '@core/tenant/tenant-kind';

/**
 * One declared starting point for a tenant: the plugins it runs and the appearance its console is locked
 * to. A `site` preset also names the theme the customer's public website renders with.
 */
export class TenantKindPreset {
  constructor(
    readonly id: string,
    readonly label: string,
    readonly description: string,
    readonly plugins: readonly string[],
    readonly appearance: string,
    readonly kind: TenantKind = TenantKind.WORKSPACE,
    readonly theme: string = '',
  ) {}

  toJSON(): Record<string, unknown> {
    return { id: this.id, label: this.label, description: this.description, plugins: [...this.plugins], appearance: this.appearance, kind: this.kind.value, theme: this.theme };
  }
}
