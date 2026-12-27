export type TitleType = 'movie' | 'tv';

export type Title = {
  id: number;
  type: TitleType | string;
  external_id: string;
  source?: string;
  title: string;
  year: number | null;
  overview: string;
  poster_url: string;
  backdrop_url: string;
  rating: number | null;
  genres: string[];
  seasons: number;
  season_episodes: string;
  stream_url: string;
  popularity: number;
  featured: boolean;
  created_at?: string;
};

export type Settings = {
  site_name: string;
  site_tagline: string;
  movie_embed_template: string;
  tv_embed_template: string;
  embed_query: string;
};

export type HomeData = {
  ok: boolean;
  total: number;
  genres: string[];
  featured: Title[];
  popular: Title[];
  fresh: Title[];
  settings: Settings;
};

export type TitlesResponse = {
  ok: boolean;
  titles: Title[];
  total: number;
  limit: number;
  offset: number;
};

export type AuthSession = {
  ok: boolean;
  authenticated: boolean;
  role: string | null;
  expiresAt: number | null;
  hostConfigured: boolean;
};

export type SigninResponse = {
  ok: boolean;
  token: string;
  expiresAt: number;
  role: string;
};

export type DiscoveryResult = {
  ok: boolean;
  source: string;
  added: number;
  scanned: number;
  errors: number;
  page: number;
  nextPage: number;
  titles: { id: number; title: string; year: number | null; external_id: string }[];
};

export type RoomMember = {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  lastSeen?: number;
};

export type RoomPlayback = {
  kind: 'video' | 'embed';
  playing: boolean;
  basePositionMs: number;
  startedAt: number;
  epoch: number;
  updatedAt: number;
};

export type RoomTitle = {
  id: number;
  type: string;
  external_id: string;
  title: string;
  year: number | null;
  poster_url: string;
  backdrop_url: string;
  stream_url: string;
  genres?: string[] | string;
};

export type Room = {
  code: string;
  createdAt: number;
  hostId: string;
  hostName: string;
  status: 'lobby' | 'live' | 'ended';
  title: RoomTitle;
  playback: RoomPlayback;
  members: RoomMember[];
  maxMembers: number;
  presenceTtlSeconds: number;
  serverNow: number;
};

export type CreateTitleInput = {
  type: TitleType;
  title: string;
  external_id: string;
  year?: string;
  overview?: string;
  poster_url?: string;
  genres?: string;
  stream_url?: string;
};
