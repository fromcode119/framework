import { ClientRuntimeConstants, CookieConstants } from '@fromcode119/core/client';

/**
 * Says on `<html>`, before first paint, whether this browser holds a signed-in session.
 *
 * The server's HTML is the same for everyone, and the runtime that learns who is reading boots only on the
 * visitor's first intent or seconds later (`RuntimeBootTrigger`). A header that holds its account controls
 * back until then — so a signed-in person never reads "Sign in" first — left a visitor without them for all
 * of that time. With this attribute its CSS can show the visitor's controls at once and keep waiting only
 * where a session exists.
 *
 * {@link bootstrap} is serialised with `Function.prototype.toString()`: it must stay self-contained — only
 * its parameters and browser globals.
 */
export class SessionBootScript {
  static bootstrap(marker: string, attribute: string): void {
    const present = document.cookie.split('; ').some((entry) => entry.indexOf(`${marker}=`) === 0 && entry.length > marker.length + 1);
    document.documentElement.setAttribute(attribute, present ? 'present' : 'none');
  }

  /** The IIFE for the inline `<script>`. */
  static inlineScript(): string {
    const args = [CookieConstants.CLIENT_SESSION_MARKER, ClientRuntimeConstants.FRONTEND.ATTRIBUTES.SESSION]
      .map((value) => JSON.stringify(value)).join(',');
    return `(function ${SessionBootScript.bootstrap.toString()})(${args});`;
  }
}
