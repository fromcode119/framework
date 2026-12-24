import { render, screen, waitFor } from '@testing-library/react';
import { PluginApiRegistryStore } from '@react/context/plugin-api-registry-store';
import { PluginComponent } from '@react/view/plugin-component.client';
import { PluginRuntimeContext } from '@react/view/plugin-runtime-context.client';

/** A field that needs another plugin's client while it mounts. */
class Asking extends PluginComponent {
  state = { answer: 'missing' };
  private stop: () => void = () => undefined;

  componentDidMount(): void {
    this.stop = this.whenPlugin('org.example', 'plans', (api) => this.setState({ answer: api.name }));
  }

  componentWillUnmount(): void {
    this.stop();
  }

  render() {
    return <p data-testid="answer">{this.state.answer}</p>;
  }
}

describe('PluginComponent.whenPlugin', () => {
  const mount = (store: PluginApiRegistryStore) => {
    const plugins = { getPluginApi: store.get.bind(store), hasPluginApi: store.has.bind(store), pluginApiSubscription: store };
    const Provider = PluginRuntimeContext.context.Provider;
    return render(<Provider value={{ plugins } as any}><Asking /></Provider>);
  };

  it('answers at once when the plugin is there', () => {
    const store = new PluginApiRegistryStore();
    store.register('org.example', 'plans', { name: 'ready' });
    mount(store);
    expect(screen.getByTestId('answer').textContent).toBe('ready');
  });

  it('answers when the plugin arrives after the component, and ignores others', async () => {
    const store = new PluginApiRegistryStore();
    mount(store);
    store.register('org.example', 'other', { name: 'wrong' });
    expect(screen.getByTestId('answer').textContent).toBe('missing');
    store.register('org.example', 'plans', { name: 'late' });
    await waitFor(() => expect(screen.getByTestId('answer').textContent).toBe('late'));
  });

  it('stops waiting once the component is gone', async () => {
    const store = new PluginApiRegistryStore();
    const unsubscribed = vi.fn();
    const subscribe = store.subscribe.bind(store);
    store.subscribe = (listener) => { const stop = subscribe(listener); return () => { unsubscribed(); stop(); }; };
    mount(store).unmount();
    expect(unsubscribed).toHaveBeenCalledTimes(1);
  });
});
