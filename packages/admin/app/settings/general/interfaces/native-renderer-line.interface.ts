import { NativeRendererTone } from '@/app/settings/general/enums/native-renderer-tone.enum';

/** One sentence of the native renderer status: its tone, its i18n key and the values that fill it. */
export interface NativeRendererLine {
  tone: NativeRendererTone;
  key: string;
  vars?: Record<string, string | number>;
}
