'use strict';

const crypto = require('node:crypto');
const { Redis } = require('@upstash/redis');

const ROOM_TTL_SECONDS = 60 * 60 * 6;
const PRESENCE_TTL_SECONDS = 15;
const MAX_MEMBERS = 20;

let redis = null;

function getRedis() {
  if (!redis) {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error('Upstash Redis is not configured');
    redis = new Redis({ url, token });
  }
  return redis;
}

function roomKey(code) {
  return `freevie:room:${String(code).toUpperCase()}`;
}

function cleanCode(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

const PRUNE_LUA = `
local function prune(room, now, ttl)
  local out = {}
  for _, m in ipairs(room.members or {}) do
    if m.isHost or (tonumber(m.lastSeen or 0) >= now - ttl * 1000) then
      table.insert(out, m)
    end
  end
  room.members = out
end
`;

const TOUCH_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local room = cjson.decode(raw)
local memberId = ARGV[1]
local now = tonumber(ARGV[2])
local ttl = tonumber(ARGV[3])
${PRUNE_LUA}
prune(room, now, ttl)
if memberId ~= '' then
  for _, m in ipairs(room.members) do
    if m.id == memberId then m.lastSeen = now end
  end
end
redis.call('SET', KEYS[1], cjson.encode(room), 'EX', tonumber(ARGV[4]))
return cjson.encode(room)
`;

const JOIN_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return cjson.encode({ error = 'Room not found.', code = 'NOT_FOUND' }) end
local room = cjson.decode(raw)
local memberId = ARGV[1]
local name = ARGV[2]
local now = tonumber(ARGV[3])
local ttl = tonumber(ARGV[4])
local cap = tonumber(ARGV[5])
${PRUNE_LUA}
prune(room, now, ttl)
if room.status == 'ended' then
  return cjson.encode({ error = 'This watch party has ended.', code = 'ENDED' })
end
local found = nil
for _, m in ipairs(room.members) do
  if m.id == memberId then found = m end
end
local known = false
for _, id in ipairs(room.everMembers or {}) do
  if id == memberId then known = true end
end
if not found then
  if room.status == 'live' and not known then
    return cjson.encode({ error = 'This watch party has already started. Ask the host to start a new room.', code = 'STARTED' })
  end
  if #room.members >= cap then
    return cjson.encode({ error = 'This watch party is full (' .. tostring(cap) .. ' people max).', code = 'FULL' })
  end
  local isHost = (memberId == room.hostId)
  table.insert(room.members, { id = memberId, name = name, isHost = isHost, ready = isHost or room.status ~= 'lobby', lastSeen = now })
  if not known then table.insert(room.everMembers, memberId) end
else
  found.lastSeen = now
  if name ~= '' and not found.isHost then found.name = name end
end
redis.call('SET', KEYS[1], cjson.encode(room), 'EX', tonumber(ARGV[6]))
return cjson.encode(room)
`;

const LEAVE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return cjson.encode({ error = 'Room not found.', code = 'NOT_FOUND' }) end
local room = cjson.decode(raw)
local memberId = ARGV[1]
if memberId == room.hostId then
  return cjson.encode({ error = 'The host cannot leave. End the room instead.', code = 'HOST' })
end
local out = {}
for _, m in ipairs(room.members or {}) do
  if m.id ~= memberId then table.insert(out, m) end
end
room.members = out
redis.call('SET', KEYS[1], cjson.encode(room), 'EX', tonumber(ARGV[2]))
return cjson.encode(room)
`;

const ACTION_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return cjson.encode({ error = 'Room not found.', code = 'NOT_FOUND' }) end
local room = cjson.decode(raw)
local memberId = ARGV[1]
local action = ARGV[2]
local now = tonumber(ARGV[3])
local value = ARGV[4]
local ttl = tonumber(ARGV[5])
${PRUNE_LUA}
prune(room, now, ttl)
local actor = nil
for _, m in ipairs(room.members) do
  if m.id == memberId then actor = m end
end
if not actor then
  if action ~= 'ready' and memberId == room.hostId then
    actor = { id = memberId, name = room.hostName, isHost = true, ready = true, lastSeen = now }
    table.insert(room.members, actor)
  else
    return cjson.encode({ error = 'You are not in this room.', code = 'NOT_MEMBER' })
  end
end
actor.lastSeen = now

if action == 'ready' then
  if room.status == 'lobby' then actor.ready = (value == '1') end
  redis.call('SET', KEYS[1], cjson.encode(room), 'EX', tonumber(ARGV[6]))
  return cjson.encode(room)
end

if memberId ~= room.hostId then
  return cjson.encode({ error = 'Only the host can control playback.', code = 'FORBIDDEN' })
end
if room.status == 'ended' and action ~= 'end' then
  return cjson.encode({ error = 'This watch party has ended.', code = 'ENDED' })
end

local pb = room.playback
local function currentPosition()
  local pos = tonumber(pb.basePositionMs or 0)
  if pb.playing and tonumber(pb.startedAt or 0) > 0 then
    pos = pos + (now - tonumber(pb.startedAt))
  end
  if pos < 0 then pos = 0 end
  return pos
end

if action == 'start' then
  if room.status ~= 'lobby' then
    return cjson.encode({ error = 'The party has already started.', code = 'BAD_STATE' })
  end
  for _, m in ipairs(room.members) do
    if not m.ready then
      return cjson.encode({ error = 'Everyone must tap Ready before the host starts.', code = 'NOT_READY' })
    end
  end
  room.status = 'live'
  pb.kind = pb.kind
  pb.playing = true
  pb.basePositionMs = 0
  pb.startedAt = now
  pb.epoch = tonumber(pb.epoch or 0) + 1
  pb.updatedAt = now
elseif action == 'pause' then
  if room.status ~= 'live' then return cjson.encode({ error = 'The party is not live.', code = 'BAD_STATE' }) end
  if pb.kind == 'embed' then return cjson.encode({ error = 'Embed rooms only support start, resync and end.', code = 'EMBED_ONLY' }) end
  local pos = currentPosition()
  if value ~= '' then pos = tonumber(value) or pos end
  pb.playing = false
  pb.basePositionMs = pos
  pb.startedAt = 0
  pb.epoch = tonumber(pb.epoch or 0) + 1
  pb.updatedAt = now
elseif action == 'resume' then
  if room.status ~= 'live' then return cjson.encode({ error = 'The party is not live.', code = 'BAD_STATE' }) end
  if pb.kind == 'embed' then return cjson.encode({ error = 'Embed rooms only support start, resync and end.', code = 'EMBED_ONLY' }) end
  if not pb.playing then
    local pos = tonumber(value or pb.basePositionMs or 0)
    if pos < 0 then pos = 0 end
    pb.playing = true
    pb.basePositionMs = pos
    pb.startedAt = now
    pb.epoch = tonumber(pb.epoch or 0) + 1
    pb.updatedAt = now
  end
elseif action == 'seek' then
  if room.status ~= 'live' then return cjson.encode({ error = 'The party is not live.', code = 'BAD_STATE' }) end
  if pb.kind == 'embed' then return cjson.encode({ error = 'Embed rooms only support start, resync and end.', code = 'EMBED_ONLY' }) end
  local pos = tonumber(value) or 0
  if pos < 0 then pos = 0 end
  pb.basePositionMs = pos
  if pb.playing then pb.startedAt = now else pb.startedAt = 0 end
  pb.epoch = tonumber(pb.epoch or 0) + 1
  pb.updatedAt = now
elseif action == 'resync' then
  if room.status ~= 'live' then return cjson.encode({ error = 'The party is not live.', code = 'BAD_STATE' }) end
  if pb.kind == 'embed' then
    pb.playing = true
    pb.basePositionMs = 0
    pb.startedAt = now
  else
    local pos = tonumber(value or currentPosition()) or 0
    if pos < 0 then pos = 0 end
    pb.basePositionMs = pos
    pb.playing = true
    pb.startedAt = now
  end
  pb.epoch = tonumber(pb.epoch or 0) + 1
  pb.updatedAt = now
elseif action == 'end' then
  local pos = currentPosition()
  room.status = 'ended'
  pb.playing = false
  pb.basePositionMs = pos
  pb.startedAt = 0
  pb.epoch = tonumber(pb.epoch or 0) + 1
  pb.updatedAt = now
else
  return cjson.encode({ error = 'Unknown action.', code = 'BAD_ACTION' })
end

redis.call('SET', KEYS[1], cjson.encode(room), 'EX', tonumber(ARGV[6]))
return cjson.encode(room)
`;

function parseEvalResult(result) {
  if (!result) return null;
  if (typeof result === 'string') {
    try { return JSON.parse(result); } catch { return null; }
  }
  if (typeof result === 'object') return result;
  return null;
}

function publicRoom(room) {
  if (!room) return null;
  const copy = { ...room };
  delete copy.everMembers;
  if (Array.isArray(copy.members)) {
    copy.members = copy.members.map((m) => ({
      id: m.id,
      name: m.name,
      isHost: Boolean(m.isHost),
      ready: Boolean(m.ready),
      lastSeen: m.lastSeen,
    }));
  }
  return { ...copy, maxMembers: MAX_MEMBERS, presenceTtlSeconds: PRESENCE_TTL_SECONDS, serverNow: Date.now() };
}

function errorStatus(code) {
  switch (code) {
    case 'NOT_FOUND':
      return 404;
    case 'ENDED':
      return 410;
    case 'FULL':
      return 409;
    case 'STARTED':
      return 409;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_MEMBER':
      return 403;
    case 'NOT_READY':
      return 409;
    case 'EMBED_ONLY':
      return 400;
    case 'BAD_STATE':
      return 409;
    case 'BAD_ACTION':
      return 400;
    case 'HOST':
      return 400;
    default:
      return 400;
  }
}

function buildInitialRoom(code, title, hostName) {
  const now = Date.now();
  const name = String(hostName || 'Host').trim().slice(0, 30) || 'Host';
  return {
    code,
    createdAt: now,
    hostId: 'host',
    hostName: name,
    status: 'lobby',
    title: {
      id: title.id,
      type: title.type,
      external_id: title.external_id,
      title: title.title,
      year: title.year,
      poster_url: title.poster_url,
      backdrop_url: title.backdrop_url,
      stream_url: title.stream_url,
      genres: title.genres,
    },
    playback: {
      kind: title.stream_url ? 'video' : 'embed',
      playing: false,
      basePositionMs: 0,
      startedAt: 0,
      epoch: 0,
      updatedAt: now,
    },
    members: [{ id: 'host', name, isHost: true, ready: true, lastSeen: now }],
    everMembers: ['host'],
  };
}

async function createRoom(title, hostName) {
  const client = getRedis();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = makeCode();
    const room = buildInitialRoom(code, title, hostName);
    const result = await client.set(roomKey(code), JSON.stringify(room), { nx: true, ex: ROOM_TTL_SECONDS });
    if (result === 'OK') return { room: publicRoom(room), code };
  }
  throw new Error('Could not allocate a room code. Try again.');
}

