/** What a handed-over package says about itself, in `data/own-copy.json` of the server it is unpacked on. */
export interface IOwnCopyContents {
  /** The plugins that came in the package; approved with it, once. */
  plugins: string[];
  host: string;
  /** The site's archive, relative to the backups folder; '' in a package of updates. */
  archive: string;
  /** Opens the archive's stored credentials. */
  passphrase: string;
  /** Set once the plugins above have been switched on, so a later version is approved like any other. */
  pluginsOn?: boolean;
}
