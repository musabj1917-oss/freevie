'use strict';

const { query, countTitles, getSettings, setSettings } = require('./db');

const IA_SEARCH = 'https://archive.org/advancedsearch.php';
const IA_METADATA = 'https://archive.org/metadata/';
const USER_AGENT = 'Freevie/1.0 (public-domain catalog discovery)';

const BLOCKED_TEXT = /\b(sex|sexual|sexploitation|nudist|nudism|nudity|naked|nude|porn|pornographic|erotic|erotica|exploitation|molester|molest|prostitut|prostitution|rape|orgy|brothel|stripper|stripping|reefer|marijuana|cannabis|cocaine|heroin|suicide|abortion|incest|pedophil|sadism|bondage|swinger|orgasm|genital|penis|vagina|breast|loprophilia|pervert|sodomy|bestiality|snuff)\b/i;
const BLOCKED_TITLE = /\b(trailer|commercial|newsreel|lecture|sermon|interview|episode|episodes|behind the scenes|bloopers|outtakes)\b/i;

const FALLBACK_IDENTIFIERS = [
  'his_girl_friday',
  'house_on_haunted_hill_ipod',
  'TheStranger_0',
  'suddenly',
  'mclintok_widescreen',
  'my_favorite_brunette',
  'ThePhantomoftheOpera',
  '20000LeaguesUndertheSea',
  'DasKabinettdesDoktorCaligariTheCabinetofDrCaligari',
  'lost_world',
  'Killers_from_space',
  'JungleBook',
  'The_Pied_Piper_of_Hamelin',
  'charlie_chaplin_film_fest',
  'dressed_to_kill',
  'tarzans_revenge',
  'utopia',
];

const SEARCH_QUERY = [
  'collection:(feature_films OR silent_films OR classic_cartoons)',
  'AND mediatype:(movies)',
  'AND format:(MPEG4)',
  'AND subject:(comedy OR drama OR romance OR adventure OR western OR mystery OR thriller OR horror OR "science fiction" OR fantasy OR animation OR "film noir" OR crime OR family)',
  'AND -subject:(exploitation OR nudity OR nudist OR sex OR erotic OR adult OR skin)',
].join(' ');

