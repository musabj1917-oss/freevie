'use strict';

const { sendJson, sendOptions, getQuery, readJson } = require('../../lib/http');
const { listTitles, getTitle, query, mapTitle } = require('../../lib/db');
const { bootstrapIfEmpty } = require('../../lib/discovery');
const { requireHost } = require('../../lib/auth');

const ID_PATTERN = /^[A-Za-z0-9._-]{1,120}$/;

function cleanUrl(value) {
  const url = String(value || '').trim();
  if (!url) return '';
  if (url.length > 2000) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

async function createTitle(req, res) {
  if (!requireHost(req, res)) return;
  const body = await readJson(req);
  const type = body.type === 'tv' ? 'tv' : 'movie';
  const externalId = String(body.external_id || '').trim();
  const title = String(body.title || '').trim();
  if (!ID_PATTERN.test(externalId)) {
    return sendJson(res, 400, { error: 'External ID is required: letters, numbers, dots, dashes or underscores (max 120).' });
  }
  if (!title || title.length > 160) return sendJson(res, 400, { error: 'Title is required (max 160 characters).' });
  const overview = String(body.overview || '').trim();
  if (overview.length > 2000) return sendJson(res, 400, { error: 'Overview is too long (max 2000).' });
  const genres = String(body.genres || '').trim().slice(0, 120);
  const posterUrl = cleanUrl(body.poster_url);
  const backdropUrl = cleanUrl(body.backdrop_url);
  const streamUrl = cleanUrl(body.stream_url);
  if (posterUrl === null || backdropUrl === null || streamUrl === null) {
    return sendJson(res, 400, { error: 'Image and stream URLs must be valid http(s) URLs.' });
  }
  let year = body.year === undefined || body.year === null || body.year === '' ? null : Number(body.year);
  if (year !== null && (!Number.isInteger(year) || year < 1870 || year > 2100)) {
    return sendJson(res, 400, { error: 'Year must be between 1870 and 2100.' });
  }
  const seasons = Math.min(100, Math.max(1, Number.parseInt(body.seasons, 10) || 1));
  const seasonEpisodes = String(body.season_episodes || '').trim().slice(0, 200);

  try {
    const rows = await query(
      `INSERT INTO titles (type, external_id, source, title, year, overview, poster_url, backdrop_url, rating, genres, seasons, season_episodes, stream_url, popularity, featured)
       VALUES ($1,$2,'custom',$3,$4,$5,$6,$7,NULL,$8,$9,$10,$11,0,FALSE)
       RETURNING *`,
      [type, externalId, title, year, overview, posterUrl, backdropUrl, genres, seasons, seasonEpisodes, streamUrl]
    );
    return sendJson(res, 201, { ok: true, title: mapTitle(rows[0]) });
  } catch (error) {
    if (error?.code === '23505') {
      return sendJson(res, 409, { error: 'A title with this type and external ID already exists.' });
    }
    throw error;
  }
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  try {
    if (req.method === 'POST') return await createTitle(req, res);
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
    const params = getQuery(req);
    const id = params.get('id');
    if (id) {
      const title = await getTitle(id);
      if (!title) return sendJson(res, 404, { error: 'Title not found.' });
      return sendJson(res, 200, { ok: true, title });
    }
    await bootstrapIfEmpty();
    const result = await listTitles({
      q: params.get('q') || '',
      genre: params.get('genre') || '',
      sort: params.get('sort') || 'popular',
      limit: params.get('limit') || 30,
      offset: params.get('offset') || 0,
    });
    return sendJson(res, 200, { ok: true, ...result });
  } catch (error) {
    console.error('titles failed:', error.message);
    return sendJson(res, 500, { error: 'Could not process the title request.' });
  }
};
