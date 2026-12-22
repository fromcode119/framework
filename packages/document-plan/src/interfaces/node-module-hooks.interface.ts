/**
 * `module.registerHooks` as this package calls it. The packages of the framework compile against more
 * than one `@types/node`, and the older ones do not declare it, so a build that loaded one of those
 * first could not compile the call. Node has had the function since 22.15.
 */
export interface INodeModuleHooks {
  registerHooks(hooks: {
    load?(
      url: string,
      context: Record<string, unknown>,
      nextLoad: (url: string, context: Record<string, unknown>) => { format?: string | null; source?: string | ArrayBuffer | ArrayBufferView | null; shortCircuit?: boolean },
    ): { format?: string | null; source?: string | ArrayBuffer | ArrayBufferView | null; shortCircuit?: boolean };
    resolve?(
      specifier: string,
      context: { parentURL?: string } & Record<string, unknown>,
      nextResolve: (specifier: string, context: Record<string, unknown>) => { url: string; format?: string | null; shortCircuit?: boolean },
    ): { url: string; format?: string | null; shortCircuit?: boolean };
  }): unknown;
}
