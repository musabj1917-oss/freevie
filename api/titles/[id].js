'use strict';

const { sendJson, sendOptions, getUrl } = require('../../lib/http');
const { getTitle } = require('../../lib/db');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  try {
    const parts = getUrl(req).pathname.split('/').filter(Boolean);
    const id = req.query?.id || parts[parts.length - 1];
    const title = await getTitle(id);
    if (!title) return sendJson(res, 404, { error: 'Title not found.' });
    return sendJson(res, 200, { ok: true, title });
  } catch (error) {
    console.error('title failed:', error.message);
    return sendJson(res, 500, { error: 'Could not load this title.' });
  }
};
