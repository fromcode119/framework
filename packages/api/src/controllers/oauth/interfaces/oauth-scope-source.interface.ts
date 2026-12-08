/** Where the scope vocabulary comes from: the registered tools, and the extension a namespace belongs to. */
export interface IOAuthScopeSource {
  toolNames(req: unknown): string[];
  /** Each registered tool with the permission a caller must hold to use it. */
  tools(req: unknown): Array<{ name: string; permission: string }>;
  /** The display name of the extension whose slug is `namespace`, or '' when the namespace is the platform's own. */
  extensionName(namespace: string): string;
}
