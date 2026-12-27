'use strict';

const { sendJson, sendOptions, readJson } = require('../../lib/http');
const { getTitle, getSettings } = require('../../lib/db');
const { requireHost } = require('../../lib/auth');
const { createRoom } = require('../../lib/rooms');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  if (!requireHost(req, res)) return;
  try {
    const body = await readJson(req);
    const title = await getTitle(body.titleId ?? body.title_id);
    if (!title) return sendJson(res, 404, { error: 'Title not found.' });
    const settings = await getSettings();
    const hasEmbed = title.type === 'tv' ? Boolean(settings.tv_embed_template) : Boolean(settings.movie_embed_template);
    if (!title.stream_url && !hasEmbed) {
      return sendJson(res, 400, { error: 'This title has no playable source yet. Add an embed template or pick a title with a stream.' });
    }
    const hostName = typeof body.name === 'string' ? body.name.trim().slice(0, 30) || 'Host' : 'Host';
    const { room, code } = await createRoom(title, hostName);
    return sendJson(res, 201, { ok: true, code, room, title });
  } catch (error) {
    console.error('room create failed:', error.message);
    return sendJson(res, 500, { error: 'Could not create the watch party.' });
  }
};
