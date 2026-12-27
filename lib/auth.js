'use strict';

const crypto = require('node:crypto');
const { clientIp, sendJson } = require('./http');

const COOKIE_NAME = 'fv_admin';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7;
const attempts = new Map();

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function fromB64url(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function secret() {
  return process.env.SESSION_SECRET || '';
}

function signToken(subject = 'host', role = 'host') {
  const key = secret();
  if (!key) throw new Error('SESSION_SECRET is not configured');
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: subject, role, iat: now, exp: now + TOKEN_TTL_SECONDS };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', key).update(body).digest('base64url');
  return { token: `${body}.${sig}`, expiresAt: payload.exp * 1000 };
}

function verifyToken(token) {
  const key = secret();
  if (!key || !token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac('sha256', key).update(parts[0]).digest();
  let provided;
  try { provided = Buffer.from(parts[1], 'base64url'); } catch { return null; }
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
  try {
    const payload = JSON.parse(fromB64url(parts[0]));
    if (!payload || payload.role !== 'host' || payload.sub !== 'host') return null;
    if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function checkPassword(candidate) {
  const configured = process.env.ADMIN_PASSWORD || '';
  if (!configured || typeof candidate !== 'string' || candidate.length === 0) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

function bearerToken(req) {
  const header = req.headers.authorization || req.headers.Authorization;
  if (typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function getSession(req) {
  const payload = verifyToken(bearerToken(req));
  return payload ? { authenticated: true, role: payload.role, expiresAt: payload.exp * 1000 } : { authenticated: false };
}

function requireHost(req, res) {
  const session = getSession(req);
  if (!session.authenticated) {
    sendJson(res, 401, { error: 'Host sign-in required.' });
    return null;
  }
  return session;
}

function tooManyAttempts(req) {
  const ip = clientIp(req) || 'unknown';
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 12;
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > maxAttempts;
}

function resetAttempts(req) {
  attempts.delete(clientIp(req) || 'unknown');
}

function hostAvailable() {
  return Boolean(process.env.ADMIN_PASSWORD) && Boolean(process.env.SESSION_SECRET);
}

module.exports = {
  COOKIE_NAME,
  signToken,
  verifyToken,
  checkPassword,
  bearerToken,
  getSession,
  requireHost,
  tooManyAttempts,
  resetAttempts,
  hostAvailable,
};
