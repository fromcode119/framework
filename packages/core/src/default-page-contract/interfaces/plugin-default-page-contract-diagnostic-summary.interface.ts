import { IPluginDefaultPageContractBackfillPlanSummary } from '@core/default-page-contract/interfaces/plugin-default-page-contract-backfill-plan-summary.interface';
import { IPluginDefaultPageContractMaterializationPlanSummary } from '@core/default-page-contract/interfaces/plugin-default-page-contract-materialization-plan-summary.interface';
import { IPluginDefaultPageContractDiagnosticResolvedSummary } from '@core/default-page-contract/interfaces/plugin-default-page-contract-diagnostic-resolved-summary.interface';

export interface IPluginDefaultPageContractDiagnosticSummary {
  resolvedContracts: IPluginDefaultPageContractDiagnosticResolvedSummary;
  materializationPlan?: IPluginDefaultPageContractMaterializationPlanSummary;
  backfillPlan?: IPluginDefaultPageContractBackfillPlanSummary;
}
