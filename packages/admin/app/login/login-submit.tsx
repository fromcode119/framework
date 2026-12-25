import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';

import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';

/** The one primary button of a signed-out screen; while busy it keeps its words and shows a spinner. */
export class LoginSubmit extends PureReactor {
  declare props: Pick<LoginSubmit, 'label' | 'isLoading'>;

  @prop declare label: string;
  @prop declare isLoading: boolean;

  render(): ReactNode {
    return <Button type="submit" variant={ButtonVariant.PRIMARY} block isLoading={this.isLoading}>{this.label}</Button>;
  }
}
