/** One record an account section opens with: the plugin that owns it, its key, and the plugin's own route for it. */
export interface IAccountRecordRequest {
  slug: string;
  key: string;
  path: string;
  /** The route's fixed parameters, sorted. */
  query: string;
}
