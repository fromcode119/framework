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
  /**
   * A credit line the selling site asks this workspace to add to what it sends on the owner's behalf
   * (for example a "sent with" line on a free plan); '' when the plan asks for none.
   */
  attribution: string;
  /**
   * What the selling site shows the owner about this plan there, in the selling site's own shape (the
   * plans it offers, how the plan is paid). Stored as given and handed to the workspace as given; the
   * platform reads nothing in it. Absent or over `WorkspaceSale.DETAILS_MAX` characters as
   * JSON: an empty object.
   */
  details?: Record<string, unknown>;
}
