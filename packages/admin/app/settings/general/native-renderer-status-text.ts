import { SystemConstants } from '@fromcode119/core/client';
import { NativeRendererTone } from '@/app/settings/general/enums/native-renderer-tone.enum';
import { NativeRendererLine } from '@/app/settings/general/interfaces/native-renderer-line.interface';
import { NativeRendererStatus } from '@/app/settings/general/interfaces/native-renderer-status.interface';
import { NativeRendererView } from '@/app/settings/general/interfaces/native-renderer-view.interface';

/**
 * Turns the storefront's record of this site into the sentences beside the Renderer setting. Every number and
 * name comes from that record; nothing is assumed when it is missing — the sentence says it is missing.
 */
export class NativeRendererStatusText {
  /** Problems listed before the rest are counted: a theme can have hundreds, and the first ones say enough. */
  static readonly SHOWN_PROBLEMS = 8;

  static describe(view: NativeRendererView | null, formatTime: (iso: string) => string): NativeRendererStatus {
    const status: NativeRendererStatus = { verdict: NativeRendererStatusText.line(NativeRendererTone.MUTED, 'settings.general.nativeStatusLoading'), problems: [], moreProblems: 0, details: [] };
    if (!view) return status;
    if (view.error) {
      status.verdict = NativeRendererStatusText.line(NativeRendererTone.DANGER, 'settings.general.nativeStatusUnavailable', { reason: view.error });
      return status;
    }
    const site = view.site;
    if (!site) {
      status.verdict = NativeRendererStatusText.line(NativeRendererTone.MUTED, 'settings.general.nativeStatusNoPages', { when: formatTime(String(view.processStartedAt ?? '')) });
      return status;
    }
    status.verdict = NativeRendererStatusText.verdict(site);
    if (site.problems?.length) {
      status.problems = site.problems.slice(0, NativeRendererStatusText.SHOWN_PROBLEMS);
      status.moreProblems = site.problems.length - status.problems.length;
    }
    const { identical, different, notRendered, failed } = site.checks;
    if (identical + different + notRendered + failed > 0) {
      status.details.push(NativeRendererStatusText.line(different > 0 ? NativeRendererTone.WARNING : NativeRendererTone.MUTED, 'settings.general.nativeStatusChecks', {
        since: formatTime(site.since), identical, different, notRendered: notRendered + failed,
      }));
    }
    if (site.lastDifferent) {
      status.details.push(NativeRendererStatusText.line(NativeRendererTone.WARNING, 'settings.general.nativeStatusLastDifferent', {
        path: site.lastDifferent.path, where: site.lastDifferent.where, when: formatTime(site.lastDifferent.at),
      }));
    }
    return status;
  }

  private static verdict(site: NonNullable<NativeRendererView['site']>): NativeRendererLine {
    if (site.mode === SystemConstants.SSR_RENDERER_NODE) return NativeRendererStatusText.line(NativeRendererTone.MUTED, 'settings.general.nativeStatusNodeOnly');
    if (!site.available) return NativeRendererStatusText.line(NativeRendererTone.MUTED, 'settings.general.nativeStatusNotShipped');
    if (!site.problems) {
      return site.translationFailure
        ? NativeRendererStatusText.line(NativeRendererTone.DANGER, 'settings.general.nativeStatusTranslationFailed', { reason: site.translationFailure })
        : NativeRendererStatusText.line(NativeRendererTone.MUTED, 'settings.general.nativeStatusPreparing');
    }
    if (site.problems.length) return NativeRendererStatusText.line(NativeRendererTone.WARNING, 'settings.general.nativeStatusRefused', { count: site.problems.length });
    if (site.mode === SystemConstants.SSR_RENDERER_NATIVE) {
      return NativeRendererStatusText.line(NativeRendererTone.SUCCESS, 'settings.general.nativeStatusServing', { native: site.served.native, node: site.served.node });
    }
    return NativeRendererStatusText.line(NativeRendererTone.SUCCESS, 'settings.general.nativeStatusCanRun');
  }

  private static line(tone: NativeRendererTone, key: string, vars?: NativeRendererLine['vars']): NativeRendererLine {
    return { tone, key, vars };
  }
}
