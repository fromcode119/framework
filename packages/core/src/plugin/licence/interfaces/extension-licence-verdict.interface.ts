/** Whether an extension may run here, and in plain words why not. */
export interface IExtensionLicenceVerdict {
  ok: boolean;
  /** Empty when `ok`. */
  message: string;
}
