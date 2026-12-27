'use strict';

const { sendJson, sendOptions, readJson, getUrl, getQuery } = require('../../lib/http');
const {
  cleanCode,
  touchRoom,
  joinRoom,
  leaveRoom,
  roomAction,
  publicRoom,
  errorStatus,
} = require('../../lib/rooms');
const { getSession, requireHost } = require('../../lib/auth');

const MEMBER_ID = /^(?:host|[A-Za-z0-9_-]{8,64})$/;
const ACTIONS = new Set(['ready', 'start', 'pause', 'resume', 'seek', 'resync', 'end']);

function cleanName(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 30);
}

function roomCode(req) {
  const parts = getUrl(req).pathname.split('/').filter(Boolean);
  const roomIndex = parts.indexOf('rooms');
  return cleanCode(req.query?.code || (roomIndex >= 0 ? parts[roomIndex + 1] : parts[parts.length - 1]) || '');
}

async function handleJoin(req, res, code, body) {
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
}

async function handleAction(req, res, code, body) {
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
}

async function handleLeave(req, res, code, body) {
  const memberId = String(body.memberId || '');
  if (!memberId) return sendJson(res, 400, { error: 'Viewer id is required.' });
  const room = await leaveRoom(code, memberId);
  if (room?.error) return sendJson(res, errorStatus(room.code), { error: room.error, code: room.code });
  return sendJson(res, 200, { ok: true, room: publicRoom(room) });
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  const code = roomCode(req);
  if (!code) return sendJson(res, 400, { error: 'Room code is required.' });

  try {
    if (req.method === 'GET') {
      const params = getQuery(req);
      const memberId = String(params.get('memberId') || '').slice(0, 64);
      const room = await touchRoom(code, memberId);
      if (!room) return sendJson(res, 404, { error: 'Room not found. It may have expired.', code: 'NOT_FOUND' });
      return sendJson(res, 200, { ok: true, room: publicRoom(room) });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
    const body = await readJson(req);
    if (body.action !== undefined) return await handleAction(req, res, code, body);
    if (body.name !== undefined) return await handleJoin(req, res, code, body);
    return await handleLeave(req, res, code, body);
  } catch (error) {
    console.error('room request failed:', error.message);
    return sendJson(res, 500, { error: 'Could not update the watch party.' });
  }
};
