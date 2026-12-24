import { ComponentType } from 'react';
import { AiText } from '@ai/i18n/ai-text';

/** One step in an assistant loading sequence — a label and the icon shown while it is active. */
export class PhaseStep {
  constructor(
    private readonly labelKey: string,
    readonly icon: ComponentType<{ size?: number; className?: string }>,
  ) {}

  get label(): string {
    return AiText.t(this.labelKey);
  }
}
