import { ReactNode } from 'react';
import { Platform, PureReactor, prop, state } from '@fromcode119/react-class-components';

/** The logo and the changing pictures beside the sign-up form. Decorative: the form says everything. */
export class AuthAside extends PureReactor {
  private static readonly SHOW_MS = 4500;

  @prop declare logo: string;
  @prop declare images: string[];
  @state shown = 0;

  private timer?: number;

  componentDidMount(): void {
    if (!Platform.isBrowser || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.timer = window.setInterval(() => {
      if (this.images.length > 1) this.setState({ shown: (this.shown + 1) % this.images.length });
    }, AuthAside.SHOW_MS);
  }

  componentWillUnmount(): void {
    if (this.timer) window.clearInterval(this.timer);
  }

  render(): ReactNode {
    return (
      <div className="fc-auth__aside" aria-hidden="true">
        {this.logo ? <img className="fc-auth__aside-logo" src={this.logo} alt="" /> : null}
        {this.images.length ? (
          <div className="fc-auth__aside-pictures">
            {this.images.map((image, index) => (
              <img key={image} src={image} alt="" loading={index ? 'lazy' : 'eager'} className={index === this.shown ? 'fc-auth__aside-picture fc-auth__aside-picture--shown' : 'fc-auth__aside-picture'} />
            ))}
          </div>
        ) : null}
      </div>
    );
  }
}
