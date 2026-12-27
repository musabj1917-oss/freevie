'use strict';

const { sendJson, sendOptions, readJson } = require('../lib/http');
const { ensureSchema } = require('../lib/db');
const { autoAddMovies } = require('../lib/discovery');
const { requireHost } = require('../lib/auth');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  if (!requireHost(req, res)) return;
  try {
    const body = await readJson(req);
    await ensureSchema();
    const limit = body.limit === undefined ? 12 : body.limit;
    const page = body.page === undefined ? undefined : body.page;
    const result = await autoAddMovies({ limit, page });
    return sendJson(res, 200, { ok: true, ...result });
  } catch (error) {
    console.error('discover failed:', error.message);
    return sendJson(res, 502, { error: 'Discovery could not reach the movie source. Try again in a moment.' });
  }
};
