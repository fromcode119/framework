import { EnvUtils, RouteConstants } from '@fromcode119/core';
import { RunningPlatformApi } from '@cli/services/running-platform-api';
import { IntegrationKeysDocument } from '@cli/services/integration-keys/integration-keys-document';
import { IntegrationKeysValueReader } from '@cli/services/integration-keys/integration-keys-value-reader';
import { IIntegrationKeysChange } from '@cli/services/integration-keys/interfaces/integration-keys-change.interface';
import { IIntegrationKeysEntry } from '@cli/services/integration-keys/interfaces/integration-keys-entry.interface';

/**
 * Puts the keys one `integrations.json` points at into that site's Integrations.
 *
 * It knows no integration by name: the running platform says which types, providers and fields exist,
 * and the values go through the endpoint the console's own form saves to, so they are validated,
 * encrypted and put to use exactly as if they were typed there. Everything is planned before anything
 * is sent, so a missing file or a misspelled field leaves the site as it was.
 */
export class IntegrationKeysSync {
  private readonly reader: IntegrationKeysValueReader;
  private readonly api: RunningPlatformApi;

  constructor(private readonly document: IntegrationKeysDocument) {
    const { api, site, apiKeyFile } = document.content;
    this.reader = new IntegrationKeysValueReader(document.directory, document.root);
    if (!apiKeyFile) IntegrationKeysSync.requireOwnKeyFor(api);
    this.api = RunningPlatformApi.connect(api, { key: apiKeyFile ? this.reader.readAccessKey(apiKeyFile) : undefined, site });
  }

  /** The token in the environment belongs to the platform the environment names, not to any address a file states. */
  private static requireOwnKeyFor(api: string): void {
    const named = EnvUtils.text(RunningPlatformApi.URL_ENV);
    if (named && URL.canParse(named) && new URL(named).origin === new URL(api).origin) return;
    throw new Error(`Add "apiKeyFile", or set ${RunningPlatformApi.URL_ENV} to ${new URL(api).origin} to use the token in ${RunningPlatformApi.KEY_ENV} there.`);
  }

  async plan(): Promise<IIntegrationKeysChange[]> {
    const changes: IIntegrationKeysChange[] = [];
    const problems: string[] = [];
    for (const entry of this.document.content.integrations) {
      const integration = await this.api.get<any>(IntegrationKeysSync.segment(entry.type));
      try {
        changes.push(this.change(entry, integration));
      } catch (error) {
        problems.push(`${entry.type} / ${entry.provider}: ${(error as Error).message}`);
      }
    }
    if (problems.length) throw new Error(`Nothing was sent.\n  ${problems.join('\n  ')}`);
    return changes;
  }

  async apply(change: IIntegrationKeysChange): Promise<void> {
    await this.api.put(IntegrationKeysSync.segment(change.type), change.body);
  }

  private change(entry: IIntegrationKeysEntry, integration: any): IIntegrationKeysChange {
    const provider = (integration.providers || []).find((candidate: any) => candidate.key === entry.provider);
    if (!provider) throw new Error(`no such provider here. Available: ${(integration.providers || []).map((candidate: any) => candidate.key).join(', ')}`);

    const stored: any[] = integration.storedProviders || [];
    const existing = IntegrationKeysSync.existing(entry, stored);
    // The saved secrets come back masked, and a mask sent back means "keep what is stored".
    const config: Record<string, unknown> = { ...(existing?.config || {}), ...this.values(entry, provider) };
    const missing = (provider.fields || []).filter((field: any) => field.required && field.defaultValue === undefined && !String(config[field.name] ?? '').trim());
    if (missing.length) throw new Error(`missing ${missing.map((field: any) => field.name).join(', ')}`);

    const others = existing || integration.allowMultipleActiveProviders ? [] : stored.filter((candidate) => candidate.enabled !== false);
    return {
      type: entry.type,
      provider: entry.provider,
      label: `${integration.label} / ${existing?.name || entry.name || provider.label}`,
      isNew: !existing,
      fields: Object.entries(entry.values).map(([name, value]) => (value && typeof value === 'object' ? `${name} from ${value.file}` : name)),
      turnsOff: others.map((candidate) => String(candidate.name || candidate.providerKey)),
      body: {
        provider: entry.provider,
        config,
        providerId: existing?.id,
        providerName: entry.name,
        // An entry the operator switched off stays off: new keys are not a decision to use it.
        makeActive: !existing,
        enabled: existing ? existing.enabled !== false : true,
      },
    };
  }

  private values(entry: IIntegrationKeysEntry, provider: any): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(entry.values)) {
      const field = (provider.fields || []).find((candidate: any) => candidate.name === name);
      if (!field) throw new Error(`no field "${name}". Fields: ${(provider.fields || []).map((candidate: any) => candidate.name).join(', ')}`);
      values[name] = this.reader.read(value, Boolean(field.fileAsBase64));
    }
    return values;
  }

  private static existing(entry: IIntegrationKeysEntry, stored: any[]): any {
    const same = stored.filter((candidate) => candidate.providerKey === entry.provider);
    if (entry.name) return same.find((candidate) => candidate.name === entry.name);
    if (same.length > 1) throw new Error(`${same.length} are saved here (${same.map((candidate) => candidate.name).join(', ')}). Add the "name" of the one to update`);
    return same[0];
  }

  private static segment(type: string): string {
    return `/system${RouteConstants.SEGMENTS.ADMIN_INTEGRATIONS_TYPE.replace(':type', encodeURIComponent(type))}`;
  }
}
