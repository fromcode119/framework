import React, { ReactElement } from 'react';
import { IInjectionDescriptor } from '@/lib/interfaces/injection-descriptor.interface';

/** The one place a plugin's injection descriptor becomes a React element. It reads nothing from the api. */
export class InjectionElements {
  static elementsOf(descriptors: IInjectionDescriptor[]): ReactElement[] {
    return descriptors.map((descriptor, index) => InjectionElements.renderInjection(descriptor, index)).filter((element): element is ReactElement => element !== null);
  }

  private static renderInjection(
    injection: IInjectionDescriptor | Record<string, unknown>,
    index: number,
  ): ReactElement | null {
    const tag = String(injection?.tag || '').trim().toLowerCase();
    if (!tag) {
      return null;
    }

    const rawProps = injection?.props;
    const props = InjectionElements.normalizeProps(
      rawProps && typeof rawProps === 'object' && !Array.isArray(rawProps)
        ? rawProps as Record<string, unknown>
        : {},
    );
    props.key = `${tag}-${index}`;

    const content = String(injection?.content || '');
    if (content) {
      props.dangerouslySetInnerHTML = { __html: content };
    }

    return React.createElement(tag, props);
  }

  private static normalizeProps(rawProps: Record<string, unknown>): Record<string, unknown> {
    const normalized: Record<string, unknown> = {};

    for (const [rawKey, rawValue] of Object.entries(rawProps)) {
      const key = InjectionElements.normalizePropName(rawKey);
      if (!key) {
        continue;
      }

      if (InjectionElements.isBooleanProp(key)) {
        normalized[key] = rawValue === '' || rawValue === true || rawValue === 'true';
        continue;
      }

      normalized[key] = rawValue;
    }

    return normalized;
  }

  private static normalizePropName(rawKey: string): string {
    const key = String(rawKey || '').trim();
    const lowerKey = key.toLowerCase();
    if (!lowerKey) {
      return '';
    }

    if (lowerKey.startsWith('data-') || lowerKey.startsWith('aria-')) {
      return lowerKey;
    }

    if (lowerKey === 'class') return 'className';
    if (lowerKey === 'charset') return 'charSet';
    if (lowerKey === 'crossorigin') return 'crossOrigin';
    if (lowerKey === 'fetchpriority') return 'fetchPriority';
    if (lowerKey === 'http-equiv') return 'httpEquiv';
    if (lowerKey === 'referrerpolicy') return 'referrerPolicy';
    return lowerKey.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
  }

  private static isBooleanProp(key: string): boolean {
    return key === 'async' || key === 'defer';
  }
}
