import type { ChangeEvent, ReactNode } from 'react';
import { PureReactor, prop, state, ref, bound } from '@fromcode119/react-class-components';
import type { Ref } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { ScanImageReader } from '@/components/ui/scan-image-reader';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The scan dialog's "From a photo": the phone's camera app or its gallery gives a picture, and every code
 * in it is read on the page. Works where the live camera cannot — no permission, no https, a code too
 * small or too far for the live picture.
 */
export class ScanPhotoButton extends PureReactor {
  /** The codes read from the picture, at least one. */
  @prop declare onCodes: (codes: string[]) => void;
  @ref declare file: Ref<HTMLInputElement>;
  @state reading = false;
  @state problem = '';

  @bound private pick(): void {
    this.file.current?.click();
  }

  @bound private chosen(event: ChangeEvent<HTMLInputElement>): void {
    const picture = event.target.files?.[0];
    event.target.value = '';
    if (picture) void this.read(picture);
  }

  private async read(picture: Blob): Promise<void> {
    this.reading = true; this.problem = '';
    try {
      const codes = await ScanImageReader.read(picture);
      if (codes.length) this.onCodes(codes);
      else this.problem = AdminI18n.t('ui.scan.photoNone');
    } catch {
      this.problem = AdminI18n.t('ui.scan.photoUnreadable');
    } finally {
      this.reading = false;
    }
  }

  render(): ReactNode {
    const name = AdminClass.of('scan');
    return (
      <div className={`${name}__photo`}>
        <input ref={this.file} type="file" accept="image/*" hidden onChange={this.chosen} />
        <Button variant={ButtonVariant.SECONDARY} type="button" onClick={this.pick} disabled={this.reading}>
          {AdminI18n.t(this.reading ? 'ui.scan.photoReading' : 'ui.scan.photo')}
        </Button>
        {this.problem ? <p className={`${name}__problem`} role="alert">{this.problem}</p> : null}
      </div>
    );
  }
}
