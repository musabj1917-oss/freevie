'use strict';

const { sendJson, sendOptions, readJson, getUrl } = require('../../../lib/http');
const { cleanCode, joinRoom, publicRoom, errorStatus } = require('../../../lib/rooms');
const { getSession } = require('../../../lib/auth');

const MEMBER_ID = /^(?:host|[A-Za-z0-9_-]{8,64})$/;

function cleanName(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 30);
}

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
    const name = cleanName(body.name);
    if (!MEMBER_ID.test(memberId)) return sendJson(res, 400, { error: 'Invalid viewer id.' });
    if (!name) return sendJson(res, 400, { error: 'Enter a display name.' });
    if (memberId === 'host' && !getSession(req).authenticated) {
      return sendJson(res, 403, { error: 'Host sign-in required to join as the host.' });
    }
    const room = await joinRoom(code, memberId, name);
    if (room?.error) return sendJson(res, errorStatus(room.code), { error: room.error, code: room.code });
    return sendJson(res, 200, { ok: true, room: publicRoom(room) });
  } catch (error) {
    console.error('room join failed:', error.message);
    return sendJson(res, 500, { error: 'Could not join this watch party.' });
  }
};
