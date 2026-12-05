import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { PureReactor, prop, state, ref, bound, Platform } from '@fromcode119/react-class-components';
import type { Ref } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { Dialog } from '@/components/ui/view/dialog.client';
import { Input } from '@/components/ui/view/input.client';
import { ScanCodeList } from '@/components/ui/view/scan-code-list.client';
import { ScanPhotoButton } from '@/components/ui/view/scan-photo-button.client';
import { AdminClass } from '@/lib/admin-class';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import type { IScanControls } from '@/components/ui/interfaces/scan-controls.interface';

/**
 * Reads a barcode or a QR code with the device's camera and hands back the text in it.
 *
 * Opening it starts the rear camera (the browser asks for permission the first time); the first code
 * read stops the camera and calls `onResult`. Sound is never requested and nothing leaves the browser:
 * the decoder runs on the page. A field under the picture takes the code typed by hand or from a
 * keyboard scanner, so the dialog still works where there is no camera, no permission, or no https.
 * The camera stops when the dialog closes, when a code is read, and when the tab is hidden.
 *
 * "From a photo" reads a picture from the phone's camera app or gallery; of several codes in it, one is picked.
 * With `multiple` the camera keeps reading and every code seen (again once it has left the picture), typed
 * or photographed is listed; `onResults` gets the list. Reads EAN, UPC, Code 128/39/93, ITF, Codabar, QR,
 * Data Matrix and the other formats the decoder knows.
 */
export class ScanDialog extends PureReactor {
  @prop declare isOpen: boolean;
  @prop declare onClose: () => void;
  /** The text in the code, trimmed. Called once per opening. */
  @prop declare onResult?: (code: string) => void;
  /** Collect several codes, handed together to `onResults`, in the order read; a code read twice is there twice. */
  @prop declare multiple?: boolean;
  @prop declare onResults?: (codes: string[]) => void;
  /** The dialog's heading; "Scan a code" when not given. */
  @prop declare title?: string;
  /** One line under the heading, e.g. what will be searched. */
  @prop declare description?: ReactNode;

  @ref declare video: Ref<HTMLVideoElement>;
  @state phase: 'starting' | 'live' | 'failed' = 'starting';
  @state problem = '';
  @state typed = '';
  /** What `multiple` has collected so far; and the codes of a photo to pick one from. */
  @state codes: string[] = [];
  @state choices: string[] = [];

  /** A sighting of the code read last within this time is that code still in the picture, not a second one. */
  static readonly SAME_CODE_MS = 1500;
  static stillInView(last: { code: string; at: number }, code: string, now: number): boolean {
    return last.code === code && now - last.at < ScanDialog.SAME_CODE_MS;
  }

  /** A mouse, not a finger: a keyboard scanner may be plugged in, and no on-screen keyboard covers the camera. */
  private static finePointer(): boolean {
    return Platform.isBrowser && window.matchMedia?.('(pointer: fine)').matches === true;
  }

  private controls: IScanControls | null = null;
  private seen = { code: '', at: 0 };
  /** Bumped on every start and stop, so a camera that answers after the dialog closed is released. */
  private run = 0;

  componentDidMount(): void {
    if (Platform.isBrowser) document.addEventListener('visibilitychange', this.onVisibility);
    if (this.isOpen) this.opened();
  }

  componentDidUpdate(previous: { isOpen: boolean }): void {
    if (previous.isOpen === this.isOpen) return;
    if (this.isOpen) this.opened();
    else this.stop();
  }

  componentWillUnmount(): void {
    this.stop();
    if (Platform.isBrowser) document.removeEventListener('visibilitychange', this.onVisibility);
  }

  @bound private onVisibility(): void {
    if (document.hidden) this.stop();
    else if (this.isOpen && !this.controls) void this.start();
  }

  /** Each opening starts with nothing collected; a camera restarted after the tab was hidden keeps the list. */
  private opened(): void {
    this.codes = []; this.choices = []; this.seen = { code: '', at: 0 };
    void this.start();
  }

  private stop(): void {
    this.run += 1;
    this.controls?.stop();
    this.controls = null;
  }

