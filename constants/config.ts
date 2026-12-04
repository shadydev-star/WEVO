import { Platform } from 'react-native';

/**
 * Where the backend (the `config/` folder) is running.
 *
 * Set it in a `.env` file next to package.json:
 *   EXPO_PUBLIC_API_URL=http://192.168.1.20:5000      (your computer's LAN IP, for a real phone)
 *
 * Defaults: Android emulator -> 10.0.2.2, iOS simulator / web -> localhost.
 */
const fallback = Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';

export const API_URL: string = (process.env.EXPO_PUBLIC_API_URL || fallback).replace(/\/+$/, '');
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@wevo.app';
export const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || '';
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || '';

export const GAME_TYPES = [
  { id: 'PUBG_MOBILE', label: 'PUBG Mobile', short: 'PUBG', icon: 'phone-portrait' },
  { id: 'EIGHT_BALL', label: '8 Ball Pool', short: '8 Ball', icon: 'disc' },
  { id: 'FIFA_PS5', label: 'FIFA (PS5)', short: 'FIFA', icon: 'football' },
  { id: 'ONLINE_BROWSER', label: 'Browser Games', short: 'Browser', icon: 'globe' },
  { id: 'OTHER', label: 'Other', short: 'Other', icon: 'game-controller' },
] as const;

export type GameTypeId = (typeof GAME_TYPES)[number]['id'];

export const gameLabel = (id?: string) => GAME_TYPES.find((g) => g.id === id)?.label ?? (id || 'Game').replace(/_/g, ' ');
export const gameIcon = (id?: string) => (GAME_TYPES.find((g) => g.id === id)?.icon ?? 'game-controller') as any;

export const REGIONS = ['Africa - West', 'Africa - East', 'Africa - South', 'Europe', 'North America', 'Asia'];
