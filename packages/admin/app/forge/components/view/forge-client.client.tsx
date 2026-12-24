import React from 'react';
import { Slot } from '@fromcode119/react';
import { SettingScreens } from '@fromcode119/core/client';
import { AppEnv } from '@/lib/env';
import { AdminComponent } from '@/components/view/admin-component.client';
import { FieldDisplayLabel } from '@/lib/collection/field-display-label';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminServices } from '@/lib/admin-services';
import { ConsoleFrameName } from '@/lib/console-frame-name';
import { SitePreviewLauncher } from '@/lib/tenants/site-preview-launcher';
import { ChatKitParts } from '@/app/forge/chat-kit-parts';
import { AdminRichText } from '@/components/ui/view/admin-rich-text.client';
import { StatePage } from '@/components/ui/view/state-page.client';

export class ForgeClient extends AdminComponent {
  /** What the assistant's page asks the console to do for it. */
  private readonly host = {
    openSite: SitePreviewLauncher.openRecord,
    consoleUrl: (path: string) => AdminPathUtils.toBrowserPath(path),
    frameName: ConsoleFrameName.PAGE_ONLY,
    collectionName: (slug: string) => {
      const collection = this.collection(slug);
      return ForgeClient.words(collection?.displayName || collection?.label || collection?.name);
    },
    fieldName: (slug: string, name: string) => {
      const field = this.collection(slug)?.fields?.find((entry: any) => entry.name === name);
      return field ? ForgeClient.words(FieldDisplayLabel.of(field)) : null;
    },
    settingName: (key: string) => {
      const shown = SettingScreens.of(key);
      return shown ? AdminI18n.t(shown.nameKey) : null;
    },
  };

  private collection(slug: string): Record<string, any> | undefined {
    const collections = (this.runtime?.plugins?.collections ?? []) as Array<Record<string, any>>;
    return collections.find((entry) => entry.slug === slug) ?? collections.find((entry) => entry.shortSlug === slug);
  }

  private static words(value: unknown): string | null {
    return AdminServices.getInstance().localization.resolveAnyString(value) || null;
  }

  render(): React.ReactNode {
  return (
    <div className="h-full min-h-0 w-full overflow-hidden">
      <Slot
        name="admin.minimal.root"
        props={{ kit: ChatKitParts.ALL, host: this.host }}
        fallback={
          <StatePage title={AppEnv.AI_NAME} hint={<AdminRichText k="shell.forge.noExtension" />} />
        }
      />
    </div>
  );
  }
}
