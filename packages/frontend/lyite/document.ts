import { ProgramDocument } from '@/lib/ssr/program/program-document';

export function document(request: any): string {
  return ProgramDocument.render(request);
}
