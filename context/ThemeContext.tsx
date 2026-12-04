import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { storage } from '../services/storage';

/**
 * Key names (gold / goldLight / goldDark …) are kept from the first version so every
 * existing style keeps working — they now carry the logo's violet.
 */
export interface AppColors {
  background: string; surface: string; surfaceLight: string;
  gold: string; goldLight: string; goldDark: string;
  success: string; successLight: string; error: string; errorLight: string;
  textPrimary: string; textSecondary: string; textTertiary: string; textGold: string;
  border: string; borderGold: string; tabBar: string;
  accentBlue: string; accentBlueLight: string; shadow: string;
  // new
  onPrimary: string; gradientStart: string; gradientEnd: string;
  overlay: string; warning: string; warningLight: string; ink: string;
}

export const LightColors: AppColors = {
  background: '#F6F2FF', surface: '#FFFFFF', surfaceLight: '#EDE7FB',
  gold: '#7C3AED', goldLight: '#7C3AED22', goldDark: '#5B21B6',
  success: '#12A150', successLight: '#E4F7EC', error: '#E5484D', errorLight: '#FDECEC',
  textPrimary: '#1A1030', textSecondary: '#5F5478', textTertiary: '#8B82A3', textGold: '#6D28D9',
  border: '#DDD3F2', borderGold: '#7C3AED', tabBar: '#FFFFFF',
  accentBlue: '#6366F1', accentBlueLight: '#EEF0FF', shadow: '#2B1458',
  onPrimary: '#FFFFFF', gradientStart: '#8B5CF6', gradientEnd: '#6D28D9',
  overlay: 'rgba(26,16,48,0.55)', warning: '#C77700', warningLight: '#FFF3DB', ink: '#1A1030',
};

export const DarkColors: AppColors = {
  background: '#07040F', surface: '#110A21', surfaceLight: '#1B1034',
  gold: '#8B5CF6', goldLight: '#8B5CF633', goldDark: '#6D28D9',
  success: '#2DD4A0', successLight: '#2DD4A01F', error: '#FF5C6C', errorLight: '#FF5C6C1F',
  textPrimary: '#FFFFFF', textSecondary: '#A99FC6', textTertiary: '#6E6488', textGold: '#C4B5FD',
  border: '#2A1C47', borderGold: '#8B5CF6', tabBar: '#0A0614',
  accentBlue: '#818CF8', accentBlueLight: '#818CF822', shadow: '#000000',
  onPrimary: '#FFFFFF', gradientStart: '#9B72FF', gradientEnd: '#6D28D9',
  overlay: 'rgba(3,1,8,0.78)', warning: '#F5B544', warningLight: '#F5B54420', ink: '#05030D',
};

export const GoldColors: AppColors = {
  background: '#0C0905', surface: '#17110A', surfaceLight: '#231A0E',
  gold: '#F5B544', goldLight: '#F5B54433', goldDark: '#C98A1B',
  success: '#2DD4A0', successLight: '#2DD4A01F', error: '#FF5C6C', errorLight: '#FF5C6C1F',
  textPrimary: '#FFF8EA', textSecondary: '#BBAA88', textTertiary: '#7E705A', textGold: '#FFD98A',
  border: '#33281A', borderGold: '#F5B544', tabBar: '#0A0703',
  accentBlue: '#FFD98A', accentBlueLight: '#FFD98A22', shadow: '#000000',
  onPrimary: '#1A1204', gradientStart: '#FFC95E', gradientEnd: '#C98A1B',
  overlay: 'rgba(8,5,1,0.8)', warning: '#F5B544', warningLight: '#F5B54420', ink: '#0C0905',
};

export type ThemeType = 'light' | 'dark' | 'gold';

const PALETTES: Record<ThemeType, AppColors> = { light: LightColors, dark: DarkColors, gold: GoldColors };

interface ThemeContextType {
  theme: ThemeType;
  colors: AppColors;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeType) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const KEY = 'app_theme';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeType>('dark');

  useEffect(() => {
    storage.get(KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark' || saved === 'gold') setThemeState(saved);
    });
  }, []);

  const setTheme = useCallback((t: ThemeType) => {
    setThemeState(t);
    storage.set(KEY, t);
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme]);

  const value = useMemo<ThemeContextType>(
    () => ({ theme, colors: PALETTES[theme], isDark: theme !== 'light', toggleTheme, setTheme }),
    [theme, toggleTheme, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};
