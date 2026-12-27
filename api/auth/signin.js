'use strict';

const { sendJson, sendOptions, readJson } = require('../../lib/http');
const { checkPassword, signToken, hostAvailable, tooManyAttempts, resetAttempts } = require('../../lib/auth');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  if (!hostAvailable()) {
    return sendJson(res, 503, { error: 'Host sign-in is not configured on this deployment.' });
  }
  if (tooManyAttempts(req)) {
    return sendJson(res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
  }
  try {
    const body = await readJson(req);
    if (!checkPassword(body.password)) {
      return sendJson(res, 401, { error: 'Incorrect password.' });
    }
    resetAttempts(req);
    const { token, expiresAt } = signToken();
    return sendJson(res, 200, { ok: true, token, expiresAt, role: 'host' });
  } catch (error) {
    console.error('signin failed:', error.message);
    return sendJson(res, 500, { error: 'Could not sign in right now.' });
  }
};
