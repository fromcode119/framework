import { IPluginDefaultPageContractCreatePayload } from '@core/default-page-contract/interfaces/plugin-default-page-contract-create-payload.interface';
import { IPluginDefaultPageContractMaterializationCandidatePage } from '@core/default-page-contract/interfaces/plugin-default-page-contract-materialization-candidate-page.interface';
import { IPluginDefaultPageContractMaterializationPageMatch } from '@core/default-page-contract/interfaces/plugin-default-page-contract-materialization-page-match.interface';
import { IPluginDefaultPageContractMaterializationPlanEntry } from '@core/default-page-contract/interfaces/plugin-default-page-contract-materialization-plan-entry.interface';
import { IPluginDefaultPageContractMaterializationPlanInput } from '@core/default-page-contract/interfaces/plugin-default-page-contract-materialization-plan-input.interface';
import { IResolvedPluginDefaultPageContract } from '@core/default-page-contract/interfaces/resolved-plugin-default-page-contract.interface';
import { PluginDefaultPageEntryFactory } from '@core/services/default-page-contract/plugin-default-page-entry-factory';
import { SeedPageService } from '@core/services/seed-page-service';
import { PluginDefaultPageContractMaterializationAction } from '@core/default-page-contract/enums/plugin-default-page-contract-materialization-action.enum';
import { PluginDefaultPageContractMaterializationStatus } from '@core/default-page-contract/enums/plugin-default-page-contract-materialization-status.enum';
import { PluginDefaultPageContractResolutionStatus } from '@core/default-page-contract/enums/plugin-default-page-contract-resolution-status.enum';
import { PluginDefaultPageContractMaterializationMode } from '@core/default-page-contract/enums/plugin-default-page-contract-materialization-mode.enum';
import { PluginDefaultPageContractMaterializationPageMatchSource } from '@core/default-page-contract/enums/plugin-default-page-contract-materialization-page-match-source.enum';
import { PluginDefaultPageContractResolutionSource } from '@core/default-page-contract/enums/plugin-default-page-contract-resolution-source.enum';

/**
 * Builds candidate pages and individual materialization plan entries. Extracted from
 * {@link PluginDefaultPageMaterializationService}; match priorities, reasons and payload
 * shapes are unchanged.
 */
export class PluginDefaultPageMaterializationEntryFactory extends PluginDefaultPageEntryFactory {
  constructor(private readonly seedPageService: SeedPageService) {
    super();
  }

  get serviceName(): string {
    return 'PluginDefaultPageMaterializationEntryFactory';
  }

  createCandidatePages(existingPages: IPluginDefaultPageContractMaterializationPlanInput['existingPages']): IPluginDefaultPageContractMaterializationCandidatePage[] {
    return existingPages.map((page) => {
      return {
        id: page.id,
        slug: this.normalizeOptionalString(page.slug),
        customPermalink: this.normalizeOptionalString(page.customPermalink),
        title: this.normalizeOptionalString(page.title),
        status: this.normalizeOptionalString(page.status),
        customPermalinkCandidates: this.seedPageService.buildPageLookupCandidates([], {
          customPermalink: page.customPermalink,
        }),
        slugCandidates: this.seedPageService.buildPageLookupCandidates([], {
          slug: page.slug,
        }),
      };
    });
  }

