/** Where one name a package's barrel exports really lives: the file, and the name that file exports it as. */
export interface IThemeSsrBarrelTarget {
  fileUrl: string;
  exportedAs: string;
}
