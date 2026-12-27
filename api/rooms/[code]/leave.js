'use strict';

const { sendJson, sendOptions, readJson, getUrl } = require('../../../lib/http');
const { cleanCode, leaveRoom, publicRoom, errorStatus } = require('../../../lib/rooms');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  const parts = getUrl(req).pathname.split('/').filter(Boolean);
  const roomIndex = parts.indexOf('rooms');
  const code = cleanCode(req.query?.code || (roomIndex >= 0 ? parts[roomIndex + 1] : parts[parts.length - 1]) || '');
  if (!code) return sendJson(res, 400, { error: 'Room code is required.' });
  try {
    const body = await readJson(req);
    const memberId = String(body.memberId || '');
    if (!memberId) return sendJson(res, 400, { error: 'Viewer id is required.' });
    const room = await leaveRoom(code, memberId);
    if (room?.error) return sendJson(res, errorStatus(room.code), { error: room.error, code: room.code });
    return sendJson(res, 200, { ok: true, room: publicRoom(room) });
  } catch (error) {
    console.error('room leave failed:', error.message);
    return sendJson(res, 500, { error: 'Could not leave the watch party.' });
  }
};
