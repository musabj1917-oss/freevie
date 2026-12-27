'use strict';

const TMDB_API = 'https://api.themoviedb.org/3';
const IMAGE_BASE = 'https://image.tmdb.org/t/p/';

function getApiKey(settings) {
  return String((settings && settings.tmdb_api_key) || process.env.TMDB_API_KEY || '').trim();
}

async function tmdbGet(path, apiKey, params = {}) {
  const url = new URL(TMDB_API + path);
  url.searchParams.set('api_key', apiKey);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }

  let response;
  try {
    response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new Error('Could not reach TMDB. Check your connection and try again.');
  }

  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json();
      if (body && body.status_message) detail = `: ${body.status_message}`;
    } catch {
      /* ignore parse errors */
    }
    if (response.status === 401) throw new Error('TMDB rejected the API key. Check the key in Settings.');
    throw new Error(`TMDB request failed (${response.status})${detail}`);
  }

  return response.json();
}

function mapSummary(result, type) {
  const date = result.release_date || result.first_air_date || '';
  const year = date ? Number(date.slice(0, 4)) : null;
  return {
    tmdb_id: result.id,
    type,
    title: result.title || result.name || '',
    year: Number.isFinite(year) ? year : null,
    overview: result.overview || '',
    poster_url: result.poster_path ? IMAGE_BASE + 'w342' + result.poster_path : '',
    rating: result.vote_average ? Math.round(result.vote_average * 10) / 10 : null,
  };
}

async function search(apiKey, query) {
  const data = await tmdbGet('/search/multi', apiKey, {
    query,
    include_adult: 'false',
    language: 'en-US',
    page: 1,
  });
  return (data.results || [])
    .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
    .slice(0, 12)
    .map((r) => mapSummary(r, r.media_type));
}

async function getDetails(apiKey, type, tmdbId) {
  if (type !== 'movie' && type !== 'tv') throw new Error('Type must be movie or tv.');
  const id = String(tmdbId || '').trim();
  if (!/^\d+$/.test(id)) throw new Error('TMDB id must be a number.');

  const data = await tmdbGet(`/${type}/${id}`, apiKey, { language: 'en-US' });
  const date = data.release_date || data.first_air_date || '';
  const year = date ? Number(date.slice(0, 4)) : null;

  const seasonEpisodes =
    type === 'tv'
      ? (data.seasons || [])
          .filter((season) => Number(season.season_number) >= 1 && Number(season.episode_count) > 0)
          .sort((a, b) => Number(a.season_number) - Number(b.season_number))
          .map((season) => Number(season.episode_count))
          .join(',')
      : '';

  return {
    type,
    external_id: String(data.id),
    title: data.title || data.name || '',
    year: Number.isFinite(year) ? year : null,
    overview: data.overview || '',
    poster_url: data.poster_path ? IMAGE_BASE + 'w500' + data.poster_path : '',
    backdrop_url: data.backdrop_path ? IMAGE_BASE + 'w1280' + data.backdrop_path : '',
    rating: data.vote_average ? Math.round(data.vote_average * 10) / 10 : null,
    genres: (data.genres || []).map((g) => g.name).join(', '),
    seasons: type === 'tv' ? Math.max(1, Number(data.number_of_seasons) || 1) : 1,
    season_episodes: seasonEpisodes,
    featured: false,
  };
}

module.exports = { getApiKey, search, getDetails };
