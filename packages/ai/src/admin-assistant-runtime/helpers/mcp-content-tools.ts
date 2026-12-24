import { RecordConsolePath } from '@ai/admin-assistant-runtime/helpers/record-console-path';
import { McpSchema } from '@fromcode119/mcp';
import { IMcpToolDefinition } from '@fromcode119/mcp';
import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { SearchTextHelpers } from '@ai/admin-assistant-runtime/helpers/search-text-helpers';
import { PathObjectHelpers } from '@ai/admin-assistant-runtime/helpers/path-object-helpers';
import { RuntimeMiscHelpers } from '@ai/admin-assistant-runtime/helpers/runtime-misc-helpers';
import { AssistantRuntimeCapabilities } from '@ai/admin-assistant-runtime/assistant-runtime-capabilities';
import { ContentRecordNames } from '@ai/admin-assistant-runtime/helpers/content-record-names';
import { ContentSearchTool } from '@ai/admin-assistant-runtime/helpers/content-search-tool';

/** MCP tool definitions for content and collection operations. */
export class McpContentTools {
  static build(options: IAdminAssistantRuntimeOptions, _dryRun: boolean): IMcpToolDefinition[] {
    return [
      {
        tool: 'collections.list', readOnly: true,
        title: 'List collections',
        permission: 'content:read',
        inputSchema: McpSchema.object({}),
        description: 'List available content collections.',
        handler: async () => ({
          collections: options.getCollections().map((c) => ({ slug: c.slug, shortSlug: c.shortSlug, label: c.label, pluginSlug: c.pluginSlug })),
        }),
      },
      {
        tool: 'collections.resolve', readOnly: true,
        title: 'Resolve a collection',
        permission: 'content:read',
        inputSchema: McpSchema.object({
          collectionSlug: McpSchema.string({ description: 'Collection slug, e.g. "pages".' }),
        }, ['collectionSlug']),
        description: 'Resolve a collection by slug, short slug, or unprefixed slug, with the fields its records have.',
        handler: async (input) => {
          const collectionSlug = String(input?.collectionSlug || input?.slug || '').trim();
          const collection = options.findCollectionBySlug(collectionSlug);
          if (!collection) throw new Error(`Unknown collection: ${collectionSlug}`);
          const fields = Array.isArray(collection.raw?.fields) ? collection.raw.fields : [];
            return {
              slug: collection.slug, shortSlug: collection.shortSlug, label: collection.label, pluginSlug: collection.pluginSlug,
              fields: fields.map((field: any) => ({ name: field.name, label: field.label, type: field.type, required: field.required, localized: field.localized, options: field.options })),
            };
        },
      },
      {
        tool: 'content.list', readOnly: true,
        title: 'List records',
        permission: 'content:read',
        inputSchema: McpSchema.object({
          collectionSlug: McpSchema.string({ description: 'Collection slug, e.g. "pages".' }),
          limit: McpSchema.number({ description: 'Records to return, 1-100. Defaults to 20.' }),
          offset: McpSchema.number({ description: 'Records to skip. Defaults to 0.' }),
        }, ['collectionSlug']),
        description: 'List the records of a collection. For questions about which or how many records there are.',
        handler: async (input, context) => {
          const collectionSlug = String(input?.collectionSlug || input?.slug || '').trim();
          const collection = options.findCollectionBySlug(collectionSlug);
          if (!collection) throw new Error(`Unknown collection: ${collectionSlug}`);
          if (!AssistantRuntimeCapabilities.canListContent(options)) throw new Error('content.list is not available in this runtime.');
          const limit = Math.min(100, Math.max(1, Number(input?.limit || 20)));
          const offset = Math.max(0, Number(input?.offset || 0));
          const result = await AssistantRuntimeCapabilities.listContent(options, collection, { limit, offset, context: context || {} });
          return { collectionSlug: collection.slug, docs: Array.isArray(result?.docs) ? result.docs : [], totalDocs: Number(result?.totalDocs || 0), limit, offset };
        },
      },
      ContentSearchTool.build(options),
      {
        tool: 'content.create', readOnly: false,
        title: 'Create a record',
        permission: 'content:write',
        inputSchema: McpSchema.object({
          collectionSlug: McpSchema.string({ description: 'Collection slug to create in.' }),
          data: McpSchema.object({}),
        }, ['collectionSlug', 'data']),
        description: 'Create a content item in a collection.',
        handler: async (input, context) => {
          const collectionSlug = String(input?.collectionSlug || input?.slug || '').trim();
          const payload = input?.data && typeof input.data === 'object' ? input.data : {};
          const collection = options.findCollectionBySlug(collectionSlug);
          if (!collection) throw new Error(`Unknown collection: ${collectionSlug}`);
          const effectiveDryRun = context?.dryRun === true || _dryRun;
          if (effectiveDryRun) {
            return { dryRun: true, action: { type: 'create_content', collectionSlug: collection.slug, data: payload }, preview: payload,
              visualPreview: { path: RuntimeMiscHelpers.resolveRecordPreviewPath(payload, collection.slug), title: RuntimeMiscHelpers.resolveRecordPreviewTitle(payload) } };
          }
          const created = await options.createContent(collection, payload, context || {});
          return { dryRun: false, action: { type: 'create_content', collectionSlug: collection.slug, data: payload }, id: created?.id, item: created,
            target: { collectionSlug: collection.slug, id: created.id, path: RecordConsolePath.of(collection, created.id) },
            visualPreview: { path: RuntimeMiscHelpers.resolveRecordPreviewPath(created, collection.slug), title: RuntimeMiscHelpers.resolveRecordPreviewTitle(created) } };
        },
      },
      {
        tool: 'content.resolve', readOnly: true,
        title: 'Resolve one record',
        permission: 'content:read',
        // Selector: supply ONE of id / entrySlug / permalink / where.
        inputSchema: McpSchema.object({
          collectionSlug: McpSchema.string({ description: 'Collection slug.' }),
          id: McpSchema.string({ description: 'Record id. Use this when known — it is unambiguous.' }),
          entrySlug: McpSchema.string({ description: 'Record slug, when the id is unknown.' }),
          permalink: McpSchema.string({ description: 'Record permalink/path, when the id is unknown.' }),
          where: McpSchema.object({}),
        }, ['collectionSlug']),
        description: 'Resolve a single content item by id, slug, permalink, or where filters.',
        handler: async (input, context) => {
          const collectionSlug = String(input?.collectionSlug || input?.slug || '').trim();
          const collection = options.findCollectionBySlug(collectionSlug);
          if (!collection) throw new Error(`Unknown collection: ${collectionSlug}`);
          if (typeof options.resolveContent !== 'function') throw new Error('content.resolve is not available in this runtime.');
          const selector = {
            id: input?.id ?? input?.recordId,
            slug: input?.entrySlug ? String(input.entrySlug) : input?.lookupSlug ? String(input.lookupSlug) : input?.slugValue ? String(input.slugValue) : input?.slug ? String(input.slug) : undefined,
            permalink: input?.permalink ? String(input.permalink) : input?.path ? String(input.path) : undefined,
            where: input?.where && typeof input.where === 'object' ? input.where : undefined,
          };
          const item = await options.resolveContent(collection, selector, context || {});
          if (item) return { collectionSlug: collection.slug, found: true, item };
          const records = await ContentRecordNames.of(options, collection, context || {});
          const said = SearchTextHelpers.normalizeSearchText(String(selector.slug || selector.permalink || ''));
          const named = said ? records.filter((entry) => SearchTextHelpers.normalizeSearchText(entry.name || '') === said) : [];
          if (named.length === 1) {
            return { collectionSlug: collection.slug, found: true, item: await options.resolveContent(collection, { id: named[0].id }, context || {}), note: 'Found by its name.' };
          }
          return { collectionSlug: collection.slug, found: false, item: null, note: 'No record has that id or address. Find the one meant by its name among these records.', records };
        },
      },
      {
        tool: 'content.update', readOnly: false,
        title: 'Update a record',
        permission: 'content:write',
        // Selector: supply ONE of id / entrySlug / permalink / where, plus the fields to set.
        inputSchema: McpSchema.object({
          collectionSlug: McpSchema.string({ description: 'Collection slug.' }),
          id: McpSchema.string({ description: 'Record id. Use this when known — it is unambiguous.' }),
          entrySlug: McpSchema.string({ description: 'Record slug, when the id is unknown.' }),
          permalink: McpSchema.string({ description: 'Record permalink/path, when the id is unknown.' }),
          where: McpSchema.object({}),
          data: McpSchema.object({}),
          compact: McpSchema.boolean({ description: 'Answer with only what was saved: the target and the names of the fields that changed. Leaves out the before/after values, the preview and the whole updated record — a large saving when the record is big (a product with variants and its public page).' }),
        }, ['collectionSlug', 'data']),
        description: 'Update one content item by id/slug/permalink and return before/after preview. A key of data may be a path into a field, e.g. "content.0.data.title", to change only that value. Pass compact: true for a short answer (target + changed field names) when the full record is not needed.',
        handler: async (input, context) => {
          const collectionSlug = String(input?.collectionSlug || input?.slug || '').trim();
          const requested = input?.data && typeof input.data === 'object' ? input.data : {};
          const collection = options.findCollectionBySlug(collectionSlug);
          if (!collection) throw new Error(`Unknown collection: ${collectionSlug}`);
          if (typeof options.resolveContent !== 'function' || typeof options.updateContent !== 'function') throw new Error('content.update is not available in this runtime.');
          const selector = {
            id: input?.id ?? input?.recordId,
            slug: input?.entrySlug ? String(input.entrySlug) : input?.lookupSlug ? String(input.lookupSlug) : input?.slugValue ? String(input.slugValue) : undefined,
            permalink: input?.permalink ? String(input.permalink) : input?.path ? String(input.path) : undefined,
            where: input?.where && typeof input.where === 'object' ? input.where : undefined,
          };
          const effectiveDryRun = context?.dryRun === true || _dryRun;
          if (Object.keys(requested).length === 0) {
            return { dryRun: effectiveDryRun, skipped: true, reason: 'No values to set', action: { type: 'mcp_call', tool: 'content.update', input: { collectionSlug: collection.slug, ...selector, data: requested } } };
          }
          const existing = await options.resolveContent(collection, selector, context || {});
          if (!existing || typeof existing !== 'object') {
            throw new Error(`Record not found in "${collection.slug}" for the provided selector. The records are: ${JSON.stringify(await ContentRecordNames.of(options, collection, context || {}))}`);
          }
          const primaryKey = String(collection.raw?.primaryKey || 'id');
          const targetId = (existing as any)?.[primaryKey] ?? selector.id;
          if (targetId === undefined || targetId === null || String(targetId).trim() === '') throw new Error(`Resolved record in "${collection.slug}" does not expose primary key "${primaryKey}".`);
          PathObjectHelpers.refuseUnknownFields(collection, existing, requested);
          // `requested` may name a value inside a field by its path; the record is saved by whole fields.
          const payload = PathObjectHelpers.expandPaths(existing, requested);
          const changedFields = PathObjectHelpers.diffPaths(existing, requested);
          const before = RuntimeMiscHelpers.pickRecordFields(existing, Object.keys(payload));
          const beforePreviewPath = RuntimeMiscHelpers.resolveRecordPreviewPath(existing, collection.slug);
          const afterDraftRecord = { ...existing, ...payload };
          const afterDraftPreviewPath = RuntimeMiscHelpers.resolveRecordPreviewPath(afterDraftRecord, collection.slug);
          if (changedFields.length === 0) {
            return { dryRun: effectiveDryRun, skipped: true, reason: 'No values to set', action: { type: 'mcp_call', tool: 'content.update', input: { collectionSlug: collection.slug, id: targetId, data: requested } },
              target: { collectionSlug: collection.slug, primaryKey, id: targetId, path: RecordConsolePath.of(collection, targetId) }, changedFields: [], before: {}, after: {},
              visualPreview: { beforePath: beforePreviewPath, afterPath: beforePreviewPath, beforeTitle: RuntimeMiscHelpers.resolveRecordPreviewTitle(existing), afterTitle: RuntimeMiscHelpers.resolveRecordPreviewTitle(existing) } };
          }
          if (effectiveDryRun) {
            const after = RuntimeMiscHelpers.pickRecordFields(afterDraftRecord, Object.keys(payload));
            return { dryRun: true, action: { type: 'mcp_call', tool: 'content.update', input: { collectionSlug: collection.slug, id: targetId, data: requested } },
              target: { collectionSlug: collection.slug, primaryKey, id: targetId, path: RecordConsolePath.of(collection, targetId) }, changedFields, before, after,
              visualPreview: { beforePath: beforePreviewPath, afterPath: afterDraftPreviewPath, beforeTitle: RuntimeMiscHelpers.resolveRecordPreviewTitle(existing), afterTitle: RuntimeMiscHelpers.resolveRecordPreviewTitle(afterDraftRecord) } };
          }
          const updated = await options.updateContent!(collection, targetId, payload, context || {});
          if (input?.compact === true) {
            return { dryRun: false, ok: true, target: { collectionSlug: collection.slug, primaryKey, id: targetId, path: RecordConsolePath.of(collection, targetId) }, changedFields: changedFields.map((entry) => entry.field) };
          }
          const after = RuntimeMiscHelpers.pickRecordFields(updated, Object.keys(payload));
          return { dryRun: false, action: { type: 'mcp_call', tool: 'content.update', input: { collectionSlug: collection.slug, id: targetId, data: requested } },
            target: { collectionSlug: collection.slug, primaryKey, id: targetId, path: RecordConsolePath.of(collection, targetId) }, changedFields, before, after, item: updated,
            visualPreview: { beforePath: beforePreviewPath, afterPath: RuntimeMiscHelpers.resolveRecordPreviewPath(updated, collection.slug), beforeTitle: RuntimeMiscHelpers.resolveRecordPreviewTitle(existing), afterTitle: RuntimeMiscHelpers.resolveRecordPreviewTitle(updated) } };
        },
      },
    ];
  }
}
