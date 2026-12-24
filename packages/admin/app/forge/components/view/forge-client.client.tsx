import React from 'react';
import { PureReactor } from '@fromcode119/react-class-components';
import { Slot } from '@fromcode119/react';
import { AppEnv } from '@/lib/env';
import { ChatKitParts } from '@/app/forge/chat-kit-parts';
import { AdminRichText } from '@/components/ui/view/admin-rich-text.client';
import { StatePage } from '@/components/ui/view/state-page.client';

export class ForgeClient extends PureReactor {
  render(): React.ReactNode {
  return (
    <div className="h-full min-h-0 w-full overflow-hidden">
      <Slot
        name="admin.minimal.root"
        props={{ kit: ChatKitParts.ALL }}
        fallback={
          <StatePage title={AppEnv.AI_NAME} hint={<AdminRichText k="shell.forge.noExtension" />} />
        }
      />
    </div>
  );
  }
}
