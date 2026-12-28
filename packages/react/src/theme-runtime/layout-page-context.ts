import { Context as ReactorContext } from '@fromcode119/react-class-components';

/**
 * The page the theme layout is drawing, as `PageStyleProvider` received it. A framework surface a layout
 * places by itself (the sign-in forms, drawn by URL) reads what the page carries for it from here, so
 * no theme has to thread page data through to it. Null outside a theme layout.
 */
export class LayoutPageContext {
  static readonly context = new ReactorContext<Record<string, unknown> | null>(null).raw;
}
