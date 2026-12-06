import { createContext } from 'react';
import { IThemeContextType } from '@/components/interfaces/theme-context-type.interface';

export class ThemeContext {
  static readonly context = createContext<IThemeContextType | undefined>(undefined);
}
