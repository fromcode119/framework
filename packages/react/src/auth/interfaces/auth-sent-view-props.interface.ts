import { MouseEvent as ReactMouseEvent } from 'react';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';

export interface IAuthSentViewProps extends IAuthFormProps {
  view: AuthView;
  title: string;
  /** Names the address where it holds `{{email}}`. */
  body: string;
  email: string;
  busy: boolean;
  notice: string;
  error: string;
  onAgain: () => void;
  /** Absent where the account already belongs to the address, which cannot be changed here. */
  onChange?: () => void;
  backLabel: string;
  onBack?: (event: ReactMouseEvent) => void;
}
