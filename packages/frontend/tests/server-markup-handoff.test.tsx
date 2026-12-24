// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, Component, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { ServerMarkupHandoff } from '@/app/components/view/server-markup-handoff.client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Counts how often the live tree is mounted: each mount is a full round of requests on a real page. */
class LiveTree extends Component {
  static mounts = 0;

  componentDidMount(): void {
    LiveTree.mounts += 1;
  }

  render() {
    return createElement('p', null, 'Order 1001, paid');
  }
}

describe('ServerMarkupHandoff', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('reveals the live tree without mounting it a second time', async () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    const root = createRoot(host);
    const handoff = createElement(ServerMarkupHandoff as never, { html: '<p>Order 1001, paid</p>' }, createElement(LiveTree));
    await act(async () => { root.render(handoff); });
    expect(host.querySelectorAll('p')).toHaveLength(2);

    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(host.querySelectorAll('p')).toHaveLength(1);
    expect(host.querySelector('[aria-hidden]')).toBeNull();
    expect(LiveTree.mounts).toBe(1);
    await act(async () => { root.unmount(); });
  });
});
