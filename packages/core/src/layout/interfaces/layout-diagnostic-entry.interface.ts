import { LayoutDiagnosticCode } from '@core/layout/enums/layout-diagnostic-code.enum';
import { LayoutDiagnosticSeverity } from '@core/layout/enums/layout-diagnostic-severity.enum';

export interface ILayoutDiagnosticEntry {
  code: LayoutDiagnosticCode;
  message: string;
  severity: LayoutDiagnosticSeverity;
  targetKey: string;
}
