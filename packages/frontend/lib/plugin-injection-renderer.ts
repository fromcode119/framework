import { InjectionTarget } from '@fromcode119/core/client';
import { ReactElement } from 'react';

import { FrontendConfigCache } from '@/lib/frontend-config-cache';
import { InjectionElements } from '@/lib/injection-elements';
import { IInjectionDescriptor } from '@/lib/interfaces/injection-descriptor.interface';

export class PluginInjectionRenderer {
  static async loadHeadElements(): Promise<ReactElement[]> {
    return PluginInjectionRenderer.elementsOf(await PluginInjectionRenderer.loadHeadDescriptors());
  }

  static async loadBodyStartElements(): Promise<ReactElement[]> {
    return PluginInjectionRenderer.elementsOf(await PluginInjectionRenderer.loadBodyStartDescriptors());
  }

  /** The head injections as plain data: what a plan carries to whoever renders the document. */
  static async loadHeadDescriptors(): Promise<IInjectionDescriptor[]> {
    return PluginInjectionRenderer.descriptorsFor(InjectionTarget.HEAD);
  }

  static async loadBodyStartDescriptors(): Promise<IInjectionDescriptor[]> {
    return PluginInjectionRenderer.descriptorsFor(InjectionTarget.BODY_START);
  }

  static elementsOf(descriptors: IInjectionDescriptor[]): ReactElement[] {
    return InjectionElements.elementsOf(descriptors);
  }

  private static async descriptorsFor(target: InjectionTarget): Promise<IInjectionDescriptor[]> {
    const injections = await PluginInjectionRenderer.readRenderableInjections();
    return injections
      .filter((injection) => PluginInjectionRenderer.resolveTarget(injection) === target)
      .map((injection) => ({ tag: String(injection?.tag || ''), props: (injection?.props && typeof injection.props === 'object' && !Array.isArray(injection.props) ? injection.props : {}) as Record<string, unknown>, content: String(injection?.content || '') }));
  }

  private static async readRenderableInjections(): Promise<Array<Record<string, unknown>>> {
    const metadata = await FrontendConfigCache.read();
    const plugins = Array.isArray(metadata?.plugins) ? metadata.plugins : [];

    return plugins.flatMap((plugin) => {
      if (!plugin || typeof plugin !== 'object') {
        return [];
      }

      const ui = (plugin as Record<string, unknown>).ui;
      const injections = Array.isArray((ui as Record<string, unknown> | null)?.headInjections)
        ? ((ui as Record<string, unknown>).headInjections as Array<Record<string, unknown>>)
        : [];

      return injections;
    });
  }

  private static resolveTarget(injection: Record<string, unknown>): InjectionTarget {
    return String(injection?.target || '').trim() === InjectionTarget.BODY_START.value ? InjectionTarget.BODY_START : InjectionTarget.HEAD;
  }
}
