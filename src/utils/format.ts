import { formatDistanceToNowStrict, format, isToday, isYesterday } from 'date-fns';

export const timeAgo = (d?: string | Date | null) => {
  if (!d) return '';
  const s = formatDistanceToNowStrict(new Date(d), { addSuffix: false });
  if (s.startsWith('0 ') || s.includes('second')) return 'now';
  return s.replace(' seconds', 's').replace(' minutes', 'm').replace(' minute', 'm').replace(' hours', 'h').replace(' hour', 'h').replace(' days', 'd').replace(' day', 'd').replace(' months', 'mo').replace(' month', 'mo').replace(' years', 'y').replace(' year', 'y');
};
export const clock = (d: string | Date) => format(new Date(d), 'p');
export const dayLabel = (d: string | Date) => { const x = new Date(d); return isToday(x) ? 'Today' : isYesterday(x) ? 'Yesterday' : format(x, 'EEE, d MMM'); };
export const dateTime = (d: string | Date) => format(new Date(d), 'EEE d MMM · p');
export const compact = (n = 0) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : n.toLocaleString());
export const initials = (n = '?') => n.slice(0, 2).toUpperCase();

export const GAME_TYPES: { id: string; label: string; icon: string }[] = [
  { id: 'PUBG_MOBILE', label: 'PUBG Mobile', icon: 'phone-portrait' },
  { id: 'EIGHT_BALL', label: '8 Ball Pool', icon: 'ellipse' },
  { id: 'FIFA_PS5', label: 'FIFA · PS5', icon: 'football' },
  { id: 'ONLINE_BROWSER', label: 'Browser game', icon: 'globe' },
  { id: 'OTHER', label: 'Other', icon: 'game-controller' },
];
export const gameLabel = (id?: string) => GAME_TYPES.find((g) => g.id === id)?.label || (id || '').replace(/_/g, ' ');
export const gameIcon = (id?: string) => (GAME_TYPES.find((g) => g.id === id)?.icon || 'game-controller') as any;

export const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Waiting', IN_PROGRESS: 'In progress', AWAITING_VERIFICATION: 'Awaiting moderator', DISPUTED: 'Disputed',
  COMPLETED: 'Completed', CANCELLED: 'Cancelled', DECLINED: 'Declined',
};

export const riskColor = (n = 0, c: { danger: string; warning: string; success: string }) => (n >= 60 ? c.danger : n >= 30 ? c.warning : c.success);
export const FLAG_LABEL: Record<string, string> = { DUPLICATE_SCREENSHOT: 'Duplicate screenshot', REPEATED_OPPONENT_24H: 'Repeated opponent', RESULT_TOO_FAST: 'Result too fast', CONFLICTING_CLAIMS: 'Conflicting claims' };

/** 5000, 'NGN' → ₦5,000 (falls back to "5,000 NGN" if Intl lacks the currency). */
export function money(value: number, currency = 'USD') {
  try { return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : undefined, { style: 'currency', currency, maximumFractionDigits: value % 1 ? 2 : 0 }).format(value); }
  catch { return `${value.toLocaleString()} ${currency}`; }
}
