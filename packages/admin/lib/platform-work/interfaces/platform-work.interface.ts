import { IPluginInstallOperation } from '@/lib/interfaces/plugin-install-operation.interface';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';

/** A piece of the platform's work this browser started or found running. */
export interface IPlatformWork {
  id: string;
  kind: PlatformWorkKind;
  /** The versions it is to end at, by plugin; empty when they are not known. */
  targets: Record<string, string>;
  /** The step it is on, in the console's language. */
  message: string;
  /** 0–100, or null while how far it is cannot be told. */
  percent: number | null;
  /** The operation's last answer, so a page opened later knows whether a restart was announced. */
  operation: IPluginInstallOperation | null;
  startedAt: number;
  /** Its card was closed: the work goes on, and how it ended is still said. */
  closed?: boolean;
}
