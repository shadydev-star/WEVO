// Static (non-themed) palette — logo violet on near-black. Themed screens use useTheme().colors instead.
export const Colors = {
  background: '#07040F',
  surface: '#110A21',
  surfaceLight: '#1B1034',

  gold: '#8B5CF6',
  goldLight: '#8B5CF633',
  goldDark: '#6D28D9',

  success: '#2DD4A0',
  successLight: '#2DD4A01F',
  error: '#FF5C6C',
  errorLight: '#FF5C6C1F',

  textPrimary: '#FFFFFF',
  textSecondary: '#A99FC6',
  textTertiary: '#6E6488',
  textGold: '#C4B5FD',

  border: '#2A1C47',
  borderGold: '#8B5CF6',
} as const;
