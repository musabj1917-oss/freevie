export type VideoPlayerHandle = {
  play: () => Promise<void>;
  pause: () => void;
  seekToMs: (ms: number) => void;
  getCurrentTimeMs: () => number;
  getDurationMs: () => number;
};

export type VideoPlayerProps = {
  source: string;
  controls?: boolean;
  autoPlay?: boolean;
  muted?: boolean;
  onError?: (message: string) => void;
};

export type EmbedPlayerProps = {
  url: string;
  reloadKey?: string | number;
};
