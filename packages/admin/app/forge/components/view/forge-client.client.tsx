import React from 'react';
import { PureReactor } from '@fromcode119/react-class-components';
import { Slot } from '@fromcode119/react';
import { AppEnv } from '@/lib/env';
import { AdminPathUtils } from '@/lib/admin-path';
import { ConsoleFrameName } from '@/lib/console-frame-name';
import { SitePreviewLauncher } from '@/lib/tenants/site-preview-launcher';
import { ChatKitParts } from '@/app/forge/chat-kit-parts';
import { AdminRichText } from '@/components/ui/view/admin-rich-text.client';
import { StatePage } from '@/components/ui/view/state-page.client';

export class ForgeClient extends PureReactor {
  /** What the assistant's page asks the console to do for it. */
  private static readonly HOST = { openSite: SitePreviewLauncher.openRecord, consoleUrl: (path: string) => AdminPathUtils.toBrowserPath(path), frameName: ConsoleFrameName.PAGE_ONLY };

  render(): React.ReactNode {
  return (
    <div className="h-full min-h-0 w-full overflow-hidden">
      <Slot
        name="admin.minimal.root"
        props={{ kit: ChatKitParts.ALL, host: ForgeClient.HOST }}
        fallback={
          <StatePage title={AppEnv.AI_NAME} hint={<AdminRichText k="shell.forge.noExtension" />} />
        }
      />
    </div>
  );
  }
}
