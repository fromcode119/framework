import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { AdminClass } from '@/lib/admin-class';

/**
 * Text as a chat writes it: paragraphs, lists, headings, bold, `code`, code blocks and web links.
 *
 * It builds elements and never markup, so nothing in the text can become part of the page.
 */
export class ChatText extends PureReactor {
  private static readonly INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>)]+[^\s<>).,;:!?])/g;

  @prop declare text: string;

  private static inline(text: string): ReactNode[] {
    return text.split(ChatText.INLINE).map((part, index) => {
      if (index % 2 === 0) return part;
      if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
      if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
      const named = /^\[([^\]]+)\]\((.+)\)$/.exec(part);
      return <a key={index} className={AdminClass.of('link')} href={named?.[2] ?? part} target="_blank" rel="noreferrer noopener">{named?.[1] ?? part}</a>;
    });
  }

  /** A run of lines of one kind becomes one element; an empty line ends the run. */
  private static blocks(text: string): ReactNode[] {
    const blocks: ReactNode[] = [];
    let kind = '';
    let run: string[] = [];
    const close = () => {
      if (run.length) blocks.push(ChatText.block(kind, run, blocks.length));
      run = [];
    };
    for (const line of text.split('\n')) {
      const [, bullet, number, heading] = /^\s*(?:([-*•])|(\d+)[.)]|(#{1,4}))\s+/.exec(line) ?? [];
      const next = bullet ? 'ul' : number ? 'ol' : heading ? 'h' : line.trim() ? 'p' : '';
      if (next !== kind || next === 'h') close();
      kind = next;
      if (next) run.push(next === 'p' ? line : line.replace(/^\s*\S+\s+/, ''));
    }
    close();
    return blocks;
  }

  private static block(kind: string, lines: string[], key: number): ReactNode {
    if (kind === 'h') return <h3 key={key}>{ChatText.inline(lines[0])}</h3>;
    if (kind === 'p') return <p key={key}>{ChatText.inline(lines.join('\n'))}</p>;
    const items = lines.map((line, index) => <li key={index}>{ChatText.inline(line)}</li>);
    return kind === 'ol' ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
  }

  render(): ReactNode {
    const parts = this.text.split(/```[\w-]*\n?([\s\S]*?)```/g);
    return (
      <div className={AdminClass.of('chat-text')}>
        {parts.map((part, index) => (
          index % 2 ? <pre key={index}><code>{part.trimEnd()}</code></pre> : <div key={index}>{ChatText.blocks(part)}</div>
        ))}
      </div>
    );
  }
}
