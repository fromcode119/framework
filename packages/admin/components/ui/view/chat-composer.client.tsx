import { ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import { PureReactor, prop, ref, bound, Platform, Ref } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { MousePointer2, Paperclip } from 'lucide-react';
import { AdminClass } from '@/lib/admin-class';
import { IChatFile } from '@/components/ui/view/interfaces/chat-file.interface';

/**
 * The field a message is written in: it grows with the text and carries its own buttons.
 *
 * Enter sends and Shift+Enter starts a new line; with a touch keyboard Enter is a new line, since the
 * send button is under the thumb. While an answer is awaited (`busy`) the next message can be written, not sent.
 */
export class ChatComposer extends PureReactor {
  @prop declare value: string;
  @prop declare onChange: (value: string) => void;
  @prop declare onSend: () => void;
  @prop declare placeholder: string;
  @prop declare sendLabel: string;
  @prop declare busy?: boolean;
  @prop declare maxLength?: number;
  /** Turns on the attach button; it is given the chosen files. */
  @prop declare onAttach?: (files: File[]) => void;
  @prop declare attachLabel?: string;
  /** Turns on the button for showing a place instead of describing it. */
  @prop declare onPoint?: () => void;
  @prop declare pointLabel?: string;
  /** A place is being chosen right now. */
  @prop declare pointing?: boolean;
  /** What goes with the message: files, and places that were pointed at. */
  @prop declare files?: IChatFile[];
  @prop declare onRemoveFile?: (id: string) => void;
  @prop declare removeFileLabel?: string;

  @ref private declare field: Ref<HTMLTextAreaElement>;
  @ref private declare picker: Ref<HTMLInputElement>;

  private get touch(): boolean {
    return Platform.isBrowser && window.matchMedia('(pointer: coarse)').matches;
  }

  private get canSend(): boolean {
    return !this.busy && Boolean(this.value.trim());
  }

  componentDidMount(): void {
    this.fit();
    // On a phone the keyboard would cover the page before it was read.
    if (!this.touch) this.field.current?.focus();
  }

  componentDidUpdate(previous: { value: string; files?: IChatFile[] }): void {
    if (previous.value !== this.value) this.fit();
    // What was just added is about to be spoken of.
    if ((this.files?.length ?? 0) > (previous.files?.length ?? 0)) this.field.current?.focus();
  }

  private fit(): void {
    const field = this.field.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }

  @bound private typed(event: ChangeEvent<HTMLTextAreaElement>): void {
    this.onChange(event.target.value);
  }

  @bound private pressed(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || this.touch) return;
    event.preventDefault();
    this.send();
  }

  @bound private send(): void {
    if (this.canSend) this.onSend();
  }

  @bound private pick(): void {
    this.picker.current?.click();
  }

  @bound private picked(event: ChangeEvent<HTMLInputElement>): void {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length) this.onAttach?.(files);
  }

  render(): ReactNode {
    const name = AdminClass.of('chat-composer');
    return (
      <div className={name}>
        {this.files?.length ? (
          <ul className={`${name}__files`}>
            {this.files.map((file) => (
              <li key={file.id} className={`${name}__file`}>
                <span>{file.name}</span>
                <button type="button" aria-label={`${this.removeFileLabel}: ${file.name}`} onClick={() => this.onRemoveFile?.(file.id)}><FrameworkIcons.Close size={12} /></button>
              </li>
            ))}
          </ul>
        ) : null}
        <textarea
          ref={this.field}
          className={`${name}__field`}
          rows={1}
          value={this.value}
          maxLength={this.maxLength}
          placeholder={this.placeholder}
          aria-label={this.placeholder}
          onChange={this.typed}
          onKeyDown={this.pressed}
        />
        <div className={`${name}__bar`}>
          {this.onAttach ? (
            <>
              <input ref={this.picker} type="file" multiple hidden onChange={this.picked} />
              <button type="button" className={`${name}__attach`} aria-label={this.attachLabel} title={this.attachLabel} onClick={this.pick}><Paperclip size={20} /></button>
            </>
          ) : null}
          {this.onPoint ? <button type="button" className={`${name}__point`} aria-pressed={Boolean(this.pointing)} onClick={this.onPoint}><MousePointer2 size={20} />{this.pointLabel}</button> : null}
          <button type="button" className={`${name}__send`} aria-label={this.sendLabel} title={this.sendLabel} disabled={!this.canSend} onClick={this.send}><FrameworkIcons.ArrowUp size={20} /></button>
        </div>
      </div>
    );
  }
}
