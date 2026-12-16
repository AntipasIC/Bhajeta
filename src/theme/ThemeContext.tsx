import { createContext, useContext, useMemo, useState, type PropsWithChildren } from 'react';

export type ThemeColors = {
  background: string;
  surface: string;
  text: string;
  secondaryText: string;
  border: string;
  softBlue: string;
  input: string;
};

const LIGHT_COLORS: ThemeColors = {
  background: '#F6F7FA',
  surface: '#FFFFFF',
  text: '#172033',
  secondaryText: '#737D8E',
  border: '#E5E8EE',
  softBlue: '#EEF2FA',
  input: '#FFFFFF',
};

const DARK_COLORS: ThemeColors = {
  background: '#171A21',
  surface: '#222731',
  text: '#F3F5F8',
  secondaryText: '#A4ADBC',
  border: '#343945',
  softBlue: '#303B52',
  input: '#1C2028',
};

type ThemeContextValue = {
  darkMode: boolean;
  colors: ThemeColors;
  setDarkMode: (darkMode: boolean) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const [darkMode, setDarkMode] = useState(false);
  const colors = useMemo(() => (darkMode ? DARK_COLORS : LIGHT_COLORS), [darkMode]);
  const value = useMemo(() => ({ darkMode, colors, setDarkMode }), [darkMode, colors]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within ThemeProvider.');
  return context;
}
