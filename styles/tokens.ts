import { Platform } from 'react-native';

export const Space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, huge: 40 } as const;
export const Radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/** Display face is Sora (loaded in App.tsx). Body copy uses the platform font. */
export const Fonts = {
  display: 'Sora_700Bold',
  displaySemi: 'Sora_600SemiBold',
  body: Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' }) as string,
};

export const Type = {
  hero: { fontFamily: Fonts.display, fontSize: 34, lineHeight: 40, letterSpacing: -0.8 },
  title: { fontFamily: Fonts.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  heading: { fontFamily: Fonts.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  number: { fontFamily: Fonts.display, fontSize: 22, letterSpacing: -0.3 },
  body: { fontSize: 15, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 18 },
  tiny: { fontSize: 11, lineHeight: 14 },
} as const;

export const shadow = (color: string, elevation = 6) => ({
  shadowColor: color,
  shadowOpacity: 0.35,
  shadowRadius: elevation * 2,
  shadowOffset: { width: 0, height: elevation },
  elevation,
});
