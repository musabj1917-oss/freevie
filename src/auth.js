'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const SECRET_FILE = path.join(DATA_DIR, 'session.secret');
const COOKIE_NAME = 'fv_admin';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function loadSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing) return existing;
  } catch {
    /* no secret yet */
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  return generated;
}

const secret = loadSecret();

function sign(value) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function createToken() {
  const expires = String(Date.now() + MAX_AGE_MS);
  return `${expires}.${sign(expires)}`;
}

function verifyToken(token) {
  if (!token) return false;
  const [expires, signature] = String(token).split('.');
  if (!expires || !signature) return false;
  const expected = sign(expires);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  return Number(expires) > Date.now();
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    const raw = part.slice(index + 1).trim();
    try {
      cookies[key] = decodeURIComponent(raw);
    } catch {
      cookies[key] = raw;
    }
  }
  return cookies;
}

function getAdminPassword() {
  return process.env.ADMIN_PASSWORD || 'admin123';
}

function usesDefaultPassword() {
  return !process.env.ADMIN_PASSWORD;
}

function checkPassword(input) {
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(getAdminPassword()).digest();
  return crypto.timingSafeEqual(a, b);
}

function loadAdmin(req, res, next) {
  const cookies = parseCookies(req);
  req.isAdmin = verifyToken(cookies[COOKIE_NAME]);
  res.locals.isAdmin = req.isAdmin;
  next();
}

function requireAdmin(req, res, next) {
  if (req.isAdmin) return next();
  const nextPath = req.originalUrl && req.originalUrl.startsWith('/admin') ? req.originalUrl : '/admin';
  return res.redirect('/admin/login?next=' + encodeURIComponent(nextPath));
}

function setSessionCookie(req, res) {
  res.cookie(COOKIE_NAME, createToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === '1' || Boolean(req && req.secure),
    maxAge: MAX_AGE_MS,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

module.exports = {
  COOKIE_NAME,
  loadAdmin,
  requireAdmin,
  checkPassword,
  usesDefaultPassword,
  setSessionCookie,
  clearSessionCookie,
};
