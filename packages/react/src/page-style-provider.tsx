import { ReactNode } from 'react';
import { Reactor, prop } from '@fromcode119/react-class-components';
import { PageStyleContext } from '@react/page-style-context';
import { LayoutPageContext } from '@react/theme-runtime/layout-page-context';
import { IPageStyleContextValue } from '@react/interfaces/page-style-context-value.interface';

/**
 * Provides {@link PageStyleContext}. Hook-free class: the context value object is rebuilt only
 * when its inputs (styleVariant / styleConfig) change (instance memoization), preserving the
 * referential stability the previous useMemo gave so consumers don't re-render needlessly.
 *
 * It hands on the page itself too ({@link LayoutPageContext}): a theme whose layouts have a wrapper of their
 * own gives its page here, and the sign-in form such a layout places reads what the page carries for it.
 */
export class PageStyleProvider extends Reactor {
  @prop declare page: { styleVariant?: string } | null | undefined;
  @prop declare themeStyleVariants: Record<string, Record<string, unknown>> | undefined;
  @prop declare children: ReactNode;

  private memoVariant = '';
  private memoConfig: Record<string, unknown> | null = null;
  private memoValue: IPageStyleContextValue = { styleVariant: 'default', styleConfig: null };

  render(): ReactNode {
    const styleVariant = String(this.page?.styleVariant || 'default').trim();
    const styleConfig = this.themeStyleVariants?.[styleVariant] ?? null;
    if (styleVariant !== this.memoVariant || styleConfig !== this.memoConfig) {
      this.memoVariant = styleVariant;
      this.memoConfig = styleConfig;
      this.memoValue = { styleVariant, styleConfig };
    }
    return (
      <PageStyleContext.context.Provider value={this.memoValue}>
        <LayoutPageContext.context.Provider value={(this.page as Record<string, unknown> | null | undefined) ?? null}>
          {this.children}
        </LayoutPageContext.context.Provider>
      </PageStyleContext.context.Provider>
    );
  }
}
