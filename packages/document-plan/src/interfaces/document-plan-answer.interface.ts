import { IDocumentPlan } from './document-plan.interface';
import { IThemeRenderPlan } from './theme-render-plan.interface';

/** A document as data: its plan, and what drawing the theme's markup takes (null when the site has no theme). */
export interface IDocumentPlanAnswer {
  plan: IDocumentPlan;
  render: IThemeRenderPlan | null;
}
