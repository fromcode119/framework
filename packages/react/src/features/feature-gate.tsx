import { ReactNode } from 'react';
import { prop, state } from '@fromcode119/react-class-components';
import { PluginComponent } from '@react/view/plugin-component.client';
import { OpenFeatures } from '@react/features/open-features';

/**
 * Draws its children only for somebody the feature is open to. On a page that could not know who is looking, a
 * signed-in person's list is asked for and the component joins the page then; nothing else waits for it.
 */
export class FeatureGate extends PluginComponent {
  @prop declare feature: string;
  @prop declare children?: ReactNode;
  /** What everybody else sees in its place: the other half of a comparison. Left out, they see nothing. */
  @prop declare without?: ReactNode;
  @state asked = false;
  private mounted = false;

  componentDidMount(): void {
    this.mounted = true;
    void this.ask();
  }

  componentDidUpdate(): void {
    void this.ask();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private async ask(): Promise<void> {
    if (this.asked || !this.api || !OpenFeatures.isUnknown(this.globalSettings)) return;
    await OpenFeatures.load(this.api);
    if (this.mounted && !this.asked) this.asked = true;
  }

  render(): ReactNode {
    return OpenFeatures.includes(this.feature, this.globalSettings) ? this.children : this.without ?? null;
  }
}