  createEntry(
    contract: IResolvedPluginDefaultPageContract,
    pages: IPluginDefaultPageContractMaterializationCandidatePage[],
  ): IPluginDefaultPageContractMaterializationPlanEntry {
    const lookupCandidates = this.buildLookupCandidates(contract);

    if (contract.status === PluginDefaultPageContractResolutionStatus.SKIPPED) {
      return this.createBaseEntry(contract, lookupCandidates, PluginDefaultPageContractMaterializationAction.SKIP, PluginDefaultPageContractMaterializationStatus.SKIPPED, undefined, undefined, contract.reasons);
    }

    if (contract.status === PluginDefaultPageContractResolutionStatus.BLOCKED) {
      return this.createBaseEntry(contract, lookupCandidates, PluginDefaultPageContractMaterializationAction.BLOCKED, PluginDefaultPageContractMaterializationStatus.BLOCKED, undefined, undefined, contract.reasons);
    }

    if (this.isRuntimeParameterizedContract(contract)) {
      return this.createBaseEntry(
        contract,
        lookupCandidates,
        PluginDefaultPageContractMaterializationAction.DEFERRED,
        PluginDefaultPageContractMaterializationStatus.DEFERRED,
        undefined,
        undefined,
        this.appendReason(contract.reasons, 'parameterized-route-deferred'),
      );
    }

    if (contract.materializationMode === PluginDefaultPageContractMaterializationMode.PER_RECORD_DOCUMENT) {
      return this.createBaseEntry(
        contract,
        lookupCandidates,
        PluginDefaultPageContractMaterializationAction.DEFERRED,
        PluginDefaultPageContractMaterializationStatus.DEFERRED,
        undefined,
        undefined,
        this.appendReason(contract.reasons, 'per-record-document-deferred'),
      );
    }

    const matches = this.findMatches(lookupCandidates, this.buildPrimaryCandidates(contract), pages);

    if (matches.length > 1) {
      return this.createBaseEntry(
        contract,
        lookupCandidates,
        PluginDefaultPageContractMaterializationAction.AMBIGUOUS,
        PluginDefaultPageContractMaterializationStatus.AMBIGUOUS,
        undefined,
        undefined,
        this.appendReason(contract.reasons, 'multiple-existing-pages-matched'),
      );
    }

    if (matches.length === 1) {
      return this.createBaseEntry(
        contract,
        lookupCandidates,
        PluginDefaultPageContractMaterializationAction.ADOPT_EXISTING,
        PluginDefaultPageContractMaterializationStatus.READY,
        matches[0].matchedPageId,
        undefined,
        this.appendReason(contract.reasons, `matched-by-${matches[0].source}`),
      );
    }

    if (contract.materializationMode === PluginDefaultPageContractMaterializationMode.ADOPT_ONLY) {
      return this.createBaseEntry(
        contract,
        lookupCandidates,
        PluginDefaultPageContractMaterializationAction.BLOCKED,
        PluginDefaultPageContractMaterializationStatus.BLOCKED,
        undefined,
        undefined,
        this.appendReason(contract.reasons, 'adopt-only-no-match'),
      );
    }

    return this.createBaseEntry(
      contract,
      lookupCandidates,
      PluginDefaultPageContractMaterializationAction.CREATE_MISSING,
      PluginDefaultPageContractMaterializationStatus.READY,
      undefined,
      this.createCreatePayload(contract),
      this.appendReason(contract.reasons, 'no-existing-page-match'),
    );
  }

  /**
   * Match-time candidates. The `slug` fed in here is the SAME value {@link createCreatePayload} writes,
   * resolved by the one derivation both sides share, so a page this factory created is always found
   * again by the factory that looks for it.
   *
   * Passing `contract.effectiveSlug` here instead only agreed with what was created by coincidence —
   * the two happened to normalize to the same string. Every past change to the derivation broke that
   * coincidence silently: the pass that ran after the change did not recognise the page the pass before
   * it had created, planned CREATE_MISSING, and produced a second page on the same permalink.
   */
  private buildLookupCandidates(contract: IResolvedPluginDefaultPageContract): string[] {
    const baseCandidates = [...contract.effectiveAliases, ...contract.adoptionHints];

    return this.seedPageService.buildPageLookupCandidates(baseCandidates, {
      customPermalink: contract.effectiveSlug,
      slug: this.resolveSingletonDocumentSlug(contract.effectiveSlug),
    });
  }

  /**
   * The contract's OWN route — its effective slug — without the aliases and adoption hints.
   *
   * Aliases are other routes the contract also serves, and a site can give them real pages of their
   * own: a theme can point three aliases of a listing contract at three separate landing pages. Ranking
   * those level with the page on the contract's own route made four pages "match" equally, so the
   * contract was reported ambiguous and skipped on every pass.
   */
  private buildPrimaryCandidates(contract: IResolvedPluginDefaultPageContract): string[] {
    return this.seedPageService.buildPageLookupCandidates([], {
      customPermalink: contract.effectiveSlug,
      slug: this.resolveSingletonDocumentSlug(contract.effectiveSlug),
    });
  }

  /** A page on the contract's own route outranks a page that only sits on one of its aliases. */
  private findMatches(
    lookupCandidates: string[],
    primaryCandidates: string[],
    pages: IPluginDefaultPageContractMaterializationCandidatePage[],
  ): IPluginDefaultPageContractMaterializationPageMatch[] {
    const allMatches = pages
      .map((page) => this.getPageMatch(page, primaryCandidates, 0) || this.getPageMatch(page, lookupCandidates, 2))
      .filter((match): match is IPluginDefaultPageContractMaterializationPageMatch => Boolean(match));

    if (!allMatches.length) {
      return [];
    }

    const bestPriority = Math.min(...allMatches.map((match) => match.priority));

    return allMatches
      .filter((match) => match.priority === bestPriority)
      .sort((left, right) => String(left.matchedPageId).localeCompare(String(right.matchedPageId)));
  }

