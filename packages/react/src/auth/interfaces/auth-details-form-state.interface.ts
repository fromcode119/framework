export interface IAuthDetailsFormState {
  phone: string;
  /** '' for none given, null while the three numbers are not a real date. */
  birthDate: string | null;
  /** The date the person's record already has; the field starts from it. */
  knownBirthDate: string;
  /** The person's record has been read, so saving cannot overtake it. */
  loaded: boolean;
  loading: boolean;
  error: string;
}
