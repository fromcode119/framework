import { ReactNode } from 'react';
import { prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Loader } from '@/components/ui/view/loader.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** Opens another page in this one's place, so Back does not return to the empty address. */
export class OpenPage extends AdminComponent {
  @prop declare path: string;

  componentDidMount(): void {
    this.router.replace(this.path);
  }

  render(): ReactNode {
    return <div className="flex-1 flex items-center justify-center"><Loader label={AdminI18n.t('common.loading')} /></div>;
  }
}
