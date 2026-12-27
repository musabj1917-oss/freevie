'use strict';

const { sendJson, sendOptions, getQuery, getUrl } = require('../../../lib/http');
const { cleanCode, touchRoom, publicRoom } = require('../../../lib/rooms');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  const parts = getUrl(req).pathname.split('/').filter(Boolean);
  const roomIndex = parts.indexOf('rooms');
  const code = cleanCode(req.query?.code || (roomIndex >= 0 ? parts[roomIndex + 1] : parts[parts.length - 1]) || '');
  if (!code) return sendJson(res, 400, { error: 'Room code is required.' });
  try {
    const params = getQuery(req);
    const memberId = String(params.get('memberId') || '').slice(0, 64);
    const room = await touchRoom(code, memberId);
    if (!room) return sendJson(res, 404, { error: 'Room not found. It may have expired.', code: 'NOT_FOUND' });
    return sendJson(res, 200, { ok: true, room: publicRoom(room) });
  } catch (error) {
    console.error('room read failed:', error.message);
    return sendJson(res, 500, { error: 'Could not read this watch party.' });
  }
};
