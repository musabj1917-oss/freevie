'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS titles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK (type IN ('movie', 'tv')),
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    year INTEGER,
    overview TEXT NOT NULL DEFAULT '',
    poster_url TEXT NOT NULL DEFAULT '',
    backdrop_url TEXT NOT NULL DEFAULT '',
    rating REAL,
    genres TEXT NOT NULL DEFAULT '',
    seasons INTEGER NOT NULL DEFAULT 1,
    season_episodes TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (type, external_id)
  );

  CREATE INDEX IF NOT EXISTS idx_titles_type ON titles(type);
  CREATE INDEX IF NOT EXISTS idx_titles_rating ON titles(rating);
`);

const titleColumns = db.prepare('PRAGMA table_info(titles)').all().map((column) => column.name);
if (!titleColumns.includes('season_episodes')) {
  db.exec("ALTER TABLE titles ADD COLUMN season_episodes TEXT NOT NULL DEFAULT ''");
}

const DEFAULT_SETTINGS = {
  site_name: 'Freevie',
  site_tagline: 'Press play. Stay awhile.',
  accent: '#ffffff',
  movie_embed_template: '',
  tv_embed_template: '',
  embed_query: '',
  tmdb_api_key: '',
};

function safeUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.toString();
  } catch {
    return '';
  }
}

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const merged = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (Object.prototype.hasOwnProperty.call(merged, row.key)) merged[row.key] = row.value;
  }
  return merged;
}

function saveSettings(values) {
  const stmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  db.exec('BEGIN');
  try {
    for (const [key, value] of Object.entries(values)) {
      if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) {
        stmt.run(key, String(value ?? ''));
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function normalizeSeasonEpisodes(value) {
  return String(value || '')
    .split(',')
    .map((part) => parseInt(part.trim(), 10))
    .filter((count) => Number.isFinite(count) && count > 0)
    .slice(0, 100)
    .map((count) => Math.min(999, Math.max(1, count)))
    .join(',');
}

function cleanTitle(input = {}) {
  const type = input.type === 'tv' ? 'tv' : 'movie';
  const yearNum = parseInt(input.year, 10);
  const ratingNum = Number(input.rating);
  return {
    type,
    external_id: String(input.external_id || '').trim(),
    title: String(input.title || '').trim(),
    year: Number.isFinite(yearNum) && yearNum >= 1870 && yearNum <= 2100 ? yearNum : null,
    overview: String(input.overview || '').trim(),
    poster_url: safeUrl(input.poster_url),
    backdrop_url: safeUrl(input.backdrop_url),
    rating:
      input.rating !== '' && input.rating !== null && input.rating !== undefined && Number.isFinite(ratingNum)
        ? Math.min(10, Math.max(0, Math.round(ratingNum * 10) / 10))
        : null,
    genres: String(input.genres || '')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean)
      .slice(0, 8)
      .join(', '),
    seasons: type === 'tv' ? Math.max(1, parseInt(input.seasons, 10) || 1) : 1,
    season_episodes: type === 'tv' ? normalizeSeasonEpisodes(input.season_episodes) : '',
    featured: input.featured ? 1 : 0,
  };
}

function listTitles(options = {}) {
  const where = [];
  const params = [];
  const { type, q, genre, featured, sort = 'rating', limit = 24, offset = 0 } = options;

  if (type === 'movie' || type === 'tv') {
    where.push('type = ?');
    params.push(type);
  }
  if (featured) {
    where.push('featured = 1');
  }
  if (q) {
    const like = '%' + String(q).replace(/[\\%_]/g, '\\$&') + '%';
    where.push(
      "(title LIKE ? ESCAPE '\\' OR overview LIKE ? ESCAPE '\\' OR genres LIKE ? ESCAPE '\\' OR external_id LIKE ? ESCAPE '\\')"
    );
    params.push(like, like, like, like);
  }
  if (genre) {
    where.push('lower(genres) LIKE ?');
    params.push('%' + String(genre).toLowerCase() + '%');
  }

  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const orderSql = {
    rating: 'ORDER BY (rating IS NULL) ASC, rating DESC, title COLLATE NOCASE ASC',
    newest: 'ORDER BY created_at DESC, id DESC',
    title: 'ORDER BY title COLLATE NOCASE ASC',
    year: 'ORDER BY (year IS NULL) ASC, year DESC, title COLLATE NOCASE ASC',
  }[sort] || 'ORDER BY (rating IS NULL) ASC, rating DESC, title COLLATE NOCASE ASC';

  const total = db.prepare(`SELECT COUNT(*) AS count FROM titles ${whereSql}`).get(...params).count;
  const items = db
    .prepare(`SELECT * FROM titles ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, Number(limit), Number(offset));

  return { items, total };
}

