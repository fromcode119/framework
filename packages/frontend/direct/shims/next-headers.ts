import { DirectCookieJar } from '@/direct/direct-cookie-jar';
import { DirectRequestContext } from '@/direct/direct-request-context';

export const cookies = async (): Promise<DirectCookieJar> => new DirectCookieJar(DirectRequestContext.current().headers.get('cookie') || '');

export const headers = async (): Promise<Headers> => DirectRequestContext.current().headers;
