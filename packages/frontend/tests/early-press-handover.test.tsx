// @vitest-environment jsdom
import { act, Component, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactDomRoots } from '@fromcode119/react-class-components';
import { PreBootRegistrationSeed } from '@fromcode119/react/context/pre-boot-registration-seed';
import { ServerMarkupHandoff } from '@/app/components/view/server-markup-handoff.client';
import { ThemeSsrShell } from '@/app/components/view/theme-ssr-shell.client';
import { EarlyInteractionBuffer } from '@/lib/document/early-interaction-buffer';
import { FrontendRuntimeConfig } from '@/runtime/frontend-runtime-config';
import { StorefrontHydrator } from '@/runtime/storefront-hydrator';

/** A page whose one button counts its presses, as the live tree draws it. */
class LivePage extends Component<{ late?: boolean }, { ready: boolean }> {
  static presses = 0;

  state = { ready: !this.props.late };

  componentDidMount(): void {
    if (this.props.late) setTimeout(() => this.setState({ ready: true }), 3000);
  }

  render(): ReactNode {
    return <main><p>Your next appointment</p>{this.state.ready ? <button type="button" onClick={() => { LivePage.presses += 1; }}>Open</button> : null}</main>;
  }
}

const SERVED = '<main><p>Your next appointment</p><button type="button">Open</button></main>';

/** The button a visitor can reach: the hidden live copy is not it. */
const visibleButton = (): HTMLButtonElement =>
  Array.from(document.querySelectorAll('button')).find((button) => !button.closest('[aria-hidden]')) as HTMLButtonElement;

const mount = (args: { recipe?: string; html?: string; tree?: (html: string) => ReactNode; hydrateTree?: ReactNode }): void => {
  document.body.innerHTML = `<div id="fc-root">${args.html ?? SERVED}</div>`;
  new Function(EarlyInteractionBuffer.inlineScript())();
  pressBeforeMount?.();
  const registrations = PreBootRegistrationSeed.fold([{ type: 'theme', args: ['demo', { layouts: { DefaultLayout: () => null } }] }]).seed;
  const config = FrontendRuntimeConfig.fromJson({
    apiUrl: 'http://api.test', locale: 'en', ssrRendersContentSlot: false, pageKind: 'content',
    content: { title: 'Account', slug: 'account', content: 'x', ...(args.recipe ? { recipe: args.recipe } : {}) },
    frontend: { activeTheme: { slug: 'demo', defaultLayout: 'DefaultLayout' }, plugins: [] },
  });
  new StorefrontHydrator({
    host: document.getElementById('fc-root'), config, registrations, search: '',
    hydrateTree: args.hydrateTree ?? <LivePage />,
    fallbackTree: args.tree ?? ((html) => <ServerMarkupHandoff html={html}><LivePage /></ServerMarkupHandoff>),
  }).mount();
};

let pressBeforeMount: (() => void) | null = null;

describe('a press made while the page is being taken over', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    LivePage.presses = 0;
    pressBeforeMount = null;
  });

  afterEach(() => {
    EarlyInteractionBuffer.release();
    vi.runAllTimers();
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** In steps, because React draws nothing until each `act` ends. */
  const run = async (ms: number): Promise<void> => {
    for (let passed = 0; passed < ms; passed += 100) await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  };

  it('takes effect once on the fallback path when it was made before the runtime mounted', async () => {
    pressBeforeMount = () => visibleButton().click();
    await act(async () => { mount({ recipe: 'account.shell' }); });
    await run(20000);
    expect(document.querySelectorAll('button')).toHaveLength(1);
    expect(LivePage.presses).toBe(1);
  });

  it('is not spent on the served markup when React draws the live page later than the runtime mounts', async () => {
    pressBeforeMount = () => visibleButton().click();
    const createRoot = ReactDomRoots.createRoot;
    vi.spyOn(ReactDomRoots, 'createRoot').mockImplementation((host, options) => {
      const root = createRoot(host, options);
      return { unmount: () => root.unmount(), render: (tree: ReactNode) => { setTimeout(() => root.render(tree), 200); } };
    });
    await act(async () => { mount({ recipe: 'account.shell' }); });
    await run(20000);
    expect(LivePage.presses).toBe(1);
  });

  it('takes effect once when it lands on the served copy during the handover', async () => {
    await act(async () => { mount({ recipe: 'account.shell' }); });
    expect(document.querySelectorAll('button')).toHaveLength(2);
    visibleButton().click();
    expect(visibleButton().hasAttribute(EarlyInteractionBuffer.PENDING_ATTRIBUTE)).toBe(true);
    await run(20000);
    expect(LivePage.presses).toBe(1);
  });

  it('waits for a control the live page draws only after the handover', async () => {
    pressBeforeMount = () => visibleButton().click();
    await act(async () => { mount({ recipe: 'account.shell', tree: (html) => <ServerMarkupHandoff html={html}><LivePage late /></ServerMarkupHandoff> }); });
    await run(20000);
    expect(LivePage.presses).toBe(1);
  });

  it('leaves what the live page draws outside its root alone during the handover', async () => {
    await act(async () => { mount({ recipe: 'account.shell' }); });
    const banner = document.body.appendChild(document.createElement('button'));
    const accept = vi.fn();
    banner.addEventListener('click', accept);
    banner.click();
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it('takes effect once when a page that failed to hydrate is handed over', async () => {
    await act(async () => { mount({ hydrateTree: <main><p>Something else</p></main> }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(document.querySelectorAll('button')).toHaveLength(2);
    visibleButton().click();
    await run(20000);
    expect(LivePage.presses).toBe(1);
  });

  it('plays back at once on a page hydrated in place', async () => {
    pressBeforeMount = () => visibleButton().click();
    await act(async () => { mount({}); });
    await run(1);
    expect(LivePage.presses).toBe(1);
  });

  it('keeps typed words on screen during the handover, and gives the live page all of them', async () => {
    const form = '<main><p>Your details</p><input></main>';
    const input = (): HTMLInputElement => Array.from(document.querySelectorAll('input')).find((field) => !field.closest('[aria-hidden]')) as HTMLInputElement;
    const type = (value: string): void => { input().value = value; input().dispatchEvent(new Event('input', { bubbles: true })); };
    pressBeforeMount = () => type('Tom');
    await act(async () => {
      mount({ recipe: 'account.shell', html: form, tree: (html) => <ServerMarkupHandoff html={html}><main><p>Your details</p><input /></main></ServerMarkupHandoff> });
    });
    expect(document.querySelectorAll('input')).toHaveLength(2);
    expect(input().value).toBe('Tom');
    type('Tom Reid');
    await run(1000);
    expect(document.querySelectorAll('input')).toHaveLength(1);
    expect(input().value).toBe('Tom Reid');
  });

  it('stops holding when the live page never comes', async () => {
    await act(async () => { mount({ recipe: 'account.shell', tree: (html) => <ThemeSsrShell html={html} /> }); });
    await run(20000);
    visibleButton().click();
    expect(visibleButton().hasAttribute(EarlyInteractionBuffer.PENDING_ATTRIBUTE)).toBe(false);
  });
});