function getTitle(id) {
  const numeric = Number(id);
  if (!Number.isInteger(numeric) || numeric <= 0) return null;
  return db.prepare('SELECT * FROM titles WHERE id = ?').get(numeric) || null;
}

function getTitleByExternal(type, externalId) {
  return (
    db
      .prepare('SELECT * FROM titles WHERE type = ? AND external_id = ?')
      .get(type, String(externalId)) || null
  );
}

function createTitle(input) {
  const t = cleanTitle(input);
  const result = db
    .prepare(
      `INSERT INTO titles (type, external_id, title, year, overview, poster_url, backdrop_url, rating, genres, seasons, season_episodes, featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      t.type,
      t.external_id,
      t.title,
      t.year,
      t.overview,
      t.poster_url,
      t.backdrop_url,
      t.rating,
      t.genres,
      t.seasons,
      t.season_episodes,
      t.featured
    );
  return Number(result.lastInsertRowid);
}

function updateTitle(id, input) {
  const t = cleanTitle(input);
  db.prepare(
    `UPDATE titles SET
       type = ?, external_id = ?, title = ?, year = ?, overview = ?, poster_url = ?,
       backdrop_url = ?, rating = ?, genres = ?, seasons = ?, season_episodes = ?, featured = ?,
       updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`
  ).run(
    t.type,
    t.external_id,
    t.title,
    t.year,
    t.overview,
    t.poster_url,
    t.backdrop_url,
    t.rating,
    t.genres,
    t.seasons,
    t.season_episodes,
    t.featured,
    Number(id)
  );
}

function deleteTitle(id) {
  db.prepare('DELETE FROM titles WHERE id = ?').run(Number(id));
}

function toggleFeatured(id) {
  db.prepare(
    'UPDATE titles SET featured = CASE featured WHEN 1 THEN 0 ELSE 1 END, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).run(Number(id));
}

function listGenres() {
  const rows = db.prepare('SELECT genres FROM titles').all();
  const set = new Set();
  for (const row of rows) {
    for (const g of String(row.genres || '').split(',')) {
      const clean = g.trim();
      if (clean) set.add(clean);
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

function listRelated(title, limit = 6) {
  const firstGenre = String(title.genres || '').split(',')[0].trim();
  const seen = new Set([title.id]);
  const items = [];

  if (firstGenre) {
    const rows = db
      .prepare(
        `SELECT * FROM titles
         WHERE type = ? AND id <> ? AND lower(genres) LIKE ?
         ORDER BY (rating IS NULL) ASC, rating DESC LIMIT ?`
      )
      .all(title.type, title.id, '%' + firstGenre.toLowerCase() + '%', Number(limit));
    for (const row of rows) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        items.push(row);
      }
    }
  }

  if (items.length < limit) {
    const rows = db
      .prepare(
        `SELECT * FROM titles WHERE type = ? AND id <> ?
         ORDER BY (rating IS NULL) ASC, rating DESC LIMIT ?`
      )
      .all(title.type, title.id, Number(limit) + 4);
    for (const row of rows) {
      if (items.length >= limit) break;
      if (!seen.has(row.id)) {
        seen.add(row.id);
        items.push(row);
      }
    }
  }

  return items.slice(0, limit);
}

function countTitles() {
  const row = db.prepare('SELECT COUNT(*) AS count FROM titles').get();
  return row ? row.count : 0;
}

function close() {
  try {
    db.close();
  } catch {
    /* already closed */
  }
}

function stats() {
  const rows = db.prepare('SELECT type, COUNT(*) AS count FROM titles GROUP BY type').all();
  const out = { total: 0, movie: 0, tv: 0, featured: 0 };
  for (const row of rows) {
    out[row.type] = row.count;
    out.total += row.count;
  }
  const featured = db.prepare('SELECT COUNT(*) AS count FROM titles WHERE featured = 1').get();
  out.featured = featured ? featured.count : 0;
  return out;
}

module.exports = {
  db,
  DEFAULT_SETTINGS,
  safeUrl,
  getAllSettings,
  saveSettings,
  listTitles,
  getTitle,
  getTitleByExternal,
  createTitle,
  updateTitle,
  deleteTitle,
  toggleFeatured,
  listGenres,
  listRelated,
  countTitles,
  stats,
  close,
};
