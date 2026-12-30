import { IMcpToolDefinition, McpSchema } from '@fromcode119/mcp';
import { AssistantRuntimeCapabilities } from '@ai/admin-assistant-runtime/assistant-runtime-capabilities';
import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { IAssistantCollectionContext } from '@ai/admin-assistant-runtime/interfaces/assistant-collection-context.interface';

/**
 * Lists the records of a collection: whole, by a few of their fields, or only those with a field left empty.
 *
 * Whole records do not fit in a conversation, so a question about every record ("which pages have no
 * description?") was answered from the first dozen. Here the records are gone through on this side, and an
 * answer that does not hold them all says so.
 */
export class ContentListTool {
  private static readonly PAGE = 100;
  /** Records gone through for one question. */
  private static readonly MOST = 2000;
  private static readonly NAMES = ['title', 'label', 'name'];

  static build(options: IAdminAssistantRuntimeOptions): IMcpToolDefinition {
    return {
      tool: 'content.list', readOnly: true,
      title: 'List records',
      permission: 'content:read',
      inputSchema: McpSchema.object({
        collectionSlug: McpSchema.string({ description: 'Collection slug, e.g. "pages".' }),
        emptyField: McpSchema.string({ description: 'Return only the records that have nothing in this field, out of all of them.' }),
        fields: McpSchema.array(McpSchema.string(), { description: 'Return only these fields of each record. Whole records are long: name the fields when you need many records.' }),
        limit: McpSchema.number({ description: 'Records to return, 1-100. Defaults to 20, or 100 with "fields".' }),
        offset: McpSchema.number({ description: 'Records to skip. Defaults to 0.' }),
      }, ['collectionSlug']),
      description: 'List the records of a collection. For questions about which or how many records there are. "emptyField" gives every record that lacks a value, checked over the whole collection; "fields" gives many records with only what you need. Field names come from collections.resolve.',
      handler: async (input, context) => {
        const collectionSlug = String(input?.collectionSlug || input?.slug || '').trim();
        const collection = options.findCollectionBySlug(collectionSlug);
        if (!collection) throw new Error(`Unknown collection: ${collectionSlug}`);
        if (!AssistantRuntimeCapabilities.canListContent(options)) throw new Error('content.list is not available in this runtime.');

        const fields = (Array.isArray(input?.fields) ? input.fields : []).map((field: any) => String(field || '').trim()).filter(Boolean);
        const emptyField = String(input?.emptyField || '').trim();
        ContentListTool.refuseUnknown(collection, emptyField ? [...fields, emptyField] : fields);
        if (emptyField) return ContentListTool.lacking(options, collection, emptyField, fields, context || {});

        const limit = Math.min(ContentListTool.PAGE, Math.max(1, Number(input?.limit || (fields.length ? ContentListTool.PAGE : 20))));
        const offset = Math.max(0, Number(input?.offset || 0));
        const result = await AssistantRuntimeCapabilities.listContent(options, collection, { limit, offset, context: context || {} });
        const docs = Array.isArray(result?.docs) ? result.docs : [];
        const totalDocs = Number(result?.totalDocs || 0);
        const next = offset + docs.length;
        return {
          collectionSlug: collection.slug, totalDocs, limit, offset,
          ...(next < totalDocs ? { note: `This is not all: records ${offset + 1} to ${next} of ${totalDocs}. For the rest call again with offset ${next}. Do not answer about all of them from these.` } : {}),
          docs: fields.length ? docs.map((doc: any) => ContentListTool.brief(collection, doc, fields)) : docs,
        };
      },
    };
  }

  private static async lacking(options: IAdminAssistantRuntimeOptions, collection: IAssistantCollectionContext, emptyField: string, fields: string[], context: Record<string, any>): Promise<Record<string, unknown>> {
    const found: Record<string, unknown>[] = [];
    let checked = 0;
    let totalDocs = 0;
    do {
      const result = await AssistantRuntimeCapabilities.listContent(options, collection, { limit: ContentListTool.PAGE, offset: checked, context });
      const docs = Array.isArray(result?.docs) ? result.docs : [];
      if (!docs.length) break;
      totalDocs = Number(result?.totalDocs || 0);
      checked += docs.length;
      for (const doc of docs) if (ContentListTool.isEmpty(doc?.[emptyField])) found.push(ContentListTool.brief(collection, doc, fields));
    } while (checked < totalDocs && checked < ContentListTool.MOST);
    return {
      collectionSlug: collection.slug, emptyField, totalDocs, checked, totalFound: found.length,
      ...(checked < totalDocs ? { note: `Only ${checked} of ${totalDocs} records were checked. Say so.` } : {}),
      docs: found,
    };
  }

  /** The record's number, its name and state, and what was asked for. */
  private static brief(collection: IAssistantCollectionContext, doc: any, fields: string[]): Record<string, unknown> {
    const name = ContentListTool.NAMES.find((key) => !ContentListTool.isEmpty(doc?.[key]));
    const keys = [String(collection.raw?.primaryKey || 'id'), ...(name ? [name] : []), 'status', ...fields];
    return Object.fromEntries(keys.filter((key) => doc?.[key] !== undefined).map((key) => [key, doc[key]]));
  }

  /** A field kept per language is empty when no language has a value. */
  private static isEmpty(value: unknown): boolean {
    if (value === null || value === undefined) return true;
    if (typeof value === 'string') return !value.trim();
    if (value instanceof Date) return false;
    return typeof value === 'object' && Object.values(value).every((entry) => ContentListTool.isEmpty(entry));
  }

  /** A made-up field would be empty in every record, and that would read as the answer. */
  private static refuseUnknown(collection: IAssistantCollectionContext, wanted: string[]): void {
    const own = (Array.isArray(collection.raw?.fields) ? collection.raw.fields : []).map((field: any) => String(field?.name || '')).filter(Boolean);
    const known = new Set([...own, String(collection.raw?.primaryKey || 'id'), 'createdAt', 'updatedAt']);
    const unknown = wanted.filter((field) => !known.has(field));
    if (unknown.length) throw new Error(`These records have no field ${unknown.map((field) => `"${field}"`).join(', ')}. Their fields are: ${own.join(', ')}.`);
  }
}