  private async start(): Promise<void> {
    this.stop();
    const run = this.run;
    this.phase = 'starting'; this.problem = ''; this.typed = '';
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.phase = 'failed'; this.problem = AdminI18n.t('ui.scan.insecure');
      return;
    }
    try {
      // The decoder is loaded only when a scan is asked for — it is not part of every console page.
      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      // The element mounts with the dialog's first frame, which may come after this call.
      while (!this.video.current && run === this.run) await new Promise((resolve) => setTimeout(resolve, 30));
      if (run !== this.run || !this.video.current) return;
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' } } },
        this.video.current,
        (result) => { if (result && run === this.run) this.sighted(result.getText()); },
      );
      if (run !== this.run) { controls.stop(); return; }
      this.controls = controls;
      this.phase = 'live';
    } catch (error) {
      if (run !== this.run) return;
      this.phase = 'failed';
      this.problem = AdminI18n.t(error instanceof Error && error.name === 'NotAllowedError' ? 'ui.scan.denied' : 'ui.scan.noCamera');
    }
  }

  /** A code in front of the camera, reported on every frame it stays there. */
  private sighted(raw: string): void {
    const code = raw.trim();
    const now = Date.now();
    const again = ScanDialog.stillInView(this.seen, code, now);
    this.seen = { code, at: now };
    if (!again) this.found(code);
  }

  private found(raw: string): void {
    const code = raw.trim();
    if (!code) return;
    if (this.multiple) { this.codes = [...this.codes, code]; this.typed = ''; return; }
    this.stop();
    this.onResult?.(code);
  }

  @bound private photographed(codes: string[]): void {
    if (this.multiple) this.codes = [...this.codes, ...codes];
    else if (codes.length === 1) this.found(codes[0]);
    else this.choices = codes;
  }

  @bound private finish(): void { this.stop(); this.onResults?.(this.codes); }

  @bound private change(event: ChangeEvent<HTMLInputElement>): void {
    this.typed = event.target.value;
  }

  @bound private submit(event?: FormEvent): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.found(this.typed);
  }

  render(): ReactNode {
    const name = AdminClass.of('scan');
    return (
      <Dialog
        isOpen={this.isOpen}
        onClose={this.onClose}
        title={this.title ?? AdminI18n.t('ui.scan.title')}
        description={this.description ?? AdminI18n.t(this.multiple ? 'ui.scan.descriptionMany' : 'ui.scan.description')}
        foot={(
          <>
            <Button variant={ButtonVariant.SECONDARY} type="button" onClick={this.onClose}>{AdminI18n.t('common.cancel')}</Button>
            {this.multiple
              ? <Button variant={ButtonVariant.PRIMARY} type="button" onClick={this.finish} disabled={!this.codes.length}>{AdminI18n.t('ui.scan.addAll', { count: this.codes.length })}</Button>
              : <Button variant={ButtonVariant.PRIMARY} type="button" onClick={this.submit} disabled={!this.typed.trim()}>{AdminI18n.t('ui.scan.use')}</Button>}
          </>
        )}
      >
        <div className={name}>
          {this.phase === 'failed'
            ? <p className={`${name}__problem`} role="alert">{this.problem}</p>
            : (
              <div className={`${name}__frame`}>
                <video ref={this.video} className={`${name}__video`} muted playsInline />
                <span className={`${name}__aim`} aria-hidden="true" />
                {this.phase === 'starting' ? <span className={`${name}__status`}>{AdminI18n.t('ui.scan.starting')}</span> : null}
              </div>
            )}
          <form onSubmit={this.submit}>
            <Input value={this.typed} onChange={this.change} placeholder={AdminI18n.t('ui.scan.manual')} aria-label={AdminI18n.t('ui.scan.manual')} className="w-full" autoFocus={this.phase === 'failed' || ScanDialog.finePointer()} />
          </form>
          <ScanPhotoButton onCodes={this.photographed} />
          <ScanCodeList codes={this.multiple ? this.codes : this.choices} picking={!this.multiple} onUse={(code: string) => this.found(code)}
            onRemove={(index: number) => { this.codes = this.codes.filter((_, at) => at !== index); }} />
        </div>
      </Dialog>
    );
  }
}
