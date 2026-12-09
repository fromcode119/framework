/** One path the framework owns: the recipe its page carries, its title key, when it is offered, and what it carries. */
export interface IFrameworkSitePageRoute {
  readonly recipe: string;
  readonly titleKey: string;
  readonly needsAuth: boolean;
  readonly needsRegistration: boolean;
  /** The page shows the social sign-in buttons, so it carries the site's providers for the first paint. */
  readonly listsProviders: boolean;
}
