import { IDocumentInlineScripts } from './document-inline-scripts.interface';

/**
 * What a document takes from the build of the process that renders it, not from the api: the runtime
 * script's path, the layout's inline CSS, the boot scripts and the banner's CSS. The renderer supplies
 * them, so the plan can be gathered wherever the api is.
 */
export interface IDocumentAssets {
  runtimeScriptPath(): string;
  layoutInlineCss(): string;
  /** The same CSS as a file of the build the browser keeps; '' when the build published none. */
  layoutCssPath(): string;
  inlineScripts(): IDocumentInlineScripts;
  bannerCss(): string;
}
