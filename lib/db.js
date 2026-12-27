'use strict';

const { neon } = require('@neondatabase/serverless');

let client = null;

function sql() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not configured');
    client = neon(url);
  }
  return client;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS titles (
    id SERIAL PRIMARY KEY,
    type TEXT NOT NULL DEFAULT 'movie',
    external_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'archive',
    title TEXT NOT NULL,
    year INTEGER,
    overview TEXT NOT NULL DEFAULT '',
    poster_url TEXT NOT NULL DEFAULT '',
    backdrop_url TEXT NOT NULL DEFAULT '',
    rating REAL,
    genres TEXT NOT NULL DEFAULT '',
    seasons INTEGER NOT NULL DEFAULT 1,
    season_episodes TEXT NOT NULL DEFAULT '',
    stream_url TEXT NOT NULL DEFAULT '',
    popularity BIGINT NOT NULL DEFAULT 0,
    featured BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(type, external_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_titles_popularity ON titles(popularity DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_titles_created ON titles(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS discovery_runs (
    id SERIAL PRIMARY KEY,
    source TEXT NOT NULL,
    added INTEGER NOT NULL DEFAULT 0,
    scanned INTEGER NOT NULL DEFAULT 0,
    errors INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

async function ensureSchema() {
  const db = sql();
  for (const statement of SCHEMA_STATEMENTS) {
    await db.query(statement);
  }
}

async function query(text, params = []) {
  return sql().query(text, params);
}

const DEFAULT_SETTINGS = {
  site_name: 'Freevie',
  site_tagline: 'Watch together.',
  movie_embed_template: '',
  tv_embed_template: '',
  embed_query: 'autoplay=1',
  discovery_page: '1',
};

async function getSettings() {
  const rows = await query('SELECT key, value FROM settings');
  const stored = {};
  for (const row of rows) stored[row.key] = row.value;
  return { ...DEFAULT_SETTINGS, ...stored };
}

async function getPublicSettings() {
  const settings = await getSettings();
  return {
    site_name: settings.site_name,
    site_tagline: settings.site_tagline,
    movie_embed_template: settings.movie_embed_template,
    tv_embed_template: settings.tv_embed_template,
    embed_query: settings.embed_query,
  };
}

async function setSettings(updates) {
  for (const [key, value] of Object.entries(updates)) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) continue;
    await query(
      `INSERT INTO settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, String(value ?? '')]
    );
  }
}

async function countTitles() {
  const rows = await query('SELECT COUNT(*)::int AS count FROM titles');
  return rows[0]?.count || 0;
}

function mapTitle(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    external_id: row.external_id,
    source: row.source,
    title: row.title,
    year: row.year,
    overview: row.overview || '',
    poster_url: row.poster_url || '',
    backdrop_url: row.backdrop_url || '',
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    genres: String(row.genres || '').split(',').map((g) => g.trim()).filter(Boolean),
    seasons: row.seasons,
    season_episodes: row.season_episodes || '',
    stream_url: row.stream_url || '',
    popularity: Number(row.popularity || 0),
    featured: Boolean(row.featured),
    created_at: row.created_at,
  };
}

async function listTitles({ q = '', genre = '', sort = 'popular', limit = 30, offset = 0 } = {}) {
  const safeLimit = Math.min(60, Math.max(1, Number(limit) || 30));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const where = [];
  const params = [];
  const search = String(q || '').trim().slice(0, 100);
  if (search) {
    params.push(`%${search.replace(/[%_]/g, '\\$&')}%`);
    const p = `$${params.length}`;
    where.push(`(title ILIKE ${p} ESCAPE '\\' OR overview ILIKE ${p} ESCAPE '\\' OR genres ILIKE ${p} ESCAPE '\\')`);
  }
  const genreValue = String(genre || '').trim().slice(0, 40);
  if (genreValue) {
    params.push(`%${genreValue.replace(/[%_]/g, '\\$&')}%`);
    where.push(`genres ILIKE $${params.length} ESCAPE '\\'`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  let orderSql = 'ORDER BY featured DESC, popularity DESC, created_at DESC';
  if (sort === 'recent') orderSql = 'ORDER BY created_at DESC, id DESC';
  else if (sort === 'az') orderSql = 'ORDER BY title ASC';
  else if (sort === 'year') orderSql = 'ORDER BY year DESC NULLS LAST, popularity DESC';

  const countRows = await query(`SELECT COUNT(*)::int AS count FROM titles ${whereSql}`, params);
  const listParams = params.concat([safeLimit, safeOffset]);
  const rows = await query(
    `SELECT * FROM titles ${whereSql} ${orderSql} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    listParams
  );
  return {
    titles: rows.map(mapTitle),
    total: countRows[0]?.count || 0,
    limit: safeLimit,
    offset: safeOffset,
  };
}

async function getTitle(id) {
  const numeric = Number(id);
  if (!Number.isInteger(numeric) || numeric <= 0) return null;
  const rows = await query('SELECT * FROM titles WHERE id = $1', [numeric]);
  return mapTitle(rows[0]);
}

async function homepage() {
  const [total, genresRows, featured, popular, fresh] = await Promise.all([
    countTitles(),
    query(`SELECT genres FROM titles WHERE genres <> ''`),
    query('SELECT * FROM titles ORDER BY featured DESC, popularity DESC, created_at DESC LIMIT 5'),
    query('SELECT * FROM titles ORDER BY popularity DESC, created_at DESC LIMIT 24'),
    query('SELECT * FROM titles ORDER BY created_at DESC, id DESC LIMIT 12'),
  ]);
  const genreCounts = new Map();
  for (const row of genresRows) {
    for (const genre of String(row.genres || '').split(',')) {
      const g = genre.trim();
      if (!g) continue;
      genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
    }
  }
  const genres = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name]) => name);
  return {
    total,
    genres,
    featured: featured.map(mapTitle),
    popular: popular.map(mapTitle),
    fresh: fresh.map(mapTitle),
  };
}

module.exports = {
  sql,
  query,
  ensureSchema,
  getSettings,
  getPublicSettings,
  setSettings,
  countTitles,
  listTitles,
  getTitle,
  homepage,
  mapTitle,
  DEFAULT_SETTINGS,
};
