import { IDocumentAssets } from '../interfaces/document-assets.interface';
import { IDocumentPlanAnswer } from '../interfaces/document-plan-answer.interface';
import { DocumentRenderTiming } from './document/document-render-timing';
import { DocumentPlanGatherer } from './document-plan-gatherer';
import { DocumentRoute } from './document-route';
import { ThemeRenderInputs } from './ssr/theme-render-inputs';
import { ThemeRenderPlan } from './ssr/theme-render-plan';

/** A routed document as data: the plan and what the theme render needs, gathered side by side. Whoever draws it takes it from here. */
export class DocumentPlanAnswer {
  static async of(route: DocumentRoute, timing: DocumentRenderTiming, assets: IDocumentAssets): Promise<IDocumentPlanAnswer> {
    const [plan, inputs] = await Promise.all([
      DocumentPlanGatherer.gather(route.planRequest(), timing, assets),
      ThemeRenderInputs.gather(route.renderRequest(), timing),
    ]);
    return { plan, render: inputs ? ThemeRenderPlan.of(inputs) : null };
  }
}
