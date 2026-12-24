import { ComponentType } from 'react';
import { Enum } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { ConversationMode } from '@ai/enums/conversation-mode.enum';
import { AiText } from '@ai/i18n/ai-text';
import { PhaseStep } from '@ai/components/phase-step';

/**
 * The assistant's conversation modes as a method-bearing enum — each member owns its picker metadata
 * (icon/label/description) AND its loading sequence, so the mode selector, composer toolbar and loading
 * indicator all derive from one source instead of duplicating inline option tables.
 */
export class AssistantMode extends Enum {
  static readonly CHAT = new AssistantMode(ConversationMode.CHAT, FrameworkIcons.MessageSquare, [
    new PhaseStep('ai.phases.processingYourRequest', FrameworkIcons.Activity),
    new PhaseStep('ai.phases.analyzingContext', FrameworkIcons.Search),
    new PhaseStep('ai.phases.preparingResponse', FrameworkIcons.File),
  ]);

  static readonly BUILD = new AssistantMode(ConversationMode.BUILD, FrameworkIcons.Wrench, [
    new PhaseStep('ai.phases.analyzingYourRequest', FrameworkIcons.Search),
    new PhaseStep('ai.phases.scanningWorkspace', FrameworkIcons.Database),
    new PhaseStep('ai.phases.planningSafeChanges', FrameworkIcons.Shield),
    new PhaseStep('ai.phases.preparingActionPlan', FrameworkIcons.File),
  ]);

  static readonly QUICKFIX = new AssistantMode(ConversationMode.QUICKFIX, FrameworkIcons.Zap, [
    new PhaseStep('ai.phases.analyzingYourRequest', FrameworkIcons.Zap),
    new PhaseStep('ai.phases.selectingTools', FrameworkIcons.Wrench),
    new PhaseStep('ai.phases.runningDiagnosticChecks', FrameworkIcons.Settings),
    new PhaseStep('ai.phases.preparingResponse', FrameworkIcons.Check),
  ]);

  private constructor(
    value: ConversationMode,
    readonly icon: ComponentType<{ size?: number; className?: string }>,
    readonly loadingPhases: readonly PhaseStep[],
  ) {
    super(value.value);
  }

  /** Read in the console's language each time: a constant would freeze the language the page was loaded in. */
  get label(): string {
    return AiText.t(`ai.modes.${this.value}.label`);
  }

  get description(): string {
    return AiText.t(`ai.modes.${this.value}.description`);
  }

  /** The mode value, typed as the domain union rather than the base `Enum`'s plain string. */
  get mode(): ConversationMode {
    return this.value as unknown as ConversationMode;
  }

  /** The member for a mode value, falling back to CHAT for unknown values. */
  static resolve(value: string): AssistantMode {
    return AssistantMode.fromValue(value) ?? AssistantMode.CHAT;
  }
}
