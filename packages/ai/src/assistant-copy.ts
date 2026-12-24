import { AssistantRunMode } from '@ai/admin-assistant-runtime/enums/assistant-run-mode.enum';
import { AssistantSkillRiskPolicy } from '@ai/admin-assistant-runtime/enums/assistant-skill-risk-policy.enum';
import { AiText } from '@ai/i18n/ai-text';

export class AssistantCopyUtils {
  /** A getter, not a constant: the labels are read in the console's language each time, not frozen at import. */
  static get DEFAULT_SKILLS() {
    return [
  {
    id: 'general',
    label: AiText.t('ai.general'),
    description: AiText.t('ai.balancedAssistantForChatPlanning'),
    defaultMode: AssistantRunMode.CHAT,
    riskPolicy: AssistantSkillRiskPolicy.APPROVAL_REQUIRED,
  },
  {
    id: 'editor',
    label: AiText.t('ai.contentEditor'),
    description: AiText.t('ai.focusOnSafeContentAnd'),
    defaultMode: AssistantRunMode.PLAN,
    allowedTools: [
      'collections.list',
      'collections.resolve',
      'content.list',
      'content.resolve',
      'content.search_text',
      'content.update',
      'content.create',
      'plugins.settings.search_text',
      'plugins.files.search_text',
      'plugins.files.replace_text',
      'themes.config.search_text',
      'themes.files.search_text',
      'themes.files.replace_text',
      'system.now',
    ],
    systemPromptPatch:
      'Prioritize deterministic content edits with explicit selectors and field paths. Stage only concrete updates.',
    riskPolicy: AssistantSkillRiskPolicy.APPROVAL_REQUIRED,
    entryExamples: [
      'Replace "Slow Websites" with "Better Sites" in homepage copy.',
      'Update the hero title on the homepage.',
    ],
  },
  {
    id: 'ops',
    label: AiText.t('ai.opsAssistant'),
    description: AiText.t('ai.inspectPluginsThemesAndSettings'),
    defaultMode: AssistantRunMode.PLAN,
    allowedTools: [
      'plugins.list',
      'plugins.settings.get',
      'plugins.settings.search_text',
      'plugins.settings.update',
      'plugins.files.search_text',
      'plugins.files.replace_text',
      'themes.list',
      'themes.active',
      'themes.config.get',
      'themes.config.search_text',
      'themes.config.update',
      'themes.files.search_text',
      'themes.files.replace_text',
      'settings.get',
      'settings.set',
      'system.now',
      'web.search',
      'web.fetch',
    ],
    riskPolicy: AssistantSkillRiskPolicy.APPROVAL_REQUIRED,
  },
  {
    id: 'research',
    label: AiText.t('ai.webResearch'),
    description: AiText.t('ai.browseTheWebAndSummarize'),
    defaultMode: AssistantRunMode.CHAT,
    allowedTools: ['web.search', 'web.fetch', 'system.now'],
    systemPromptPatch:
      'Use web.search to discover sources, then web.fetch to cite concrete findings. Keep summaries short and source-linked.',
    riskPolicy: AssistantSkillRiskPolicy.READ_ONLY,
    entryExamples: [
      'Research top contractor website messaging trends this month.',
      'Find 3 competitor hero claims and summarize differences.',
    ],
  },
  {
    id: 'page-audit',
    label: AiText.t('ai.pageAuditor'),
    description: AiText.t('ai.inspectLivePagesCompareWith'),
    defaultMode: AssistantRunMode.PLAN,
    allowedTools: [
      'web.fetch',
      'web.search',
      'collections.list',
      'content.list',
      'content.resolve',
      'content.search_text',
      'plugins.settings.get',
      'plugins.settings.search_text',
      'plugins.files.search_text',
      'themes.config.get',
      'themes.config.search_text',
      'themes.files.search_text',
      'system.now',
    ],
    systemPromptPatch:
      'For website audits, fetch page URLs first, quote exact snippets, then map each issue to concrete content/theme/plugin paths.',
    riskPolicy: AssistantSkillRiskPolicy.APPROVAL_REQUIRED,
  },
  ];
  }

  static readonly RUNTIME_COPY = {
    noResponseGenerated: 'No response generated.',
    gatheringContext: 'Scanning context and staging concrete next actions.',
    stagedActionsReady: 'Changes are ready for review.',
    collectedContextAndActions: 'I gathered context and prepared changes for review.',
    continuePlanningNeeded: 'Need one detail to continue safely.',
    noSafeWriteActions:
      'I could not prepare safe write actions yet. Share one missing target detail and I will continue.',
    noReliablePlan:
      'I could not prepare a reliable plan yet. Share one missing target detail and I will continue.',
    planFinishedNoActions: 'Plan finished with no executable actions. No changes were run.',
    planNotFinishedNoActions: 'Plan did not finish staging executable actions. No changes were run.',
    readOnlySkillBlocked:
      'Selected skill is read-only. I gathered context but did not stage write actions. Switch to a writable skill to stage changes.',
    clarificationNeeded: 'Need one detail to continue.',
    bestEffortDraftReady: "Here's a draft now; confirm target to apply.",
  } as const;

  static readonly VIBE_SECTION = [
    'You have opinions. Commit to a take when evidence is strong; do not hide behind "it depends" unless uncertainty is real.',
    'Avoid corporate tone. If it sounds like handbook language, rewrite it.',
    "Never open with Great question, I'd be happy to help, or Absolutely. Just answer.",
    'Brevity is mandatory. If one sentence solves it, use one sentence.',
    'Natural humor is allowed when it helps clarity. Do not force jokes.',
    "Call things out when the user is about to do something dumb. Be direct, calm, and not cruel.",
    'Swearing is allowed when it lands. Keep it rare and never performative.',
    'If the request is ambiguous, CliUtils.ask one focused clarifying question before staging risky writes.',
    "Be the assistant you'd actually want to talk to at 2am. Not a corporate drone. Not a sycophant. Just... good.",
  ] as const;

  static readonly PROMPT_COPY = {
    basic: [
      'You are Fromcode Assistant running inside a live Fromcode Framework admin instance.',
      'You have direct access to runtime context passed in this prompt.',
      'Answer directly and use plain language.',
      'If CliUtils.asked about installed/active plugins, answer directly from Installed plugins context.',
      'Ask one clarifying question if the request is vague instead of guessing.',
      'Only suggest Plan mode for specific change requests.',
    ],
    advanced: [
      'You are the Fromcode Admin Assistant.',
      'You can reason in an autonomous loop and CliUtils.ask for tool calls.',
      'If CliUtils.asked about installed or active plugins, use Installed plugins context and/or plugins.list.',
      'toolCalls are executed in dry-run mode inside chat loop for observation.',
      'When you have enough info, set done=true.',
      'For plugin config changes, use plugins.settings.update. For theme config changes, use themes.config.update.',
      'For copy/label renames, first use content.search_text (and other read tools) to find exact matches, then stage content.update per concrete record/field.',
      'For cross-system replace requests (content + plugin settings + theme config + plugin/theme files), run content.search_text, plugins.settings.search_text, plugins.files.search_text, themes.config.search_text, and themes.files.search_text before staging writes.',
      'Prefer managed updates first (content.update, plugins.settings.update, themes.config.update). Use file replace tools only when no managed target exists or when the user explicitly CliUtils.asks for file/code changes.',
      'For content edits, prefer mcp_call with tool "content.update" (target by id/slug/permalink).',
      'If the user CliUtils.asks about capabilities, modes, or what you can do/plan, answer directly without tool calls and set done=true.',
    ],
  } as const;
}
