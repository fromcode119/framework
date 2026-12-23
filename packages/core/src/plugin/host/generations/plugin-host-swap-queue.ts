/**
 * One replacement of a plugin's process at a time.
 *
 * A replacement ends only after its per-site data pass, long after the new process took over. A second one
 * started meanwhile (an update installed while the process was moving to a newer extension-host) shared the
 * first one's state: it could be undone by the older process finishing last, and the first one's end
 * cleared `restarting` in the middle of it. The second now waits for the first to finish.
 */
export class PluginHostSwapQueue {
  private static readonly last = new WeakMap<object, Promise<unknown>>();

  /** Runs `swap` once every earlier one of this host has ended, however it ended. */
  static run<T>(host: object, swap: () => Promise<T>): Promise<T> {
    const earlier = PluginHostSwapQueue.last.get(host);
    const current = earlier ? earlier.then(swap) : swap();
    PluginHostSwapQueue.last.set(host, current.catch(() => undefined));
    return current;
  }
}
