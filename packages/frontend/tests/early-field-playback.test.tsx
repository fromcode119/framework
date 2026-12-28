// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, hydrateRoot, Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { Component, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServerMarkupHandoff } from '@/app/components/view/server-markup-handoff.client';
import { EarlyInteractionBuffer } from '@/lib/document/early-interaction-buffer';

/** A form that holds its own values, as every storefront form does. */
class EnquiryForm extends Component<{ onSend: (values: Record<string, unknown>) => void }, { name: string; agreed: boolean }> {
  state = { name: '', agreed: false };

  render(): ReactNode {
    return (
      <form onSubmit={(event) => { event.preventDefault(); this.props.onSend({ ...this.state }); }}>
        <input id="name" value={this.state.name} onChange={(event) => this.setState({ name: event.currentTarget.value })} />
        <input id="agreed" type="checkbox" checked={this.state.agreed} onChange={(event) => this.setState({ agreed: event.currentTarget.checked })} />
        <button type="submit">Send</button>
      </form>
    );
  }
}

describe('what is typed before the runtime boots', () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('reaches the form that owns the field, before the submission that was held', async () => {
    vi.useFakeTimers();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const sent = vi.fn();
    const app = <EnquiryForm onSend={sent} />;
    document.body.innerHTML = `<div id="fc-root">${renderToString(app)}</div>`;
    new Function(EarlyInteractionBuffer.inlineScript())();

    const name = document.querySelector('#name') as HTMLInputElement;
    name.value = 'Tom Reid';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    (document.querySelector('#agreed') as HTMLInputElement).click();
    (document.querySelector('button') as HTMLButtonElement).click();
    expect(document.documentElement.outerHTML).not.toContain('Tom Reid');

    await act(async () => { root = hydrateRoot(document.getElementById('fc-root') as HTMLElement, app); });
    await act(async () => { EarlyInteractionBuffer.release(); vi.runAllTimers(); });

    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent).toHaveBeenCalledWith({ name: 'Tom Reid', agreed: true });
    expect(name.value).toBe('Tom Reid');
  });

  it('goes into the field the page is drawn anew with, and into that one once', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div><input name="email"></div>';
    new Function(EarlyInteractionBuffer.inlineScript())();
    const first = document.querySelector('input') as HTMLInputElement;
    first.value = 'tom@example.test';
    first.dispatchEvent(new Event('input', { bubbles: true }));
    EarlyInteractionBuffer.release();
    vi.advanceTimersByTime(60);

    document.body.innerHTML = '<div><input name="email"></div>';
    const second = document.querySelector('input') as HTMLInputElement;
    vi.advanceTimersByTime(60);
    expect(second.value).toBe('tom@example.test');

    second.value = '';
    vi.runAllTimers();
    expect(second.value).toBe('');
  });

  it('goes into both copies while the server markup is handed over to the live page', () => {
    vi.useFakeTimers();
    const form = '<main><p></p><input></main>';
    document.body.innerHTML = `<div id="fc-root">${form}</div>`;
    new Function(EarlyInteractionBuffer.inlineScript())();
    const first = document.querySelector('input') as HTMLInputElement;
    first.value = 'tom@example.test';
    first.dispatchEvent(new Event('input', { bubbles: true }));

    act(() => {
      root = createRoot(document.getElementById('fc-root') as HTMLElement);
      root.render(<ServerMarkupHandoff html={form}><main><p /><input /></main></ServerMarkupHandoff>);
    });
    EarlyInteractionBuffer.release();
    vi.advanceTimersByTime(60);
    expect(Array.from(document.querySelectorAll('input'), (input) => input.value)).toEqual(['tom@example.test', 'tom@example.test']);
  });
});
