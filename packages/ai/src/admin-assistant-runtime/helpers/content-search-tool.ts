import { IMcpToolDefinition, McpSchema } from '@fromcode119/mcp';
import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { SearchTextHelpers } from '@ai/admin-assistant-runtime/helpers/search-text-helpers';
import { PathObjectHelpers } from '@ai/admin-assistant-runtime/helpers/path-object-helpers';
import { RuntimeMiscHelpers } from '@ai/admin-assistant-runtime/helpers/runtime-misc-helpers';
import { ContentRecordNames } from '@ai/admin-assistant-runtime/helpers/content-record-names';

/** Finds text in the records, in any alphabet, and says where each piece of it stands. */
export class ContentSearchTool {
  static build(options: IAdminAssistantRuntimeOptions): IMcpToolDefinition {
    return {
      tool: 'content.search_text', readOnly: true,
      title: 'Search record text',
      permission: 'content:read',
      inputSchema: McpSchema.object({
        query: McpSchema.string({ description: 'Text to find.' }),
        collectionSlug: McpSchema.string({ description: 'Restrict to one collection. Omit to search all.' }),
        fields: McpSchema.array(McpSchema.string(), { description: 'Restrict to these field names.' }),
        limit: McpSchema.number({ description: 'Documents to scan, 1-200. Defaults to 80.' }),
        maxMatches: McpSchema.number({ description: 'Matches to return, 1-200. Defaults to 40.' }),
      }, ['query']),
      description: 'Search text across content collections, including localized map fields. It returns only the matching pieces; to read a whole record use content.resolve with its id.',
      handler: async (input, context) => {
        if (typeof options.listContent !== 'function') throw new Error('content.search_text is not available in this runtime.');
        const query = String(input?.query || input?.text || '').trim();
        if (!query) throw new Error('Missing search query');
        const queryLower = SearchTextHelpers.normalizeSearchText(query);
        const queryTokens = SearchTextHelpers.tokenizeSearchQuery(query);
        const requestedCollectionSlug = String(input?.collectionSlug || input?.slug || '').trim();
        const maxDocs = Math.min(200, Math.max(1, Number(input?.limit || 80)));
        const maxMatches = Math.min(200, Math.max(1, Number(input?.maxMatches || 40)));
        const requestedFields = Array.isArray(input?.fields) ? input.fields.map((f: any) => String(f || '').trim()).filter(Boolean) : [];
        const scopedCollection = requestedCollectionSlug ? options.findCollectionBySlug(requestedCollectionSlug) : null;
        if (requestedCollectionSlug && !scopedCollection) throw new Error(`Unknown collection: ${requestedCollectionSlug}`);
        const targetCollections = scopedCollection ? [scopedCollection] : options.getCollections();
        const matches: Array<{ collectionSlug: string; recordId: string | number | null; field: string; value: string }> = [];
        for (const collection of targetCollections) {
          if (matches.length >= maxMatches) break;
          const listResult = await options.listContent!(collection, { limit: maxDocs, offset: 0, context: context || {} });
          const docs = Array.isArray(listResult?.docs) ? listResult.docs : [];
          const primaryKey = String(collection.raw?.primaryKey || 'id');
          for (const doc of docs) {
            if (matches.length >= maxMatches) break;
            if (!doc || typeof doc !== 'object') continue;
            if (RuntimeMiscHelpers.isInternalAssistantSessionRecord(collection.slug, doc)) continue;
            const recordId = (doc as any)?.[primaryKey] ?? (doc as any)?.id ?? null;
            // A name these records do not have would find nothing and read as "it is not there".
            const heldFields = requestedFields.filter((f: string) => Object.hasOwn(doc, String(PathObjectHelpers.parsePathSegments(f)[0] ?? '')));
            const fieldEntries: Array<{ fieldPath: string; fieldValue: any }> = heldFields.length
              ? heldFields.map((f: string) => ({ fieldPath: f, fieldValue: PathObjectHelpers.readPathValue(doc, f) }))
              : Object.entries(doc).filter(([rawField]) => { const f = String(rawField || '').trim(); return f && !f.startsWith('_'); }).map(([rawField, rawValue]) => ({ fieldPath: String(rawField || '').trim(), fieldValue: rawValue }));
            for (const fieldEntry of fieldEntries) {
              if (matches.length >= maxMatches) break;
              const found = SearchTextHelpers.collectStringMatches(fieldEntry.fieldValue, queryLower, queryTokens, fieldEntry.fieldPath, 0, 5);
              for (const item of found) {
                if (matches.length >= maxMatches) break;
                matches.push({ collectionSlug: collection.slug, recordId, field: item.path, value: item.value.length > 240 ? `${item.value.slice(0, 240)}...` : item.value });
              }
            }
          }
        }
        if (!matches.length) return { query, matches, totalMatches: 0, note: 'Nothing holds these words. Words change their endings: search for a shorter part of the word, or read the records with content.list.', ...(scopedCollection ? { records: await ContentRecordNames.of(options, scopedCollection, context || {}) } : {}) };
        return { query, matches, totalMatches: matches.length, truncated: matches.length >= maxMatches };
      },
    };
  }
}
