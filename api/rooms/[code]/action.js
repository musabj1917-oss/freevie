'use strict';

const { sendJson, sendOptions, readJson, getUrl } = require('../../../lib/http');
const { cleanCode, roomAction, publicRoom, errorStatus } = require('../../../lib/rooms');
const { getSession, requireHost } = require('../../../lib/auth');

const ACTIONS = new Set(['ready', 'start', 'pause', 'resume', 'seek', 'resync', 'end']);

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  const parts = getUrl(req).pathname.split('/').filter(Boolean);
  const roomIndex = parts.indexOf('rooms');
  const code = cleanCode(req.query?.code || (roomIndex >= 0 ? parts[roomIndex + 1] : parts[parts.length - 1]) || '');
  if (!code) return sendJson(res, 400, { error: 'Room code is required.' });
  try {
    const body = await readJson(req);
    const action = String(body.action || '');
    if (!ACTIONS.has(action)) return sendJson(res, 400, { error: 'Unknown room action.' });

    let memberId = String(body.memberId || '');
    let value = body.value === undefined || body.value === null ? '' : String(body.value);

    if (action === 'ready') {
      if (!memberId) return sendJson(res, 400, { error: 'Viewer id is required.' });
      if (memberId === 'host' && !getSession(req).authenticated) {
        return sendJson(res, 403, { error: 'Host sign-in required.' });
      }
      value = body.ready === false || value === '0' || value === 'false' ? '0' : '1';
    } else {
      if (!requireHost(req, res)) return;
      memberId = 'host';
      if (action === 'seek' || (action === 'resume' && value !== '') || (action === 'pause' && value !== '')) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric < 0) return sendJson(res, 400, { error: 'Invalid playback position.' });
        value = String(Math.round(numeric));
      }
    }

    const room = await roomAction(code, memberId, action, value);
    if (room?.error) return sendJson(res, errorStatus(room.code), { error: room.error, code: room.code });
    return sendJson(res, 200, { ok: true, room: publicRoom(room) });
  } catch (error) {
    console.error('room action failed:', error.message);
    return sendJson(res, 500, { error: 'Could not update the watch party.' });
  }
};
