/**
 * What the site that sold a workspace grants it: the plan its owner holds there, the limits that plan
 * sets (keyed `<plugin slug>:<limit id>`, as each plugin declares through the `workspace-limit`
 * capability), and where the owner changes plan.
 */
export interface IWorkspacePlanGrant {
  plan: { slug: string; name: string };
  limits: Record<string, number>;
  /** Absolute address of the selling site's page for changing plan; '' when it names none. */
  upgradeUrl: string;
}
