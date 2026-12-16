/**
 * The network an IP address belongs to: the organisation that announces it on the internet.
 *
 * It tells a home or mobile provider from a data centre. It does not say who is using the address.
 */
export interface IGeoNetwork {
  /** The autonomous system number (`8866`). */
  number: number;
  /** The organisation's registered name, as published (`Vivacom Bulgaria EAD`). */
  name: string;
}
