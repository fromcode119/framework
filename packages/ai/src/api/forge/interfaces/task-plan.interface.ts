import { TaskProgress } from '@ai/api/forge/enums/task-progress.enum';

import { ISubtask } from '@ai/api/forge/interfaces/subtask.interface';
import { ICheckpoint } from '@ai/api/forge/interfaces/checkpoint.interface';
import { ITaskDependency } from '@ai/api/forge/interfaces/task-dependency.interface';

export interface ITaskPlan {
  id: string;
  goalStatement: string;
  subtasks: ISubtask[];
  dependencies: ITaskDependency[];
  checkpoints: ICheckpoint[];
  createdAt: number;
  estimatedTotalDuration: number;
  actualTotalDuration?: number;
  status: TaskProgress | 'abandoned';
}
