import { ThemeMode } from '@fromcode119/core/client';
import { ReactNode } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import { prop } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Loader } from '@/components/ui/view/loader.client';
import { CodeEditorAssetUrl } from '@/lib/code-editor/code-editor-asset-url';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

export class CodeEditor extends AdminComponent {
  /** The editor comes from the console itself; left alone, its loader fetches it from a public CDN. */
  static {
    loader.config({ paths: { vs: CodeEditorAssetUrl.root() } });
  }

  @prop declare value?: string;
  @prop declare onChange: (value: string) => void;
  @prop declare language?: string;
  @prop declare height?: string;
  @prop declare disabled?: boolean;
  @prop declare className?: string;

  render(): ReactNode {
    const value = this.value ?? "";
    const onChange = this.onChange;
    const language = this.language ?? "javascript";
    const height = this.height ?? "300px";
    const disabled = this.disabled ?? false;
    const className = this.className ?? "";
    const theme = this.theme;

    return (
    <div className={`rounded-lg border overflow-hidden transition-all ${
      'fc-tone-line fc-tone-surface'
    } ${className}`}>
      <Editor
        height={height}
        language={language}
        value={value}
        loading={<Loader label={AdminI18n.t('common.loading')} />}
        onChange={(val) => onChange(val || "")}
        theme={theme === ThemeMode.DARK ? 'vs-dark' : 'light'}
        options={{
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
          lineNumbers: 'on',
          roundedSelection: false,
          scrollBeyondLastLine: false,
          readOnly: disabled,
          automaticLayout: true,
          padding: { top: 16, bottom: 16 },
          scrollbar: {
            vertical: 'visible',
            horizontal: 'visible',
            useShadows: false,
            verticalScrollbarSize: 10,
            horizontalScrollbarSize: 10
          }
        }}
      />
    </div>
    );
  }
}
