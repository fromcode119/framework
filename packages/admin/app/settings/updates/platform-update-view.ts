import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AppEnv } from '@/lib/env';
import { DeployReasonText } from '@/lib/platform-work/deploy-reason-text';
import { UpdateStepText } from '@/lib/platform-work/update-step-text';
import { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';
import { IStatusCardStep } from '@/components/ui/interfaces/status-card-step.interface';
import { StatusTone } from '@/components/ui/enums/status-tone.enum';

/**
 * What the head of System updates says: one headline, one line and at most one thing to do, read from
 * the update check and from the updater's own report.
 *
 * Nothing is claimed that neither of them said. A check that failed reads as "not known", never as "up
 * to date", and an updater that is not running or is switched off offers no button, because nothing
 * would answer it.
 */
export class PlatformUpdateView {
  /** `off` is reported by an updater that its deployment switched off. */
  private static readonly OFF_STEP = 'turnedOffByDeployment';
  private static readonly STEPS = ['download', 'replace', 'check', 'finish'] as const;

  constructor(private readonly check: any, private readonly checkError: string | null, private readonly installed: string) {}

  private get self(): any {
    return this.check?.selfUpdate ?? null;
  }

  private get reason(): string {
    return String(this.self?.plan?.reason ?? '');
  }

  get latest(): string {
    return String(this.check?.latest ?? '').trim();
  }

  get hasUpdate(): boolean {
    return Boolean(this.check?.hasUpdate && this.latest && this.latest !== this.installed);
  }

  /** The mode is rolling, rolling was not possible for this version, and nothing was changed. */
  get heldRolling(): boolean {
    return this.reason === 'heldRolling';
  }

  /** The version a restart would install. */
  get heldBy(): string {
    return String(this.self?.plan?.heldBy ?? '');
  }

  /** Asked for, or being installed. A held one waits for a person instead. */
  get running(): boolean {
    if (!this.self?.updaterRunning || this.heldRolling) return false;
    return Boolean(this.self.requested) || this.self.status?.state === 'updating';
  }

  get canInstall(): boolean {
    if (!this.hasUpdate || this.unknown || this.running || this.heldRolling) return false;
    return this.self ? this.self.updaterRunning && !this.turnedOff : this.check?.canApplyInPlace !== false;
  }

  private get turnedOff(): boolean {
    return this.self?.status?.step === PlatformUpdateView.OFF_STEP;
  }

  private get unknown(): boolean {
    return Boolean(this.checkError) || !this.latest || (this.reason === 'unknown' && !this.hasUpdate);
  }

  /**
   * The last report of a failure, unless it is about a version this installation has already passed: an
   * old failure in red beside "up to date" said the opposite of what is true.
   */
  private get failure(): any {
    const status = this.self?.status;
    if (status?.state !== 'failed' && status?.state !== 'rolledBack') return null;
    const target = PlatformUpdateView.parts(status.to);
    const current = PlatformUpdateView.parts(this.self?.plan?.current);
    if (target.length !== 3 || current.length !== 3) return status;
    const differs = target.findIndex((part, index) => part !== current[index]);
    return differs === -1 || target[differs] < current[differs] ? null : status;
  }

  private static parts(version: unknown): number[] {
    return (/^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? ''))?.slice(1) ?? []).map(Number);
  }

  private static bare(version: unknown): string {
    return String(version ?? '').replace(/^v/, '');
  }

  get tone(): StatusTone {
    if (this.self && !this.self.updaterRunning) return StatusTone.DANGER;
    if (this.running) return StatusTone.INFO;
    if (this.failure) return StatusTone.DANGER;
    if (this.heldRolling || this.unknown) return StatusTone.WARNING;
    return this.hasUpdate ? StatusTone.INFO : StatusTone.SUCCESS;
  }

  get title(): string {
    if (this.self && !this.self.updaterRunning) return AdminI18n.t('settings.updates.status.cannotInstall');
    if (this.running && this.reason !== 'waitingPlugins') return AdminI18n.t('settings.updates.status.installing', { version: this.target });
    if (this.failure && !this.running) return AdminI18n.t('settings.updates.status.notInstalled', { version: PlatformUpdateView.bare(this.failure.to) });
    if (this.heldRolling) return AdminI18n.t('settings.updates.status.newVersion', { version: this.heldBy });
    if (this.unknown) return AdminI18n.t('settings.updates.status.unknown');
    if (this.hasUpdate) return AdminI18n.t('settings.updates.status.newVersion', { version: this.latest });
    return AdminI18n.t('settings.updates.frameworkUpToDate');
  }

  /** The version being installed: the updater's word once it has begun, the requested one until then. */
  private get target(): string {
    const { status, requested } = this.self;
    return PlatformUpdateView.bare(status?.state === 'updating' ? status.to : requested);
  }

  get text(): string {
    const status = this.self?.status;
    if (this.self && !this.self.updaterRunning) return AdminI18n.t('settings.updates.selfUpdate.notRunning');
    if (this.reason === 'waitingPlugins') return AdminI18n.t('settings.updates.selfUpdate.waitingPlugins', { version: this.heldBy });
    if (this.running) return this.runningText;
    if (this.heldRolling) return AdminI18n.t('settings.updates.selfUpdate.heldRolling', { version: this.heldBy, reason: DeployReasonText.of(status?.deployReason) });
    if (this.reason === 'heldFailed') return AdminI18n.t('settings.updates.selfUpdate.heldFailed', { version: this.heldBy, error: status?.error ?? '' });
    if (this.failure) return AdminI18n.t(`settings.updates.selfUpdate.${this.failure.state}`, { to: PlatformUpdateView.bare(this.failure.to), error: this.failure.error });
    if (this.turnedOff) return AdminI18n.t('settings.updates.selfUpdate.turnedOff');
    if (this.unknown) return `${this.checkError || AdminI18n.t(this.reason === 'unknown' ? 'settings.updates.selfUpdate.unknown' : 'settings.updates.theRegistryDidNotReport')} ${this.nowRunning}`;
    if (this.reason === 'heldBreaking') return AdminI18n.t('settings.updates.selfUpdate.heldBreaking', { version: this.heldBy });
    return this.hasUpdate ? this.nowRunning : this.currentText;
  }

  private get nowRunning(): string {
    return AdminI18n.t('settings.updates.status.nowRunning', { product: AppEnv.PRODUCT_NAME, version: this.installed });
  }

  /** What the sites do meanwhile is said only once the updater has decided how it replaces the apps. */
  private get runningText(): string {
    const status = this.self.status;
    if (status?.state === 'updating' && UpdateStepText.part(status.step) === 'undo') {
      return AdminI18n.t('settings.updates.selfUpdate.updating', { to: PlatformUpdateView.bare(status.to), step: UpdateStepText.of(status.step) });
    }
    const sites = status?.state !== 'updating' || !status.deployMode ? ''
      : AdminI18n.t(status.deployMode === 'rolling' ? 'settings.updates.status.sitesWork' : 'settings.updates.status.sitesStop');
    return [sites, AdminI18n.t('settings.updates.status.canClose')].filter(Boolean).join(' ');
  }

  /** The version in place, when it came and what it did to the sites, and what the update left as it was. */
  private get currentText(): string {
    const status = this.self?.status;
    const product = AppEnv.PRODUCT_NAME;
    if (status?.state !== 'succeeded' || !status.finishedAt || PlatformUpdateView.bare(status.to) !== this.installed) return `${product} ${this.installed}`;
    const rolling = status.deployMode === 'rolling';
    const said = AdminI18n.t(rolling ? 'settings.updates.status.updatedRolling' : 'settings.updates.status.updated', { product, version: this.installed, when: PlatformUpdateView.when(status.finishedAt) });
    const notes = [rolling ? '' : DeployReasonText.outcome(status.deployMode, status.deployReason), status.error].filter(Boolean);
    return notes.length ? `${said}. ${notes.join(' ')}` : said;
  }

  /** "today at 09:55", or the day and the time. */
  static when(at: string, now = new Date()): string {
    const date = new Date(at);
    const time = PlatformUpdateView.format(date, { hour: '2-digit', minute: '2-digit' });
    if (date.toDateString() === now.toDateString()) return AdminI18n.t('settings.updates.status.todayAt', { time });
    return PlatformUpdateView.format(date, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  }

  /** Without what a language writes after the time ("09:55 ч."), which ends in a full stop inside a sentence. */
  private static format(date: Date, options: Intl.DateTimeFormatOptions): string {
    const parts = new Intl.DateTimeFormat(AdminI18n.locale, options).formatToParts(date);
    if (parts[parts.length - 1]?.type === 'literal') parts.pop();
    return parts.map((part) => part.value).join('');
  }

  /** The four parts of a running update; none while it only waits or is being undone. */
  get steps(): IStatusCardStep[] {
    const status = this.self?.status;
    if (!this.running || status?.state !== 'updating') return [];
    const at = PlatformUpdateView.STEPS.findIndex((step) => step === UpdateStepText.part(status.step));
    if (at === -1) return [];
    return PlatformUpdateView.STEPS.map((step, index) => ({
      key: step,
      label: AdminI18n.t(`settings.updates.status.steps.${step}`),
      state: index < at ? ValueTimelineState.PAST : index === at ? ValueTimelineState.NOW : ValueTimelineState.NEXT,
    }));
  }
}
