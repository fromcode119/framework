export interface IAccountProfilePanelState {
  loading: boolean;
  saving: boolean;
  saved: boolean;
  error: string;
  birthDateInvalid: boolean;
  birthDateError: boolean;
  person: Record<string, any> | null;
}
