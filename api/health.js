'use strict';

const { sendJson, sendOptions } = require('../lib/http');
const { query, countTitles } = require('../lib/db');
const { getRedis } = require('../lib/rooms');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  const checks = { db: false, redis: false };
  let titles = 0;
  try {
    await query('SELECT 1 AS ok');
    checks.db = true;
    titles = await countTitles();
  } catch {
    checks.db = false;
  }
  try {
    const pong = await getRedis().ping();
    checks.redis = pong === 'PONG' || Boolean(pong);
  } catch {
    checks.redis = false;
  }
  const ok = checks.db && checks.redis;
  return sendJson(res, ok ? 200 : 503, {
    ok,
    service: 'freevie',
    checks,
    titles,
    time: new Date().toISOString(),
  });
};
