export interface IAuthDetailsFormState {
  phone: string;
  /** '' for none given, null while what is typed is not a real date. */
  birthDate: string | null;
  /** The person's record has been read, so saving cannot overtake it. */
  loaded: boolean;
  loading: boolean;
  error: string;
}
