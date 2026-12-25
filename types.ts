export type Role = 'PLAYER' | 'MODERATOR' | 'ADMIN';

export interface Badge { id: string; name: string; description: string; iconUrl: string }

export interface NotificationPrefs {
  push: boolean; sound: boolean; matchInvites: boolean; coinAlerts: boolean;
  social: boolean; serverEvents: boolean; winner: boolean;
}
export interface Settings {
  notifications: NotificationPrefs;
  privacy: { showBalance: boolean; challengeFrom: 'everyone' | 'followers' | 'nobody' };
  region: string;
}

export interface User {
  id: string;
  username: string;
  email?: string;
  photoUrl?: string | null;
  bio?: string | null;
  coinBalance?: number;
  isPremium?: boolean;
  isVerified?: boolean;
  role?: Role;
  twoFAEnabled?: boolean;
  hasPin?: boolean;
  badges?: Badge[];
  settings?: Settings;
  followerCount?: number; followingCount?: number;
  wins?: number; losses?: number; draws?: number; winRate?: number; coinsWon?: number;
  createdAt?: string;
}

export interface UserLite { id: string; username: string; photoUrl?: string | null; isVerified?: boolean; isPremium?: boolean }

export type GameStatus = 'PENDING' | 'ACCEPTED' | 'IN_PROGRESS' | 'AWAITING_VERIFICATION' | 'DISPUTED' | 'COMPLETED' | 'CANCELLED';

export interface Game {
  id: string;
  gameType: string;
  stakeAmount: number;
  status: GameStatus;
  player1: UserLite;
  player2: UserLite | null;
  winner?: UserLite | null;
  server?: { id: string; name: string } | null;
  screenshotUrl?: string | null;
  submittedBy?: { id: string; username: string } | null;
  claimedWinner?: { id: string; username: string } | null;
  pendingOffer?: { amount: number | null; by: string | null };
  flags?: string[];
  createdAt: string; updatedAt: string; completedAt?: string | null;
}

export interface Message {
  id: string;
  sender: UserLite;
  content?: string | null;
  screenshotUrl?: string | null;
  messageType: 'TEXT' | 'COIN_OFFER' | 'SCREENSHOT' | 'SYSTEM';
  metadata?: any;
  createdAt: string;
}

export interface Conversation {
  id: string; kind: 'game' | 'server'; title: string; avatar?: string | null;
  otherUserId?: string; status?: GameStatus; stakeAmount?: number; gameType?: string;
  memberCount?: number; lastMessage?: string | null; lastAt: string;
}

/** APP = platform-owned game server. ROOM = user-created room inside an APP server. */
export type ServerKind = 'APP' | 'ROOM';

export interface ServerItem {
  id: string;
  name: string;
  description?: string | null;
  gameType: string;
  kind: ServerKind;
  appServerId?: string | null;
  isActive?: boolean;
  isPublic: boolean;
  memberCount: number;
  maxPlayers: number;
  isMember: boolean;
  isOwner: boolean;
  joinCode?: string;
  createdBy: UserLite;
  logoUrl?: string | null;
  upcomingEvents?: EventItem[];
}

export interface RoomListResponse {
  rooms: ServerItem[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

export interface EventItem {
  id: string; title: string; description?: string | null; scheduledAt: string; entryFee: number;
  attendeeCount: number; registered?: boolean; serverId?: string; serverName?: string;
}

export interface ReadyEntry {
  id: string; user: UserLite; gameType: string; stakeAmount: number; server?: string | null; expiresAt: string;
}

export interface Comment { id: string; user: UserLite; content: string; createdAt: string }

export interface Post {
  id: string; user: UserLite; content?: string | null; imageUrl?: string | null;
  game?: { id: string; gameType: string; stakeAmount: number } | null;
  likeCount: number; commentCount: number; shareCount: number; likedByMe: boolean; createdAt: string;
  comments?: Comment[];
}

export type NotificationType = 'MATCH_INVITE' | 'PLAYER_READY' | 'COIN_RECEIVED' | 'COMMENT' | 'LIKE' | 'FOLLOW' | 'SERVER_EVENT' | 'GAME_RESULT' | 'MODERATION' | 'BADGE';

export interface AppNotification {
  id: string; type: NotificationType; title: string; body: string; data?: any; isRead: boolean; createdAt: string;
}

export interface Txn {
  id: string; type: string; amount: number; status: string; description?: string | null;
  relatedUser?: UserLite | null; createdAt: string;
}

export interface WalletSummary {
  coinBalance: number; locked: number; pendingWithdrawals: number; totalWon: number;
  isPremium: boolean; premiumUntil?: string | null; premiumPrice: number; demoDeposits: boolean;
}

export interface Ad {
  id: string; title: string; description?: string | null; gameType: string; stakeAmount: number;
  sponsored: boolean; expiresAt: string; clicks: number; impressions: number; cost: number;
  user?: UserLite; server?: { id: string; name: string } | null;
}

export interface Report {
  id: string; reason: string; status: string; createdAt: string;
  reporter: UserLite; reported: UserLite; game?: { id: string; gameType: string; stakeAmount: number } | null;
}