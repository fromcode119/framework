import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';

export interface IAuthYourEmailFormProps extends IAuthFormProps {
  /** The provider the person came from (`{ key, label }`), as the server put it on the page. */
  provider?: unknown;
}
