'use strict';

const { sendJson, sendOptions, readJson, setBaseHeaders } = require('../lib/http');
const { ensureSchema, query, countTitles, listTitles, getSettings } = require('../lib/db');
const { discoverMovies, autoAddMovies, bootstrapIfEmpty } = require('../lib/discovery');

const SERVER_INFO = { name: 'freevie', version: '1.0.0' };
const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOLS = [
  {
    name: 'discover_movies',
    description: 'Preview public-domain movies from the Internet Archive discovery pipeline without adding them. Returns candidate titles with playable MP4 streams.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 20, description: 'How many candidate titles to preview (default 8).' },
        page: { type: 'integer', minimum: 1, maximum: 6, description: 'Discovery result page to inspect (default 1).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'auto_add_movies',
    description: 'Automatically discover public-domain movies and add any new ones to the Freevie catalog. Deduplicates against existing titles.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Maximum number of new titles to add (default 12).' },
        page: { type: 'integer', minimum: 1, maximum: 6, description: 'Optional discovery page override.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'list_movies',
    description: 'List titles in the Freevie catalog with optional search, genre filter, sort, limit and offset. Auto-fills the catalog if it is empty.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search text matched against title, overview and genres.' },
        genre: { type: 'string', description: 'Filter by a genre name.' },
        sort: { type: 'string', enum: ['popular', 'recent', 'az', 'year'], description: 'Sort order (default popular).' },
        limit: { type: 'integer', minimum: 1, maximum: 60, description: 'Rows to return (default 20).' },
        offset: { type: 'integer', minimum: 0, description: 'Rows to skip (default 0).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'search_movies',
    description: 'Search the Freevie catalog by title, overview or genre.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search query (required).' },
        limit: { type: 'integer', minimum: 1, maximum: 40, description: 'Results to return (default 10).' },
      },
      required: ['q'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'catalog_stats',
    description: 'Return Freevie catalog statistics, configured public player settings, and recent auto-discovery runs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
];

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function toolResult(data, isError = false) {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

async function callTool(name, args = {}) {
  if (name === 'discover_movies') {
    await ensureSchema();
    const titles = await discoverMovies({
      limit: clampInt(args.limit, 8, 1, 20),
      page: clampInt(args.page, 1, 1, 6),
    });
    return {
      ok: true,
      count: titles.length,
      titles: titles.map((t) => ({
        external_id: t.external_id,
        title: t.title,
        year: t.year,
        genres: t.genres,
        overview: t.overview,
        stream_url: t.stream_url,
        poster_url: t.poster_url,
      })),
    };
  }
  if (name === 'auto_add_movies') {
    await ensureSchema();
    const result = await autoAddMovies({
      limit: clampInt(args.limit, 12, 1, 20),
      page: args.page === undefined ? undefined : clampInt(args.page, 1, 1, 6),
    });
    return { ok: true, ...result };
  }
  if (name === 'list_movies' || name === 'search_movies') {
    await ensureSchema();
    await bootstrapIfEmpty();
    const q = typeof args.q === 'string' ? args.q : '';
    if (name === 'search_movies' && !q.trim()) return toolResult('Search query q is required.', true);
    const result = await listTitles({
      q,
      genre: typeof args.genre === 'string' ? args.genre : '',
      sort: ['popular', 'recent', 'az', 'year'].includes(args.sort) ? args.sort : 'popular',
      limit: clampInt(args.limit, name === 'search_movies' ? 10 : 20, 1, name === 'search_movies' ? 40 : 60),
      offset: clampInt(args.offset, 0, 0, 100000),
    });
    return { ok: true, ...result };
  }
  if (name === 'catalog_stats') {
    await ensureSchema();
    await bootstrapIfEmpty();
    const [total, typeRows, runs, settings] = await Promise.all([
      countTitles(),
      query('SELECT type, COUNT(*)::int AS count FROM titles GROUP BY type'),
      query('SELECT id, source, added, scanned, errors, created_at FROM discovery_runs ORDER BY id DESC LIMIT 5'),
      getSettings(),
    ]);
    return {
      ok: true,
      total_titles: total,
      by_type: typeRows,
      discovery_page: Number(settings.discovery_page || 1),
      recent_discovery_runs: runs,
      site_name: settings.site_name,
      has_movie_embed_template: Boolean(settings.movie_embed_template),
      has_tv_embed_template: Boolean(settings.tv_embed_template),
    };
  }
  return toolResult(`Unknown tool: ${name}`, true);
}

async function handleMessage(message) {
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return rpcError(message?.id, -32600, 'Invalid Request');
  }
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const id = message.id;
  if (!hasId || id === null) {
    if (message.method.startsWith('notifications/')) return null;
  }
  const params = message.params && typeof message.params === 'object' ? message.params : {};

  if (message.method === 'initialize') {
    const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
    const protocolVersion = SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0];
    return rpcResult(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions: 'Freevie catalog and public-domain movie auto-discovery. Use auto_add_movies to ingest new titles, then list_movies/search_movies to browse them.',
    });
  }
  if (message.method === 'ping') return rpcResult(id, {});
  if (message.method === 'tools/list') return rpcResult(id, { tools: TOOLS });
  if (message.method === 'tools/call') {
    const name = params.name;
    if (typeof name !== 'string' || !TOOLS.some((tool) => tool.name === name)) {
      return rpcError(id, -32602, `Unknown tool: ${String(name || '')}`);
    }
    try {
      const data = await callTool(name, params.arguments && typeof params.arguments === 'object' ? params.arguments : {});
      return rpcResult(id, data && data.content ? data : toolResult(data));
    } catch (error) {
      console.error(`mcp tool ${name} failed:`, error.message);
      return rpcResult(id, toolResult(`${name} failed: ${error.message}`, true));
    }
  }
  return rpcError(id, -32601, `Method not found: ${message.method}`);
}

async function handleBody(body) {
  if (Array.isArray(body)) {
    if (!body.length) return { error: rpcError(null, -32600, 'Invalid Request') };
    const responses = (await Promise.all(body.map(handleMessage))).filter(Boolean);
    return { batch: responses };
  }
  return { single: await handleMessage(body) };
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendOptions(res);
  setBaseHeaders(res);
  if (req.method === 'GET') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return sendJson(res, 405, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Use POST for the Freevie MCP endpoint.' } });
  }
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  let body;
  try {
    body = await readJson(req);
  } catch {
    return sendJson(res, 400, rpcError(null, -32700, 'Parse error'));
  }
  try {
    const outcome = await handleBody(body);
    if (outcome.error) return sendJson(res, 200, outcome.error);
    if (outcome.single !== undefined) {
      if (outcome.single === null) {
        res.statusCode = 202;
        res.end();
        return;
      }
      return sendJson(res, 200, outcome.single);
    }
    if (outcome.batch) {
      if (!outcome.batch.length) {
        res.statusCode = 202;
        res.end();
        return;
      }
      return sendJson(res, 200, outcome.batch);
    }
    return sendJson(res, 200, rpcError(null, -32600, 'Invalid Request'));
  } catch (error) {
    console.error('mcp handler failed:', error.message);
    return sendJson(res, 500, rpcError(null, -32603, 'Internal error'));
  }
};
