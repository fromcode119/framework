import { StringUtils } from '@fromcode119/core/client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IPersonalDataPolicyChoice } from '@/app/settings/personal-data/interfaces/personal-data-policy-choice.interface';
import { IPersonalDataChoiceMap } from '@/app/settings/personal-data/interfaces/personal-data-choice-map.interface';
import { IPersonalDataPolicyDataset } from '@/app/settings/personal-data/interfaces/personal-data-policy-dataset.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Reading the erasure policy, and shaping what the page stores back.
 *
 * The RESOLVED answer is only ever read from the server, never recomputed here: the layering that
 * decides it is the same code the erasure itself runs, and a second implementation on the client
 * would be a screen that can disagree with what actually happens.
 */
export class PersonalDataPolicyClient {
  static async get(): Promise<any> {
    return AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.PERSONAL_DATA_POLICY);
  }

  static async platformKeys(): Promise<any> {
    return AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.SETTINGS_PLATFORM_KEYS);
  }

  /** The endpoint's rows, in the shape one screen row needs. */
  static toDatasets(response: any): IPersonalDataPolicyDataset[] {
    const rows = Array.isArray(response?.datasets) ? response.datasets : [];
    return rows.map((row: any) => {
      const plugin = String(row?.pluginSlug ?? '');
      const pluginName = String(row?.pluginLabel ?? '') || plugin;
      return {
        id: String(row?.id ?? ''),
        label: PersonalDataPolicyClient.ownWord(plugin, 'datasets', row?.key) || String(row?.label ?? ''),
        fields: PersonalDataPolicyClient.fieldLabels(plugin, row),
        strategies: Array.isArray(row?.strategies) ? row.strategies.map((s: any) => String(s)) : [],
        strategy: String(row?.strategy ?? ''),
        reason: String(row?.reason ?? ''),
        provenance: PersonalDataPolicyClient.provenanceLabel(String(row?.source ?? ''), plugin, pluginName, String(row?.provenance ?? '')),
        // Phrased "the default declared by X", never "X default": the framework's own datasets are
        // addressed as `platform`, and "platform default — anonymise" sitting under a column headed
        // "Platform default" reads as the platform LAYER rather than as the declaring owner.
        declaredProvenance: PersonalDataPolicyClient.declaredDefault(plugin, pluginName, PersonalDataPolicyClient.strategyLabel(String(row?.defaultStrategy ?? ''))),
        problem: PersonalDataPolicyClient.problemText(row),
      };
    });
  }

  /** What the dataset's owner falls back to; the platform is an ordinary word here, not a plugin's name. */
  private static declaredDefault(plugin: string, pluginName: string, strategy: string): string {
    return plugin === PersonalDataPolicyClient.PLATFORM
      ? AdminI18n.t('lib.theDefaultDeclaredByPlatform', { strategy })
      : AdminI18n.t('lib.theDefaultDeclaredBy', { plugin: pluginName, strategy });
  }

  /** A strategy in the console's language; the three the platform runs are a closed list. */
  static strategyLabel(strategy: string): string {
    const key = PersonalDataPolicyClient.STRATEGY_KEYS[strategy];
    return key ? AdminI18n.t(key) : strategy;
  }

  private static readonly STRATEGY_KEYS: Record<string, string> = {
    delete: 'settings.personalData.strategyDelete',
    anonymise: 'settings.personalData.strategyAnonymise',
    retain: 'settings.personalData.strategyRetain',
  };

  /**
   * Which layer decided, in the console's language. The server's own `provenance` is English text
   * built for the erasure record; the layer it names is `source`, so the screen words it here. A layer
   * this page does not know keeps the server's words rather than being renamed.
   */
  static provenanceLabel(source: string, plugin: string, pluginName: string, fallback: string): string {
    if (source === 'declared' && plugin === PersonalDataPolicyClient.PLATFORM) return AdminI18n.t('settings.personalData.declaredByPlatform');
    if (source === 'declared') return AdminI18n.t('settings.personalData.declaredBy', { plugin: pluginName });
    if (source === 'site') return AdminI18n.t('settings.personalData.thisSite');
    if (source === 'platform') return AdminI18n.t('settings.personalData.platformDefault');
    return fallback;
  }

  /** Why a stored choice is not in force. A kind this page has no words for keeps the server's own text. */
  private static problemText(row: any): string {
    const problems = Array.isArray(row?.problems) ? row.problems : [];
    return problems.map((problem: any) => AdminI18n.optional(`settings.personalData.problems.${problem?.kind}`, {
      strategy: PersonalDataPolicyClient.strategyLabel(String(problem?.strategy ?? '')),
    }) || String(problem?.text ?? '')).join(' ');
  }

  /**
   * Each field by its owner's word for it: a plugin's comes with the row, already in this language, and
   * the platform's own from the console's dictionary. A field neither has a word for shows its key as words.
   */
  private static fieldLabels(plugin: string, row: any): string[] {
    if (!Array.isArray(row?.fields)) return [];
    return row.fields.map((field: any, index: number) => PersonalDataPolicyClient.ownWord(plugin, 'fields', field)
      || String(row?.fieldLabels?.[index] ?? '')
      || PersonalDataPolicyClient.fieldLabel(String(field)));
  }

  /** The console's word for something the PLATFORM declares; '' for a plugin's, whose words are its own. */
  private static ownWord(plugin: string, group: string, name: unknown): string {
    if (plugin !== PersonalDataPolicyClient.PLATFORM) return '';
    return AdminI18n.optional(`settings.personalData.${group}.${StringUtils.toKeySegment(name)}`);
  }

  /** What the platform's own datasets are filed under, as the endpoint sends it. */
  private static readonly PLATFORM = 'platform';

  /** A declared field key (`firstName`) as words (`first name`). */
  static fieldLabel(field: string): string {
    return field.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  }

  /** A stored blob is JSON text or an already-parsed object, depending on the settings response. */
  static toChoiceMap(value: unknown): IPersonalDataChoiceMap {
    const source = typeof value === 'string' ? PersonalDataPolicyClient.parse(value) : value;
    if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
    const map: IPersonalDataChoiceMap = {};
    for (const [id, entry] of Object.entries(source as Record<string, any>)) {
      const strategy = String(entry?.strategy ?? '').trim();
      if (strategy) map[id] = { strategy, reason: String(entry?.reason ?? '') };
    }
    return map;
  }

  /**
   * Set or clear one dataset's choice.
   *
   * Clearing REMOVES the key rather than writing an empty strategy: "inherit the layer below" is the
   * absence of a choice, and a row saying `{strategy: ''}` would be a stored decision that means
   * nothing — the exact shape of value this codebase refuses to keep.
   */
  static withChoice(current: IPersonalDataChoiceMap, id: string, choice: IPersonalDataPolicyChoice | undefined): IPersonalDataChoiceMap {
    const next = { ...current };
    if (choice?.strategy) next[id] = choice;
    else delete next[id];
    return next;
  }

  private static parse(text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
}
