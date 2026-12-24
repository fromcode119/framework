/**
 * A tool's answer, cut to what fits in the conversation.
 *
 * A page with forty blocks does not fit whole, so long text and long lists are cut — and SAY so with a
 * marker. The marker is also what `isCut` looks for before a change is prepared: a model that copied a
 * cut value back into a write would otherwise replace the full text with the shortened one.
 */
export class AgentToolResult {
  private static readonly MARKER = '[cut:';
  private static readonly BUDGET = 16000;
  /** Tried in order until the answer fits: characters per text, entries per list. */
  private static readonly LIMITS = [[2400, 60], [700, 40], [240, 25], [100, 12]] as const;

  static toText(value: unknown): string {
    let text = '';
    for (const [characters, entries] of AgentToolResult.LIMITS) {
      text = JSON.stringify(AgentToolResult.cut(value, characters, entries)) ?? 'null';
      if (text.length <= AgentToolResult.BUDGET) return text;
    }
    return `${text.slice(0, AgentToolResult.BUDGET)} ${AgentToolResult.MARKER} the rest did not fit]`;
  }

  static isCut(value: unknown): boolean {
    return (JSON.stringify(value) ?? '').includes(AgentToolResult.MARKER);
  }

  private static cut(value: any, characters: number, entries: number): unknown {
    if (typeof value === 'string') {
      return value.length > characters
        ? `${value.slice(0, characters)} ${AgentToolResult.MARKER} ${value.length - characters} more characters]`
        : value;
    }
    if (Array.isArray(value)) {
      const kept = value.slice(0, entries).map((entry) => AgentToolResult.cut(entry, characters, entries));
      if (value.length > entries) kept.push(`${AgentToolResult.MARKER} ${value.length - entries} more entries]`);
      return kept;
    }
    if (value instanceof Date) return value.toISOString();
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, AgentToolResult.cut(entry, characters, entries)]));
    }
    return value;
  }
}