async function touchRoom(code, memberId) {
  const key = roomKey(code);
  if (!key) return null;
  const result = await getRedis().eval(
    TOUCH_SCRIPT,
    [key],
    [String(memberId || ''), String(Date.now()), String(PRESENCE_TTL_SECONDS), String(ROOM_TTL_SECONDS)]
  );
  return parseEvalResult(result);
}

async function joinRoom(code, memberId, name) {
  const result = await getRedis().eval(
    JOIN_SCRIPT,
    [roomKey(code)],
    [
      String(memberId || ''),
      String(name || '').trim().slice(0, 30),
      String(Date.now()),
      String(PRESENCE_TTL_SECONDS),
      String(MAX_MEMBERS),
      String(ROOM_TTL_SECONDS),
    ]
  );
  return parseEvalResult(result);
}

async function leaveRoom(code, memberId) {
  const result = await getRedis().eval(
    LEAVE_SCRIPT,
    [roomKey(code)],
    [String(memberId || ''), String(ROOM_TTL_SECONDS)]
  );
  return parseEvalResult(result);
}

async function roomAction(code, memberId, action, value = '') {
  const result = await getRedis().eval(
    ACTION_SCRIPT,
    [roomKey(code)],
    [String(memberId || ''), String(action || ''), String(Date.now()), String(value ?? ''), String(PRESENCE_TTL_SECONDS), String(ROOM_TTL_SECONDS)]
  );
  return parseEvalResult(result);
}

module.exports = {
  MAX_MEMBERS,
  ROOM_TTL_SECONDS,
  PRESENCE_TTL_SECONDS,
  cleanCode,
  publicRoom,
  errorStatus,
  createRoom,
  touchRoom,
  joinRoom,
  leaveRoom,
  roomAction,
  getRedis,
  roomKey,
};
