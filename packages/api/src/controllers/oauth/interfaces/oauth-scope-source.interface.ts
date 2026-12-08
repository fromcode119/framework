/** Where the scope vocabulary comes from: the registered tool names, and the extension a namespace belongs to. */
export interface IOAuthScopeSource {
  toolNames(req: unknown): string[];
  /** The display name of the extension whose slug is `namespace`, or '' when the namespace is the platform's own. */
  extensionName(namespace: string): string;
}
