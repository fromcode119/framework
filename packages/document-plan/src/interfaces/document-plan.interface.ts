import { IDocumentMetadata } from './document-metadata.interface';
import { IDocumentInlineScripts } from './document-inline-scripts.interface';
import { IInjectionDescriptor } from './injection-descriptor.interface';

/**
 * Everything a document needs that does not depend on rendering the theme: resolved once, as plain data
 * (it survives `JSON.stringify`), so the process that renders the HTML needs no access to the api, the
 * site's settings or the visitor's session. `markup` — the server-rendered theme — is the one input that
 * comes from outside it.
 */
export interface IDocumentPlan {
  locale: string;
  status: number;
  /** The language-specific content the page was resolved from; carried into the runtime config verbatim. */
  content: Record<string, unknown> | null;
  layoutName: string;
  pageKind: string;
  notFoundPath: string;
  apiUrl: string;
  page: IDocumentMetadata;
  site: IDocumentMetadata;
  schema: string[];
  /** `ThemeHeadModel.toData()`, or null when the site has no theme. */
  theme: Record<string, unknown> | null;
  headInjections: IInjectionDescriptor[];
  bodyStartInjections: IInjectionDescriptor[];
  frontend: Record<string, unknown>;
  /** The whole dictionary; the document inlines only the paths the render read. */
  translations: Record<string, unknown>;
  pageDocPrefetch: Record<string, unknown>;
  preview: boolean;
  contentPreview: boolean;
  nonProduction: boolean;
  runtimeScriptPath: string;
  layoutInlineCss: string;
  inlineScripts: IDocumentInlineScripts;
  bannerCss: string;
  protectContacts: boolean;
  /** The site offers its pages as Markdown to a client that asks for it (`IHeadData.markdownAlternate`). */
  markdownAlternate: boolean;
}
