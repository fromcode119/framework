import { DirectNotFoundSignal } from '@/direct/direct-not-found-signal';
import { DirectRedirectSignal } from '@/direct/direct-redirect-signal';

/** `next/navigation`: each one ends the work in progress with a signal the router answers. */
export class DirectNavigationFunctions {
  static redirect(target: string): never {
    throw new DirectRedirectSignal(target, 307);
  }

  static permanentRedirect(target: string): never {
    throw new DirectRedirectSignal(target, 308);
  }

  static notFound(): never {
    throw new DirectNotFoundSignal();
  }
}