  private getPageMatch(
    page: IPluginDefaultPageContractMaterializationCandidatePage,
    lookupCandidates: string[],
    basePriority: number,
  ): IPluginDefaultPageContractMaterializationPageMatch | undefined {
    if (this.hasCandidateMatch(lookupCandidates, page.customPermalinkCandidates)) {
      return {
        matchedPageId: page.id,
        priority: basePriority,
        source: PluginDefaultPageContractMaterializationPageMatchSource.CUSTOM_PERMALINK,
      };
    }

    if (this.hasCandidateMatch(lookupCandidates, page.slugCandidates)) {
      return {
        matchedPageId: page.id,
        priority: basePriority + 1,
        source: PluginDefaultPageContractMaterializationPageMatchSource.SLUG,
      };
    }

    return undefined;
  }

  private hasCandidateMatch(lookupCandidates: string[], pageCandidates: string[]): boolean {
    return pageCandidates.some((candidate) => lookupCandidates.includes(candidate));
  }

  private createCreatePayload(contract: IResolvedPluginDefaultPageContract): IPluginDefaultPageContractCreatePayload {
    const resolvedSlug = this.resolveSingletonDocumentSlug(contract.effectiveSlug);

    return {
      canonicalKey: contract.canonicalKey,
      namespace: contract.namespace,
      pluginSlug: contract.pluginSlug,
      key: contract.key,
      slug: resolvedSlug,
      customPermalink: contract.effectiveSlug,
      // NOTE: `disablePermalink` is deliberately NOT set here. See `buildPagePayload` in the
      // materialization runtime service — writing the boolean `false` landed in the TEXT column as
      // "0.0", which is truthy as a string, so every page this materializer created was served as a
      // 404 while looking perfectly healthy in the admin. The column already defaults to "0".
      aliases: [...contract.effectiveAliases],
      recipe: contract.effectiveRecipe,
      title: contract.effectiveTitle,
      titleKey: contract.sources.effectiveTitle === PluginDefaultPageContractResolutionSource.DECLARATION ? contract.titleKey : undefined,
      themeLayout: contract.effectiveThemeLayout,
      defaultContent: Array.isArray(contract.defaultContent) ? contract.defaultContent : undefined,
      contentValues: contract.contentValues,
      ...(this.isEmailOnly(contract) ? { emailOnly: true } : {}),
    };
  }

  private createBaseEntry(
    contract: IResolvedPluginDefaultPageContract,
    lookupCandidates: string[],
    action: IPluginDefaultPageContractMaterializationPlanEntry['action'],
    status: IPluginDefaultPageContractMaterializationPlanEntry['status'],
    matchedPageId?: IPluginDefaultPageContractMaterializationPlanEntry['matchedPageId'],
    createPayload?: IPluginDefaultPageContractMaterializationPlanEntry['createPayload'],
    reasons?: string[],
  ): IPluginDefaultPageContractMaterializationPlanEntry {
    return {
      canonicalKey: contract.canonicalKey,
      namespace: contract.namespace,
      pluginSlug: contract.pluginSlug,
      key: contract.key,
      action,
      lookupCandidates: [...lookupCandidates],
      matchedPageId,
      createPayload: createPayload
        ? {
            ...createPayload,
            aliases: [...createPayload.aliases],
          }
        : undefined,
      reasons: [...(reasons || [])],
      materializationMode: contract.materializationMode,
      status,
    };
  }

  private normalizeOptionalString(value?: string): string | undefined {
    const normalized = String(value || '').trim();
    return normalized || undefined;
  }

  /**
   * The internal page slug for a singleton route: the route path, minus its leading slash.
   *
   * A page slug MAY contain `/`, and for a nested route it must. The separator has to be the one the
   * router resolves a request path with, and that is the slash — any other join (the last segment
   * alone, or the segments hyphenated) produces a slug no request path can reach, so the page 404s
   * even though it exists and is published. Taking the last segment alone is worse still: it makes the
   * slug a function of one word, so any two contracts whose routes end in the same word claim the same
   * page.
   *
   * Single-segment routes are unchanged, and the public URL never depends on this either way —
   * `customPermalink` carries the real path, and a page is adopted by permalink (priority 0) ahead of
   * slug, so nothing already materialized moves.
   *
   * This is the ONE derivation. {@link createCreatePayload} writes it and {@link buildLookupCandidates}
   * searches for it, so the two cannot drift apart — changing it changes both sides at once. Nothing
   * else may re-derive a page slug from a route path.
   */
  private resolveSingletonDocumentSlug(value: string): string {
    const segments = String(value || '').trim().split('?')[0].split('#')[0].split('/').filter(Boolean);
    return segments.join('/') || String(value || '').trim();
  }
}
