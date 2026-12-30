import { SettingScreens } from '@fromcode119/core';
import { RecordConsolePath } from '@ai/admin-assistant-runtime/helpers/record-console-path';
import { IAssistantCollectionContext } from '@ai/admin-assistant-runtime/interfaces/assistant-collection-context.interface';
import { IAssistantScreen } from '@ai/admin-assistant-runtime/interfaces/assistant-screen.interface';

/** Which screen shows what a tool read or prepared. Nothing for a tool that has no screen of its own. */
export class ConsoleScreen {
  private static readonly FIXED = new Map([
    ['plugins.list', '/plugins/installed'], ['themes.list', '/themes/installed'],
  ]);

  static of(tool: string, input: Record<string, any>, output: any, findCollection: (slug: string, owner?: string) => IAssistantCollectionContext | null | undefined): IAssistantScreen | undefined {
    const fixed = ConsoleScreen.FIXED.get(tool);
    if (fixed) return { path: fixed };
    if (tool === 'settings.get' || tool === 'settings.set') {
      const shown = SettingScreens.of(String(input.key || '').trim());
      return shown && { path: shown.path };
    }
    const owner = String(input.slug || '');
    if (tool.startsWith('plugins.settings.') && owner) return { path: `/plugins/${owner}/settings` };
    if (tool.startsWith('themes.config.') && owner) return { path: `/themes/${owner}` };
    if (!tool.startsWith('content.')) return ConsoleScreen.ofExtension(tool, output, findCollection);

    const found = ConsoleScreen.recordOf(tool, output);
    const collection = found && findCollection(found.collectionSlug);
    if (!collection) return undefined;
    const { id } = found;
    const listed = RecordConsolePath.list(collection);
    return id === undefined ? { path: listed, collectionSlug: collection.slug } : { path: RecordConsolePath.of(collection, id), collectionSlug: collection.slug, id };
  }

  /** `<extension>.<kind>.<what>` speaks of the extension's records of that kind, when it keeps any; one of them when the answer is one. */
  private static ofExtension(tool: string, output: any, findCollection: (slug: string, owner?: string) => IAssistantCollectionContext | null | undefined): IAssistantScreen | undefined {
    const [owner, kind, what] = tool.split('.');
    const collection = what ? findCollection(kind, owner) : undefined;
    if (!collection || collection.pluginSlug !== owner) return undefined;
    const path = RecordConsolePath.list(collection);
    const id = what === 'get' ? output?.id : undefined;
    return id === undefined || id === null ? { path, collectionSlug: collection.slug } : { path: RecordConsolePath.of(collection, id), collectionSlug: collection.slug, id };
  }

  private static recordOf(tool: string, output: any): { collectionSlug: string; id?: string | number } | undefined {
    if (output?.target?.collectionSlug) return { collectionSlug: output.target.collectionSlug, id: output.target.id };
    if (tool === 'content.search_text') {
      const matches: any[] = output?.matches ?? [];
      const [first] = matches;
      if (!first || matches.some((match) => match.collectionSlug !== first.collectionSlug)) return undefined;
      const one = matches.every((match) => match.recordId === first.recordId);
      return { collectionSlug: first.collectionSlug, id: one ? first.recordId ?? undefined : undefined };
    }
    if (!output?.collectionSlug) return undefined;
    return { collectionSlug: output.collectionSlug, id: output.item?.id };
  }
}
