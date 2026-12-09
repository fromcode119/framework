/** One plugin head/body injection as plain data: the tag, its attributes as the plugin declared them, and its inner HTML. */
export interface IInjectionDescriptor {
  tag: string;
  props: Record<string, unknown>;
  content: string;
}
