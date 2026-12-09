import { DirectCookieJar } from '@/direct/direct-cookie-jar';
import { DirectRequestContext } from '@/direct/direct-request-context';

/** `next/headers`: the cookies and headers of the request in flight. */
export class DirectHeadersFunctions {
  static async cookies(): Promise<DirectCookieJar> {
    return new DirectCookieJar(DirectRequestContext.current().headers.get('cookie') || '');
  }

  static async headers(): Promise<Headers> {
    return DirectRequestContext.current().headers;
  }
}
