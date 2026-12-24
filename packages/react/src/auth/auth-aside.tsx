import { ReactNode } from 'react';
import { Platform, PureReactor, prop, state } from '@fromcode119/react-class-components';

/** Beside an account form (sign in, sign up, password): the logo and the pictures, one at a time, each on the whole panel. Decorative: the form says everything. */
export class AuthAside extends PureReactor {
  private static readonly SHOW_MS = 4500;

  @prop declare logo: string;
  @prop declare images: string[];
  @state shown = 0;

  private timer?: number;

  componentDidMount(): void {
    if (!Platform.isBrowser || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.timer = window.setInterval(() => {
      if (this.slides.length > 1) this.setState({ shown: (this.shown + 1) % this.slides.length });
    }, AuthAside.SHOW_MS);
  }

  componentWillUnmount(): void {
    if (this.timer) window.clearInterval(this.timer);
  }

  /** The logo first when the site picked one, then the pictures. */
  private get slides(): { src: string; logo: boolean }[] {
    const logo = this.logo ? [{ src: this.logo, logo: true }] : [];
    return [...logo, ...this.images.map((src) => ({ src, logo: false }))];
  }

  render(): ReactNode {
    return (
      <div className="fc-auth__aside" aria-hidden="true">
        {this.slides.map((slide, index) => (
          <img key={slide.src} src={slide.src} alt="" loading={index ? 'lazy' : 'eager'} className={this.slideClass(slide.logo, index === this.shown)} />
        ))}
      </div>
    );
  }

  private slideClass(logo: boolean, shown: boolean): string {
    return ['fc-auth__aside-picture', logo ? 'fc-auth__aside-picture--logo' : '', shown ? 'fc-auth__aside-picture--shown' : ''].filter(Boolean).join(' ');
  }
}
