import { IPluginDefaultPageContractResolutionInput } from '@core/default-page-contract/interfaces/plugin-default-page-contract-resolution-input.interface';

import { IPluginDefaultPageContractDiagnosticMaterializationInput } from '@core/default-page-contract/interfaces/plugin-default-page-contract-diagnostic-materialization-input.interface';
import { IPluginDefaultPageContractDiagnosticBackfillInput } from '@core/default-page-contract/interfaces/plugin-default-page-contract-diagnostic-backfill-input.interface';

export interface IPluginDefaultPageContractDiagnosticInput {
  resolution?: IPluginDefaultPageContractResolutionInput;
  materialization?: IPluginDefaultPageContractDiagnosticMaterializationInput;
  backfill?: IPluginDefaultPageContractDiagnosticBackfillInput;
}
