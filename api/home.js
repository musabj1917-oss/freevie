'use strict';

const { sendJson, sendOptions } = require('../lib/http');
const { homepage, getPublicSettings } = require('../lib/db');
const { bootstrapIfEmpty } = require('../lib/discovery');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  try {
    await bootstrapIfEmpty();
    const [home, settings] = await Promise.all([homepage(), getPublicSettings()]);
    return sendJson(res, 200, { ok: true, ...home, settings });
  } catch (error) {
    console.error('home failed:', error.message);
    return sendJson(res, 500, { error: 'Could not load the catalog.' });
  }
};
