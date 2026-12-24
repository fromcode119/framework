import { IAccountFileGroup } from '@react/account/interfaces/account-file-group.interface';

/** One source's files in the account's Files section, under the source's own heading. */
export interface IAccountFileBlock {
  key: string;
  label: string;
  groups: IAccountFileGroup[];
}