function stripHtml(value) {
  return String(value || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstString(value) {
  if (Array.isArray(value)) return value.map((item) => String(item)).join('; ');
  return String(value || '');
}

function normalizeTitle(value) {
  return stripHtml(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function isBlocked(text) {
  return BLOCKED_TEXT.test(String(text || ''));
}

function parseYear(value) {
  const match = String(value || '').match(/\b(18\d{2}|19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1870 && year <= 2100 ? year : null;
}

function cleanGenres(subject) {
  const raw = Array.isArray(subject) ? subject.join(';') : String(subject || '');
  const blocked = /(exploitation|adult|sex|nud|erotic|porn|nsfw|public domain|pdmovies|feature films|movies)/i;
  const seen = new Set();
  const out = [];
  for (const part of raw.split(/[;,]/)) {
    const genre = part.trim().replace(/\s+/g, ' ');
    if (!genre || genre.length > 24 || blocked.test(genre)) continue;
    const pretty = genre.replace(/\b\w/g, (c) => c.toUpperCase());
    const key = pretty.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(pretty);
    if (out.length >= 3) break;
  }
  if (!out.length) out.push('Movie');
  return out.join(', ');
}

function pickVideoFile(files) {
  const videos = [];
  for (const file of files || []) {
    const name = String(file.name || '');
    const format = String(file.format || '');
    if (!/\.mp4$/i.test(name)) continue;
    if (!/(h\.264|mpeg4|mp4)/i.test(format + ' ' + name)) continue;
    const size = Number(file.size) || 0;
    if (size < 2 * 1024 * 1024 || size > 2 * 1024 * 1024 * 1024) continue;
    videos.push({ name, format, size });
  }
  if (!videos.length) return null;
  const h264 = videos.filter((f) => /h\.264/i.test(f.format));
  const smallH264 = h264.filter((f) => f.size <= 1024 * 1024 * 1024).sort((a, b) => b.size - a.size);
  if (smallH264.length) return smallH264[0];
  const compact = videos.filter((f) => /mpeg4/i.test(f.format) && f.size <= 700 * 1024 * 1024).sort((a, b) => b.size - a.size);
  if (compact.length) return compact[0];
  return videos.sort((a, b) => a.size - b.size)[0];
}

function downloadUrl(identifier, fileName) {
  return (
    'https://archive.org/download/' +
    encodeURIComponent(identifier) +
    '/' +
    String(fileName)
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/')
  );
}

async function searchArchiveCandidates(page = 1, rows = 40) {
  const params = new URLSearchParams();
  params.set('q', SEARCH_QUERY);
  params.set('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'year');
  params.append('fl[]', 'downloads');
  params.set('rows', String(rows));
  params.set('page', String(page));
  params.set('output', 'json');
  params.set('sort[]', 'downloads desc');
  const response = await fetch(`${IA_SEARCH}?${params.toString()}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Archive search returned ${response.status}`);
  const data = await response.json();
  return Array.isArray(data.response?.docs) ? data.response.docs : [];
}

async function enrichIdentifier(identifier, doc = {}) {
  if (!identifier || typeof identifier !== 'string') return null;
  let response;
  try {
    response = await fetch(`${IA_METADATA}${encodeURIComponent(identifier)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let data;
  try {
    data = await response.json();
  } catch {
    return null;
  }
  const meta = data.metadata || {};
  const title = stripHtml(firstString(meta.title) || doc.title || identifier);
  if (!title || title.length > 160) return null;
  if (BLOCKED_TITLE.test(title) || isBlocked(title)) return null;
  const subjectText = firstString(meta.subject);
  const description = stripHtml(firstString(meta.description) || '');
  if (isBlocked(subjectText) || isBlocked(description.slice(0, 1600))) return null;

  const video = pickVideoFile(data.files || []);
  if (!video) return null;

  const year = parseYear(firstString(meta.year) || firstString(meta.date) || doc.year);
  const popularity = Number(doc.downloads || meta.downloads || 0) || 0;
  const overview = description.slice(0, 700).trim() || 'A public-domain film automatically discovered from the Internet Archive.';

  return {
    type: 'movie',
    external_id: identifier,
    source: 'archive',
    title,
    year,
    overview,
    poster_url: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
    backdrop_url: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
    rating: null,
    genres: cleanGenres(meta.subject),
    seasons: 1,
    season_episodes: '',
    stream_url: downloadUrl(identifier, video.name),
    popularity: Math.round(popularity),
  };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await fn(items[current], current);
      if (index % 6 === 0) await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function discoverMovies({ limit = 12, page = 1, existingIds = new Set() } = {}) {
  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 12));
  let docs = [];
  try {
    docs = await searchArchiveCandidates(page, Math.min(60, safeLimit * 4 + 12));
  } catch (error) {
    docs = [];
  }
  let identifiers = docs
    .map((doc) => ({ id: doc.identifier, doc }))
    .filter((entry) => entry.id && !existingIds.has(entry.id))
    .filter((entry) => !isBlocked(entry.doc.title))
    .filter((entry) => !BLOCKED_TITLE.test(String(entry.doc.title || '')));

  if (!identifiers.length && Number(page) === 1) {
    identifiers = FALLBACK_IDENTIFIERS.filter((id) => !existingIds.has(id)).map((id) => ({ id, doc: {} }));
  }

  const seenTitles = new Set();
  const candidates = [];
  const enriched = await mapLimit(identifiers.slice(0, Math.max(safeLimit * 3, 24)), 6, async (entry) => {
    try {
      return await enrichIdentifier(entry.id, entry.doc || {});
    } catch {
      return null;
    }
  });

  for (const movie of enriched) {
    if (!movie) continue;
    if (existingIds.has(movie.external_id)) continue;
    const key = normalizeTitle(movie.title);
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    candidates.push(movie);
    if (candidates.length >= safeLimit) break;
  }
  return candidates;
}

async function insertTitle(movie) {
  const rows = await query(
    `INSERT INTO titles
      (type, external_id, source, title, year, overview, poster_url, backdrop_url, rating, genres, seasons, season_episodes, stream_url, popularity, featured)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,FALSE)
     ON CONFLICT (type, external_id) DO NOTHING
     RETURNING *`,
    [
      movie.type || 'movie',
      movie.external_id,
      movie.source || 'archive',
      movie.title,
      movie.year,
      movie.overview || '',
      movie.poster_url || '',
      movie.backdrop_url || '',
      movie.rating === null || movie.rating === undefined ? null : movie.rating,
      movie.genres || '',
      movie.seasons || 1,
      movie.season_episodes || '',
      movie.stream_url || '',
      movie.popularity || 0,
    ]
  );
  return rows[0] || null;
}

async function refreshFeatured() {
  await query('UPDATE titles SET featured = FALSE WHERE featured = TRUE');
  await query(
    `UPDATE titles SET featured = TRUE
     WHERE id IN (SELECT id FROM titles ORDER BY popularity DESC, created_at ASC LIMIT 8)`
  );
}

async function autoAddMovies({ limit = 12, page = null } = {}) {
  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 12));
  const settings = await getSettings();
  const currentPage = Math.min(6, Math.max(1, Number(page || settings.discovery_page || 1)));
  const existingRows = await query('SELECT external_id FROM titles WHERE source = $1', ['archive']);
  const existingIds = new Set(existingRows.map((row) => row.external_id));

  let candidates = await discoverMovies({ limit: safeLimit, page: currentPage, existingIds });
  let nextPage = currentPage + 1;
  if (candidates.length < safeLimit && candidates.length === 0) {
    // Page exhausted; wrap and try page 1 once with fresh dedupe.
    candidates = await discoverMovies({ limit: safeLimit, page: 1, existingIds });
    nextPage = 1;
  }
  if (nextPage > 6) nextPage = 1;

  const added = [];
  let errors = 0;
  for (const movie of candidates) {
    try {
      const row = await insertTitle(movie);
      if (row) added.push(row);
    } catch {
      errors += 1;
    }
  }
  if (added.length) await refreshFeatured();

  await query(
    'INSERT INTO discovery_runs (source, added, scanned, errors) VALUES ($1, $2, $3, $4)',
    ['archive', added.length, candidates.length, errors]
  );
  await setSettings({ discovery_page: String(nextPage) });

  return {
    source: 'archive',
    added: added.length,
    scanned: candidates.length,
    errors,
    page: currentPage,
    nextPage,
    titles: added.map((row) => ({
      id: row.id,
      title: row.title,
      year: row.year,
      external_id: row.external_id,
    })),
  };
}

let bootstrapPromise = null;
async function bootstrapIfEmpty() {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    const total = await countTitles();
    if (total > 0) return { seeded: false, total };
    const result = await autoAddMovies({ limit: 12, page: 1 });
    return { seeded: result.added > 0, total: await countTitles(), result };
  })();
  try {
    return await bootstrapPromise;
  } finally {
    bootstrapPromise = null;
  }
}

module.exports = {
  discoverMovies,
  autoAddMovies,
  bootstrapIfEmpty,
  enrichIdentifier,
  searchArchiveCandidates,
  stripHtml,
  pickVideoFile,
};
