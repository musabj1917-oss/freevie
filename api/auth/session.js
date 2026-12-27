'use strict';

const { sendJson, sendOptions } = require('../../lib/http');
const { getSession, hostAvailable } = require('../../lib/auth');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  const session = getSession(req);
  return sendJson(res, 200, {
    ok: true,
    authenticated: session.authenticated,
    role: session.role || null,
    expiresAt: session.expiresAt || null,
    hostConfigured: hostAvailable(),
  });
};
