'use strict';

const { sendJson, sendOptions, readJson } = require('../lib/http');
const { getPublicSettings, setSettings, getSettings } = require('../lib/db');
const { requireHost, hostAvailable } = require('../lib/auth');

const LIMITS = {
  site_name: 80,
  site_tagline: 140,
  movie_embed_template: 1000,
  tv_embed_template: 1000,
  embed_query: 200,
};

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method === 'GET') {
    try {
      return sendJson(res, 200, { ok: true, settings: await getPublicSettings(), hostConfigured: hostAvailable() });
    } catch (error) {
      console.error('settings read failed:', error.message);
      return sendJson(res, 500, { error: 'Could not load settings.' });
    }
  }
  if (req.method !== 'PUT' && req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  if (!requireHost(req, res)) return;
  try {
    const body = await readJson(req);
    const updates = {};
    for (const [key, max] of Object.entries(LIMITS)) {
      if (body[key] === undefined) continue;
      if (typeof body[key] !== 'string') {
        return sendJson(res, 400, { error: `${key} must be a string.` });
      }
      let value = body[key].trim();
      if (value.length > max) return sendJson(res, 400, { error: `${key} is too long (max ${max}).` });
      if (key === 'embed_query') value = value.replace(/^\?/, '');
      updates[key] = value;
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'site_name') && !updates.site_name) {
      return sendJson(res, 400, { error: 'Site name is required.' });
    }
    await setSettings(updates);
    const current = await getSettings();
    return sendJson(res, 200, { ok: true, settings: await getPublicSettings(), saved: Object.keys(updates), hasTvTemplate: Boolean(current.tv_embed_template) });
  } catch (error) {
    console.error('settings write failed:', error.message);
    return sendJson(res, 500, { error: 'Could not save settings.' });
  }
};
