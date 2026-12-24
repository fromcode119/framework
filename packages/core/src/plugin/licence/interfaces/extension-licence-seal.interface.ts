/** `licence.json` inside a handed-over extension: whose keys it accepts. */
export interface IExtensionLicenceSeal {
  product: string;
  /** The seller's Ed25519 public key, PEM. */
  publicKey: string;
}
