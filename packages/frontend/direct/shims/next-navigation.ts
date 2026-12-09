import { DirectNotFoundSignal, DirectRedirectSignal } from '@/direct/direct-signals';

export const redirect = (target: string): never => { throw new DirectRedirectSignal(target, 307); };

export const permanentRedirect = (target: string): never => { throw new DirectRedirectSignal(target, 308); };

export const notFound = (): never => { throw new DirectNotFoundSignal(); };
