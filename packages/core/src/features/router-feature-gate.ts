import { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * The gate of a route declared inside a router (BaseRouter) that names a feature. The router does not know whose
 * it is; `context.api.use` does, and binds every such gate to its plugin. One that nobody bound lets nobody by.
 */
export class RouterFeatureGate {
  static readonly CODE = 'FEATURE_NOT_OPEN';

  /** A symbol shared by every copy of this package, since a plugin may hold its own. */
  private static readonly BIND = Symbol.for('fromcode.routerFeatureGate.bind');
  private static readonly KEY = Symbol.for('fromcode.routerFeatureGate.key');

  static handler(feature: string): RequestHandler {
    let isOpen: ((key: string, userId: unknown) => Promise<boolean>) | null = null;
    const gate = (req: Request, res: Response, next: NextFunction): void => {
      const asked = isOpen ? isOpen(feature, (req as { user?: { id?: unknown } }).user?.id) : Promise.resolve(false);
      asked.then((open) => { open ? next() : RouterFeatureGate.refuse(res); }, next);
    };
    Reflect.set(gate, RouterFeatureGate.KEY, feature);
    Reflect.set(gate, RouterFeatureGate.BIND, (ask: typeof isOpen) => { isOpen = ask; });
    return gate;
  }

  /** The same answer as for a route that does not exist. */
  static refuse(res: Response): void {
    res.status(404).json({ error: 'Not found', code: RouterFeatureGate.CODE });
  }

  /** Binds the gates in `handler`, however deep its routers are nested, and returns the features they name. */
  static bind(handler: unknown, isOpen: (key: string, userId: unknown) => Promise<boolean>): string[] {
    if (!handler) return [];
    const bind = Reflect.get(Object(handler), RouterFeatureGate.BIND);
    if (bind) {
      bind(isOpen);
      return [String(Reflect.get(Object(handler), RouterFeatureGate.KEY))];
    }
    const stack = Reflect.get(Object(handler), 'stack') ?? Reflect.get(Object(Reflect.get(Object(handler), '_router')), 'stack');
    return (Array.isArray(stack) ? stack : []).flatMap((layer) => RouterFeatureGate.bind(layer?.route ?? layer?.handle, isOpen));
  }
}
