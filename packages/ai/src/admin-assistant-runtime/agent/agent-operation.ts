import { IMcpBridge, IMcpToolDefinition } from '@fromcode119/mcp';
import { AgentChangePreview } from '@ai/admin-assistant-runtime/agent/agent-change-preview';
import { IAgentToolCall } from '@ai/admin-assistant-runtime/agent/interfaces/agent-tool-call.interface';

/**
 * Something an extension will do, put in words a person can check before it is done.
 *
 * A call points at records by number, and nobody knows a product by its number. The extension's own
 * `<kind>.get` says which record that is, so the card names it — and a call about a record that does not
 * exist is refused now, not when the person saves.
 */
export class AgentOperation {
  private static readonly NAMES = ['title', 'label', 'name'];
  private readonly owner: string;
  private readonly kind: string;

  constructor(private readonly call: IAgentToolCall, private readonly tools: IMcpToolDefinition[], private readonly bridge: IMcpBridge) {
    [this.owner, this.kind] = call.tool.split('.');
  }

  /** The inputs the model gave no everyday word for, down to the rows of a list. */
  get unnamed(): string[] {
    return [...new Set(AgentOperation.keysOf(this.call.input))].filter((key) => key !== this.pointer && !this.call.fieldNames[key]);
  }

  /** The record it is done to, when it is done to one: its name, and what the extension says of it. */
  async record(): Promise<{ name?: string; output: any; tool: string } | undefined> {
    if (!this.pointer) return undefined;
    const tool = `${this.owner}.${this.kind}.get`;
    const output = await this.read(tool, this.call.input[this.pointer]);
    const name = AgentOperation.nameOf(output, this.kind);
    return { name: name && AgentOperation.withNumber(name, this.call.input[this.pointer]), output, tool };
  }

  /** What it is done with, each under its everyday word. */
  async details(named: boolean): Promise<Record<string, unknown>> {
    return this.inWords(named && this.pointer ? AgentOperation.without(this.call.input, this.pointer) : this.call.input);
  }

  /** The input that says which record of the tool's own kind: the one the kind's `get` needs as well. */
  private get pointer(): string | undefined {
    const needed = this.needOf(`${this.owner}.${this.kind}.get`);
    return needed !== undefined && this.call.input[needed] !== undefined ? needed : undefined;
  }

  /** A word of its own, on one line, for every input: one hidden behind another would be approved unseen. */
  private wordsOf(keys: string[]): string[] {
    const asked = keys.map((key) => AgentChangePreview.labelOf(key, this.call.fieldNames[key]).replace(/\s+/g, ' '));
    const taken = new Set<string>();
    return keys.map((key, index) => {
      let word = asked.indexOf(asked[index]) === asked.lastIndexOf(asked[index]) ? asked[index] : `${asked[index]} (${key})`;
      while (taken.has(word)) word = `${word} (${key})`;
      taken.add(word);
      return word;
    });
  }

  private async inWords(value: any): Promise<any> {
    if (Array.isArray(value)) return Promise.all(value.map((entry) => this.inWords(entry)));
    if (!value || typeof value !== 'object') return value;
    const words = this.wordsOf(Object.keys(value));
    const entries = await Promise.all(Object.entries(value).map(async ([key, entry], index) => [words[index], await this.pointedAt(key, entry) ?? await this.inWords(entry)]));
    return Object.fromEntries(entries);
  }

  /** `productId` is a record of the extension's products. */
  private async pointedAt(key: string, value: unknown): Promise<string | undefined> {
    if (!/^[a-z]\w*Id$/.test(key) || value === null || typeof value === 'object') return undefined;
    const kind = `${key.slice(0, -2)}s`;
    const tool = `${this.owner}.${kind}.get`;
    if (this.needOf(tool) === undefined) return undefined;
    const name = AgentOperation.nameOf(await this.read(tool, value), kind);
    return name && AgentOperation.withNumber(name, value);
  }

  /** Two records may share a name, so what the call points at them with is said too. */
  private static withNumber(name: string, pointer: unknown): string {
    return name === String(pointer) ? name : `${name} (${String(pointer)})`;
  }

  private needOf(tool: string): string | undefined {
    const schema = this.tools.find((entry) => entry.tool === tool && entry.readOnly === true)?.inputSchema;
    const required = Array.isArray(schema?.required) ? schema.required : [];
    return required.length === 1 ? String(required[0]) : undefined;
  }

  private async read(tool: string, value: unknown): Promise<any> {
    const need = this.needOf(tool)!;
    const type = (this.tools.find((entry) => entry.tool === tool)?.inputSchema?.properties as Record<string, any>)?.[need]?.type;
    const result = await this.bridge.call({ tool, input: { [need]: type === 'string' ? String(value) : value }, context: { dryRun: true } });
    if (!result.ok) throw new Error(result.error);
    return result.output;
  }

  private static nameOf(output: any, kind: string): string | undefined {
    const name = [...AgentOperation.NAMES, `${kind.replace(/s$/, '')}Number`].map((key) => output?.[key]).find((value) => typeof value === 'string' && value.trim());
    return name?.trim();
  }

  private static keysOf(value: any): string[] {
    if (Array.isArray(value)) return value.flatMap(AgentOperation.keysOf);
    return value && typeof value === 'object' ? Object.entries(value).flatMap(([key, entry]) => [key, ...AgentOperation.keysOf(entry)]) : [];
  }

  private static without(input: Record<string, unknown>, field: string): Record<string, unknown> {
    return Object.fromEntries(Object.entries(input).filter(([key]) => key !== field));
  }
}
