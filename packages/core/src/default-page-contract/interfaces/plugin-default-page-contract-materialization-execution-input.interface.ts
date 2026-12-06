import { IPluginDefaultPageContractMaterializationPlan } from '@core/default-page-contract/interfaces/plugin-default-page-contract-materialization-plan.interface';
import { IPluginDefaultPageContractPageLookupRepository } from '@core/default-page-contract/interfaces/plugin-default-page-contract-page-lookup-repository.interface';
import { IPluginDefaultPageContractPageCreateRepository } from '@core/default-page-contract/interfaces/plugin-default-page-contract-page-create-repository.interface';
import { IPluginDefaultPageContractAssociationSnapshotRepository } from '@core/default-page-contract/interfaces/plugin-default-page-contract-association-snapshot-repository.interface';
import { IPluginDefaultPageContractAssociationPersistRepository } from '@core/default-page-contract/interfaces/plugin-default-page-contract-association-persist-repository.interface';

export interface IPluginDefaultPageContractMaterializationExecutionInput {
  plan: IPluginDefaultPageContractMaterializationPlan;
  pageLookupRepository: IPluginDefaultPageContractPageLookupRepository;
  pageCreateRepository: IPluginDefaultPageContractPageCreateRepository;
  associationSnapshotRepository: IPluginDefaultPageContractAssociationSnapshotRepository;
  associationPersistRepository: IPluginDefaultPageContractAssociationPersistRepository;
}
