'use strict';

const crypto = require('node:crypto');
const { sendJson, sendOptions } = require('../../lib/http');
const { ensureSchema } = require('../../lib/db');
const { autoAddMovies } = require('../../lib/discovery');

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  const configured = process.env.CRON_SECRET;
  if (!configured) return sendJson(res, 503, { error: 'CRON_SECRET is not configured.' });
  const header = String(req.headers.authorization || '');
  const token = header.replace(/^Bearer\s+/i, '');
  if (!safeEqual(token, configured)) return sendJson(res, 401, { error: 'Unauthorized.' });
  try {
    await ensureSchema();
    const result = await autoAddMovies({ limit: 12 });
    return sendJson(res, 200, { ok: true, ...result, ranAt: new Date().toISOString() });
  } catch (error) {
    console.error('cron discover failed:', error.message);
    return sendJson(res, 502, { error: 'Cron discovery failed.' });
  }
};
