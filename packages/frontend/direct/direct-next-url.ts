/** `request.nextUrl`: a URL that can copy itself, which is all the storefront's own code asks of it. */
export class DirectNextUrl extends URL {
  clone(): DirectNextUrl {
    return new DirectNextUrl(this.href);
  }
}
