/** The one moment a plugin's admin entry is over with: it ran and registered its screens, or it could not load. */
export class PluginEntrySettlement {
  private release!: () => void;
  private finished = false;
  readonly promise: Promise<void> = new Promise((resolve) => { this.release = resolve; });

  get done(): boolean {
    return this.finished;
  }

  settle(): void {
    this.finished = true;
    this.release();
  }
}
