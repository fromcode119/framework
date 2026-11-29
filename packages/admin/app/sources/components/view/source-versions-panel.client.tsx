import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/view/button.client';
import { Select } from '@/components/ui/view/select.client';
import { Switch } from '@/components/ui/view/switch.client';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { SourceVersionsActions } from '@/app/sources/components/view/source-versions-actions.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { Badge } from '@/components/ui/view/badge.client';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';

/**
 * The version panel inside an opened Sources row: installed against built, automatic updating, and
 * installing a chosen version. The top of the chain — see `SourceVersionsState`.
 */
export class SourceVersionsPanel extends SourceVersionsActions {
  private get versionOptions(): { value: string; label: string }[] {
    return (this.versions?.available ?? []).map((version) => ({
      value: version,
      label: `v${version}${version === this.versions?.installed ? ` (${AdminI18n.t('sources.installedMarker')})` : ''}`,
    }));
  }

  private renderFacts(): ReactNode {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="fc-tone-muted">
          {AdminI18n.t('sources.installedLabel')}{' '}
          <strong className="font-medium fc-tone-text">
            {this.versions?.installed ? `v${this.versions.installed}` : AdminI18n.t('sources.notInstalled')}
          </strong>
        </span>
        <span className="fc-tone-muted">
          {AdminI18n.t('sources.lastBuiltLabel')}{' '}
          <strong className="font-medium fc-tone-text">
            {this.versions?.built ? `v${this.versions.built}` : AdminI18n.t('sources.never')}
          </strong>
        </span>
        {this.versionsDiffer ? (
          <Badge variant={BadgeVariant.WARNING}>
            {AdminI18n.t('sources.builtVersionIsNotThe')}
          </Badge>
        ) : null}
      </div>
    );
  }

  /**
   * Disabled only while an install runs. Reinstalling the version already in place is harmless, and
   * after a failed install it is precisely the way back.
   */
  private renderInstall(): ReactNode {
    if (!this.versions?.available.length) {
      return <span className="fc-tone-muted">{AdminI18n.t('sources.noPackagesAreStagedFor')}</span>;
    }
    return (
      <div className="flex flex-wrap items-center gap-2">
        <label className="fc-tone-muted">{AdminI18n.t('sources.installVersion')}</label>
        <Select value={this.chosenVersion} options={this.versionOptions} onChange={this.chooseVersion} size={FieldSize.SM} className="w-44" />
        <Button onClick={this.installChosen} disabled={Boolean(this.installing) || !this.chosenVersion} variant={ButtonVariant.OUTLINE}>
          {this.installing ? AdminI18n.t('sources.installingV', { installing: this.installing }) : AdminI18n.t('sources.install')}
        </Button>
        <span className="fc-tone-muted">{AdminI18n.t('sources.everyVersionThisInstallationStill')}</span>
      </div>
    );
  }

  /** Any release the repository has, built on request into the list above. */
  private renderReleases(): ReactNode {
    if (this.releases === null) {
      return (
        <div>
          <Button onClick={this.loadReleases} disabled={this.loadingReleases} variant={ButtonVariant.GHOST}>
            {this.loadingReleases ? AdminI18n.t('sources.readingReleases') : AdminI18n.t('sources.olderReleases')}
          </Button>
        </div>
      );
    }
    if (!this.releases.length) return <span className="fc-tone-muted">{AdminI18n.t('sources.noReleases')}</span>;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <label className="fc-tone-muted">{AdminI18n.t('sources.buildRelease')}</label>
        <Select value={this.chosenRelease} options={this.releases.map((release) => ({ value: release, label: release }))} onChange={this.chooseRelease} size={FieldSize.SM} className="w-44" />
        <Button onClick={this.buildChosenRelease} disabled={Boolean(this.buildingRelease) || !this.chosenRelease} variant={ButtonVariant.OUTLINE}>
          {this.buildingRelease ? AdminI18n.t('sources.buildingRelease', { release: this.buildingRelease }) : AdminI18n.t('sources.build')}
        </Button>
        <span className="fc-tone-muted">{AdminI18n.t('sources.buildReleaseHint')}</span>
      </div>
    );
  }

  render(): ReactNode {
    if (this.loadingVersions) return <span className="fc-size-xs fc-tone-muted">{AdminI18n.t('sources.readingVersions')}</span>;
    return (
      <div className="flex flex-col gap-2 fc-size-xs">
        {this.renderFacts()}
        {/* The same setting as Edit's "Update if already installed", offered where an operator asks
            "keep this current". Turning it ON also sets "Install after build", which it depends on. */}
        <Switch
          checked={this.autoUpdateEnabled}
          onChange={this.toggleAutoUpdate}
          disabled={this.savingAutoUpdate}
          label={AdminI18n.t('sources.updateAutomatically')}
          description={AdminI18n.t('sources.replaceTheRunningVersionWhenever')}
        />
        {this.renderInstall()}
        {this.renderReleases()}
        {this.versionError ? <span className="fc-tone-danger">{this.versionError}</span> : null}
      </div>
    );
  }
}
