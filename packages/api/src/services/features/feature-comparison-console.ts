import { Request } from 'express';
import { Feature, FeatureAudience, FeatureAudienceKind, FeatureComparison, FeatureComparisonMaths, FeatureComparisonStore, FeatureComparisonVerdict, FeatureGoals, IFeatureGoal, PluginManager } from '@fromcode119/core';
import { AdminConsoleLocale } from '@api/services/system/admin-console-locale';

/** The comparisons as the console shows and starts them: the goals to choose from, how long one takes and what it says. */
export class FeatureComparisonConsole {
  private static readonly DAY_MS = 24 * 60 * 60 * 1000;
  private readonly sources: FeatureGoals;
  private readonly store: FeatureComparisonStore;

  constructor(private readonly manager: PluginManager) {
    this.sources = new FeatureGoals(manager as any);
    this.store = new FeatureComparisonStore((manager as any).db);
  }

  /** What the console needs to know before anybody chooses: whether goals are counted here, and whether visitors are asked. */
  get available(): { goals: boolean; visitors: boolean } {
    return { goals: this.sources.areCounted, visitors: this.sources.visitorsAreAsked };
  }

  async goals(req: Request): Promise<Record<string, unknown>> {
    const goals = await this.sources.list(await AdminConsoleLocale.resolve(this.manager, req));
    return {
      goals: goals.map((goal) => ({
        id: goal.id,
        label: goal.label,
        // Nobody reached it lately: what to expect of it cannot be told, so it cannot be compared by.
        sizes: FeatureComparisonMaths.DIFFERENCES.map((difference) => FeatureComparisonConsole.size(goal, difference)),
      })),
    };
  }

  /** Starts one; answers its id, or what is wrong with the choice. */
  async start(req: Request, feature: Feature, goalId: string, difference: number): Promise<{ id: string } | { refused: string }> {
    if (!FeatureComparisonMaths.DIFFERENCES.includes(difference)) return { refused: 'difference_unknown' };
    const goal = (await this.sources.list(await AdminConsoleLocale.resolve(this.manager, req))).find((entry) => entry.id === goalId);
    if (!goal) return { refused: 'goal_unknown' };
    const needed = FeatureComparisonConsole.size(goal, difference).people;
    if (!needed) return { refused: 'goal_never_reached' };
    await this.store.end(feature.id);
    return { id: await this.store.start(feature.id, goal, needed) };
  }

  end(featureId: string): Promise<void> {
    return this.store.end(featureId);
  }

  /** How the feature's comparison stands. The first look after there are enough people settles the answer for good. */
  async standing(audience: FeatureAudience, before: FeatureAudience): Promise<Record<string, unknown> | null> {
    if (audience.kind !== FeatureAudienceKind.COMPARISON) return null;
    const comparison = (await this.store.all()).find((entry) => entry.id === audience.members[0]);
    if (!comparison) return null;
    const totals = await this.store.totals(comparison);
    const verdict = FeatureComparisonMaths.verdict(totals, comparison.needed);
    if (!comparison.result && verdict !== FeatureComparisonVerdict.WAITING) await this.store.settle(comparison, totals);
    const people = totals.with.people + totals.without.people;
    return {
      goal: comparison.goalName,
      isGoalCounted: this.sources.isCounted(comparison.goal),
      needed: comparison.needed,
      people,
      daysLeft: verdict === FeatureComparisonVerdict.WAITING ? FeatureComparisonConsole.daysLeft(comparison, people) : 0,
      startedAt: comparison.startedAt,
      verdict: String(verdict.value),
      with: totals.with,
      without: totals.without,
      before: (before.kind === FeatureAudienceKind.COMPARISON ? FeatureAudience.NOBODY : before).toRecord(),
    };
  }

  /** `days` is null when nobody visited lately, so there is no pace to go by. */
  private static size(goal: IFeatureGoal, difference: number): { difference: number; people: number; days: number | null } {
    const people = goal.visitors ? FeatureComparisonMaths.needed(goal.reached / goal.visitors, difference) : 0;
    return { difference, people, days: people ? Math.ceil((people * FeatureGoals.DAYS) / goal.visitors) : null };
  }

  /** At the pace so far; null during the first day, which says nothing yet. */
  private static daysLeft(comparison: FeatureComparison, people: number): number | null {
    const days = (Date.now() - Date.parse(comparison.startedAt)) / FeatureComparisonConsole.DAY_MS;
    return days >= 1 && people > 0 ? Math.ceil((Math.max(0, comparison.needed - people) * days) / people) : null;
  }
}
