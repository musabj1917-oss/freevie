import type { RoomPlayback, Settings, Title } from './types';

type EmbedTitle = Pick<Title, 'type' | 'external_id'> | { type: string; external_id: string };

export function buildEmbedUrl(
  title: EmbedTitle,
  settings: Pick<Settings, 'movie_embed_template' | 'tv_embed_template' | 'embed_query'>,
  options: { season?: number; episode?: number; startSeconds?: number } = {}
): string | null {
  const template = ((title.type === 'tv' ? settings.tv_embed_template : settings.movie_embed_template) || '').trim();
  if (!template) return null;
  const id = encodeURIComponent(String(title.external_id || ''));
  let url = template
    .replace(/\{id\}/g, id)
    .replace(/\{external_id\}/g, id)
    .replace(/\{season\}/g, String(Math.max(1, Math.floor(options.season || 1))))
    .replace(/\{episode\}/g, String(Math.max(1, Math.floor(options.episode || 1))))
    .replace(/\{start\}/g, String(Math.max(0, Math.floor(options.startSeconds || 0))));
  const extra = String(settings.embed_query || '').replace(/^\?/, '').trim();
  if (extra) {
    if (url.includes('?')) {
      url += url.endsWith('?') || url.endsWith('&') ? '' : '&';
    } else {
      url += '?';
    }
    url += extra;
  }
  return url;
}

export function getEmbedField(setting: string): string | null {
  return setting.trim() ? setting.trim() : null;
}

export function positionAt(playback: RoomPlayback, serverNow: number): number {
  if (!playback.playing) return Math.max(0, playback.basePositionMs || 0);
  const elapsed = Math.max(0, serverNow - (playback.startedAt || 0));
  return Math.max(0, (playback.basePositionMs || 0) + elapsed);
}

export function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes);
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}
