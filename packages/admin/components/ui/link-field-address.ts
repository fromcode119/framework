/** What someone types into a link field, as the address it stands for. */
export class LinkFieldAddress {
  private static readonly READY = /^(https?:\/\/\S+|\/(?![/\\])\S*|#\S+|mailto:\S+|tel:\S+)$/i;
  private static readonly EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;
  private static readonly PHONE = /^\+?[\d\s().-]{6,}$/;
  private static readonly HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}([/?#]\S*)?$/i;

  /** The address to store, or '' when the text is only words to search for. */
  static of(typed: string): string {
    const text = typed.trim();
    if (!text) return '';
    if (LinkFieldAddress.READY.test(text)) return text;
    if (LinkFieldAddress.EMAIL.test(text)) return `mailto:${text}`;
    if (LinkFieldAddress.PHONE.test(text)) return `tel:${text.replace(/[^\d+]/g, '')}`;
    return LinkFieldAddress.HOST.test(text) ? `https://${text}` : '';
  }

  /** A stored address as it is read: an email and a phone number without their prefix. */
  static shown(address: string): string {
    return address.replace(/^(mailto|tel):/i, '');
  }
}
