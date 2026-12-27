'use strict';

const path = require('node:path');
const express = require('express');

const db = require('./src/db');
const { seedIfEmpty } = require('./src/seed');
const { buildEmbedUrl, validateEmbedTemplate, isHttpUrl, getTvTemplate } = require('./src/player');
const auth = require('./src/auth');
const tmdb = require('./src/tmdb');

seedIfEmpty();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const isProduction = process.env.NODE_ENV === 'production';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: https: http:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src https: http:; connect-src 'self'; base-uri 'self'; form-action 'self'"
  );
  next();
});

app.use(express.static(path.join(__dirname, 'public'), { maxAge: isProduction ? '7d' : 0 }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

function sanitizeAccent(value) {
  const color = String(value || '').trim();
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color) ? color : '#ffffff';
}

function episodeCounts(title) {
  const seasons = Math.max(1, Number(title && title.seasons) || 1);
  const raw = String((title && title.season_episodes) || '')
    .split(',')
    .map((part) => parseInt(part.trim(), 10))
    .filter((count) => Number.isFinite(count) && count > 0);
  return Array.from({ length: seasons }, (_, index) => {
    const value = raw[index] || raw[raw.length - 1] || 12;
    return Math.min(999, Math.max(1, value));
  });
}

function hashHue(text) {
  let hash = 0;
  for (const ch of String(text || 'film')) {
    hash = (hash * 31 + ch.codePointAt(0)) % 360;
  }
  return hash;
}

function initials(text) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join('').toUpperCase();
  return (Array.from(words[0])[0] + Array.from(words[words.length - 1])[0]).toUpperCase();
}

function posterStyle(title) {
  const hash = hashHue(title && title.title);
  const top = 12 + (hash % 9);
  const bottom = 30 + (hash % 16);
  return `background: linear-gradient(150deg, hsl(0 0% ${top}%), hsl(0 0% ${bottom}%));`;
}

function excerpt(text, length) {
  const value = String(text || '');
  if (value.length <= length) return value;
  return value.slice(0, Math.max(0, length - 1)).trimEnd() + '…';
}

function makeQueryBuilder(req) {
  return (overrides = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query || {})) {
      if (typeof value === 'string' && value !== '') params.set(key, value);
    }
    for (const [key, value] of Object.entries(overrides)) {
      if (value === null || value === undefined || value === '') params.delete(key);
      else params.set(key, String(value));
    }
    const queryString = params.toString();
    return queryString ? '?' + queryString : '';
  };
}

function makeFlash(query) {
  const flash = {
    saved: query.saved === '1',
    deleted: query.deleted === '1',
    imported: query.imported === '1',
    error: '',
  };
  if (typeof query.error === 'string' && query.error) {
    flash.error = query.error === '1' ? 'Invalid details. Please try again.' : query.error.slice(0, 400);
  }
  return flash;
}

function getParam(value) {
  return typeof value === 'string' ? value : '';
}

function positiveInt(value, fallback = 1) {
  const parsed = parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;

function loginBlocked(ip) {
  const entry = loginAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(ip);
    return false;
  }
  return entry.count >= LOGIN_MAX_ATTEMPTS;
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}

app.use(auth.loadAdmin);

app.use((req, res, next) => {
  const settings = db.getAllSettings();
  res.locals.settings = settings;
  res.locals.siteName = settings.site_name;
  res.locals.tagline = settings.site_tagline;
  res.locals.accent = sanitizeAccent(settings.accent);
  res.locals.currentPath = req.path;
  res.locals.pageTitle = '';
  res.locals.bodyClass = '';
  res.locals.searchValue = getParam(req.query.q).slice(0, 100);
  res.locals.query = req.query || {};
  res.locals.flash = makeFlash(req.query || {});
  res.locals.buildQuery = makeQueryBuilder(req);
  res.locals.watchBase = (title) =>
    title.type === 'tv' ? `/watch/tv/${title.id}/1/1` : `/watch/movie/${title.id}`;
  res.locals.posterStyle = posterStyle;
  res.locals.initials = initials;
  res.locals.excerpt = excerpt;
  res.locals.ratingText = (title) =>
    title && title.rating !== null && title.rating !== undefined ? Number(title.rating).toFixed(1) : '—';
  res.locals.yearText = (title) => (title && title.year ? String(title.year) : '—');
  res.locals.typeLabel = (type) => (type === 'tv' ? 'TV Series' : 'Movie');
  res.locals.genreList = (title) =>
    String((title && title.genres) || '')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
  res.locals.range = (count) =>
    Array.from({ length: Math.max(0, Math.min(200, Number(count) || 0)) }, (_, i) => i + 1);
  res.locals.episodeCounts = episodeCounts;
  next();
});

app.get('/healthz', (req, res) => {
  res.json({ status: 'ok', uptime: Math.round(process.uptime()) });
});

app.get('/', (req, res) => {
  const featured = db.listTitles({ featured: true, sort: 'rating', limit: 6 }).items;
  const hero = featured[0] || db.listTitles({ sort: 'rating', limit: 1 }).items[0] || null;
  const movies = db.listTitles({ type: 'movie', sort: 'rating', limit: 12 }).items;
  const shows = db.listTitles({ type: 'tv', sort: 'rating', limit: 12 }).items;
  res.render('index', {
    pageTitle: '',
    hero,
    movies,
    shows,
  });
});

app.get('/browse', (req, res) => {
  const q = getParam(req.query.q).trim().slice(0, 100);
  const type = ['movie', 'tv'].includes(req.query.type) ? req.query.type : 'all';
  const sort = ['rating', 'newest', 'title', 'year'].includes(req.query.sort) ? req.query.sort : 'rating';
  const genre = getParam(req.query.genre).trim().slice(0, 40);
  const page = positiveInt(req.query.page, 1);
  const perPage = 18;

  const { items, total } = db.listTitles({
    q,
    type: type === 'all' ? null : type,
    genre,
    sort,
    limit: perPage,
    offset: (page - 1) * perPage,
  });
  const pages = Math.max(1, Math.ceil(total / perPage));

  let heading = 'Browse everything';
  if (q) heading = '';
  else if (type === 'movie') heading = 'Movies';
  else if (type === 'tv') heading = 'TV Shows';
  else if (genre) heading = genre;

  res.render('browse', {
    pageTitle: q ? `Search: ${q}` : heading,
    items,
    total,
    page,
    pages,
    q,
    type,
    sort,
    genre,
    heading,
    genres: db.listGenres(),
  });
});

app.get('/title/:id', (req, res, next) => {
  const title = db.getTitle(req.params.id);
  if (!title) return next();
  const related = db.listRelated(title, 6);
  const movieReady = Boolean(res.locals.settings.movie_embed_template);
  const tvReady = Boolean(getTvTemplate(res.locals.settings));
  res.render('title', {
    pageTitle: title.title,
    title,
    related,
    playerReady: title.type === 'tv' ? tvReady : movieReady,
  });
});

app.get('/watch/movie/:id', (req, res, next) => {
  const title = db.getTitle(req.params.id);
  if (!title || title.type !== 'movie') return next();
  const playerUrl = buildEmbedUrl({ settings: res.locals.settings, title });
  res.render('watch', {
    pageTitle: `Watch ${title.title}`,
    title,
    playerUrl,
    season: null,
    episode: null,
  });
});

app.get('/watch/tv/:id', (req, res, next) => {
  const title = db.getTitle(req.params.id);
  if (!title || title.type !== 'tv') return next();
  const season = positiveInt(req.query.season, 1);
  const episode = positiveInt(req.query.episode, 1);
  res.redirect(`/watch/tv/${title.id}/${season}/${episode}`);
});

app.get('/watch/tv/:id/:season/:episode', (req, res, next) => {
  const title = db.getTitle(req.params.id);
  if (!title || title.type !== 'tv') return next();
  const season = positiveInt(req.params.season, 1);
  const episode = positiveInt(req.params.episode, 1);
  const playerUrl = buildEmbedUrl({ settings: res.locals.settings, title, season, episode });
  res.render('watch', {
    pageTitle: `Watch ${title.title} S${season}E${episode}`,
    title,
    playerUrl,
    season,
    episode,
  });
});

app.get('/admin/login', (req, res) => {
  if (req.isAdmin) return res.redirect('/admin');
  res.render('admin/login', {
    pageTitle: 'Admin login',
    usesDefaultPassword: auth.usesDefaultPassword(),
    nextPath: getParam(req.query.next),
  });
});

app.post('/admin/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (loginBlocked(ip)) {
    return res.redirect('/admin/login?error=' + encodeURIComponent('Too many attempts. Try again in a few minutes.'));
  }
  const password = String(req.body.password || '');
  if (!auth.checkPassword(password)) {
    recordLoginFailure(ip);
    const nextParam = getParam(req.body.next);
    const suffix = nextParam && nextParam.startsWith('/admin') ? '&next=' + encodeURIComponent(nextParam) : '';
    return res.redirect('/admin/login?error=1' + suffix);
  }
  clearLoginFailures(ip);
  auth.setSessionCookie(req, res);
  const nextParam = getParam(req.body.next);
  const destination = nextParam && nextParam.startsWith('/admin') && !nextParam.startsWith('//') ? nextParam : '/admin';
  res.redirect(destination);
});

app.post('/admin/logout', (req, res) => {
  auth.clearSessionCookie(res);
  res.redirect('/admin/login');
});

app.get('/admin', auth.requireAdmin, (req, res) => {
  const stats = db.stats();
  const recent = db.listTitles({ sort: 'newest', limit: 6 }).items;
  const settings = res.locals.settings;
  res.render('admin/dashboard', {
    pageTitle: 'Admin dashboard',
    stats,
    recent,
    settings,
    tvDerived: !settings.tv_embed_template && Boolean(getTvTemplate(settings)),
    usesDefaultPassword: auth.usesDefaultPassword(),
  });
});

function validateTitleInput(body) {
  const errors = [];
  const type = body.type === 'tv' ? 'tv' : 'movie';
  const title = String(body.title || '').trim();
  const external_id = String(body.external_id || '').trim();
  const yearRaw = String(body.year || '').trim();
  const ratingRaw = String(body.rating || '').trim();
  const seasonsRaw = String(body.seasons || '').trim();
  const seasonEpisodesRaw = String(body.season_episodes || '').trim();
  const poster_url = String(body.poster_url || '').trim();
  const backdrop_url = String(body.backdrop_url || '').trim();

  if (!title) errors.push('Title is required.');
  else if (title.length > 200) errors.push('Title must be 200 characters or fewer.');

  if (!external_id) errors.push('External ID is required (TMDB id or IMDb id).');
  else if (!/^[A-Za-z0-9_-]{1,64}$/.test(external_id)) {
    errors.push('External ID may only contain letters, numbers, hyphens and underscores.');
  }

  if (yearRaw) {
    const year = Number(yearRaw);
    if (!/^\d{4}$/.test(yearRaw) || year < 1870 || year > 2100) {
      errors.push('Year must be a four-digit year between 1870 and 2100.');
    }
  }

  if (ratingRaw) {
    const rating = Number(ratingRaw);
    if (!/^\d+(\.\d+)?$/.test(ratingRaw) || rating < 0 || rating > 10) {
      errors.push('Rating must be a number between 0 and 10.');
    }
  }

  if (type === 'tv' && seasonsRaw) {
    const seasons = Number(seasonsRaw);
    if (!/^\d+$/.test(seasonsRaw) || seasons < 1 || seasons > 200) {
      errors.push('Seasons must be a whole number between 1 and 200.');
    }
  }

  if (type === 'tv' && seasonEpisodesRaw) {
    const parts = seasonEpisodesRaw.split(',').map((part) => part.trim());
    const valid =
      parts.length <= 100 &&
      seasonEpisodesRaw.length <= 500 &&
      parts.every((part) => /^\d+$/.test(part) && Number(part) >= 1 && Number(part) <= 999);
    if (!valid) {
      errors.push('Episodes per season must be comma-separated whole numbers between 1 and 999 (e.g. 10,10,8).');
    }
  }

  if (poster_url && !isHttpUrl(poster_url)) errors.push('Poster URL must start with http:// or https://.');
  if (backdrop_url && !isHttpUrl(backdrop_url)) errors.push('Backdrop URL must start with http:// or https://.');

  const form = {
    id: body.id,
    type,
    title,
    external_id,
    year: yearRaw,
    rating: ratingRaw,
    seasons: seasonsRaw || '1',
    season_episodes: seasonEpisodesRaw,
    genres: String(body.genres || '').trim(),
    overview: String(body.overview || '').trim(),
    poster_url,
    backdrop_url,
    featured: body.featured === 'on' || body.featured === '1',
  };

  return { errors, form };
}

app.get('/admin/titles', auth.requireAdmin, (req, res) => {
  const q = getParam(req.query.q).trim().slice(0, 100);
  const type = ['movie', 'tv'].includes(req.query.type) ? req.query.type : 'all';
  const { items } = db.listTitles({ q, type: type === 'all' ? null : type, sort: 'newest', limit: 500 });
  res.render('admin/titles', {
    pageTitle: 'Library',
    items,
    q,
    type,
  });
});

app.get('/admin/titles/new', auth.requireAdmin, (req, res) => {
  res.render('admin/title-form', {
    pageTitle: 'Add title',
    isNew: true,
    errors: [],
    form: {
      type: 'movie',
      title: '',
      external_id: '',
      year: '',
      rating: '',
      seasons: '1',
      season_episodes: '',
      genres: '',
      overview: '',
      poster_url: '',
      backdrop_url: '',
      featured: false,
    },
  });
});

app.post('/admin/titles', auth.requireAdmin, (req, res) => {
  const { errors, form } = validateTitleInput(req.body);
  if (!errors.length) {
    const duplicate = db.getTitleByExternal(form.type, form.external_id);
    if (duplicate) {
      errors.push(`A ${form.type === 'tv' ? 'TV show' : 'movie'} with external ID "${form.external_id}" already exists. Edit it instead.`);
    }
  }
  if (errors.length) {
    return res.status(422).render('admin/title-form', {
      pageTitle: 'Add title',
      isNew: true,
      errors,
      form,
    });
  }
  db.createTitle(form);
  res.redirect('/admin/titles?saved=1');
});

app.get('/admin/titles/:id/edit', auth.requireAdmin, (req, res, next) => {
  const title = db.getTitle(req.params.id);
  if (!title) return next();
  res.render('admin/title-form', {
    pageTitle: `Edit ${title.title}`,
    isNew: false,
    errors: [],
    form: { ...title, featured: Boolean(title.featured) },
  });
});

app.post('/admin/titles/:id', auth.requireAdmin, (req, res, next) => {
  const existing = db.getTitle(req.params.id);
  if (!existing) return next();
  const { errors, form } = validateTitleInput(req.body);
  form.id = existing.id;
  if (!errors.length) {
    const duplicate = db.getTitleByExternal(form.type, form.external_id);
    if (duplicate && duplicate.id !== existing.id) {
      errors.push(`Another title already uses external ID "${form.external_id}".`);
    }
  }
  if (errors.length) {
    return res.status(422).render('admin/title-form', {
      pageTitle: `Edit ${existing.title}`,
      isNew: false,
      errors,
      form,
    });
  }
  db.updateTitle(existing.id, form);
  res.redirect('/admin/titles?saved=1');
});

app.post('/admin/titles/:id/delete', auth.requireAdmin, (req, res, next) => {
  const existing = db.getTitle(req.params.id);
  if (!existing) return next();
  db.deleteTitle(existing.id);
  res.redirect('/admin/titles?deleted=1');
});

app.post('/admin/titles/:id/feature', auth.requireAdmin, (req, res, next) => {
  const existing = db.getTitle(req.params.id);
  if (!existing) return next();
  db.toggleFeatured(existing.id);
  res.redirect('/admin/titles?saved=1');
});

function validateSettingsInput(body) {
  const errors = [];
  const form = {
    site_name: String(body.site_name || '').trim(),
    site_tagline: String(body.site_tagline || '').trim(),
    accent: String(body.accent || '').trim(),
    movie_embed_template: String(body.movie_embed_template || '').trim(),
    tv_embed_template: String(body.tv_embed_template || '').trim(),
    embed_query: String(body.embed_query || '')
      .trim()
      .replace(/^\?/, '')
      .replace(/[\r\n]+/g, ''),
    tmdb_api_key: String(body.tmdb_api_key || '').trim(),
  };

  if (!form.site_name) errors.push('Site name is required.');
  else if (form.site_name.length > 60) errors.push('Site name must be 60 characters or fewer.');
  if (form.site_tagline.length > 160) errors.push('Tagline must be 160 characters or fewer.');
  if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(form.accent)) {
    errors.push('Accent must be a hex color like #ffffff.');
  }
  const movieError = validateEmbedTemplate(form.movie_embed_template, 'Movie embed URL template');
  if (movieError) errors.push(movieError);
  const tvError = validateEmbedTemplate(form.tv_embed_template, 'TV embed URL template');
  if (tvError) errors.push(tvError);
  if (form.embed_query.length > 500) errors.push('Extra query string must be 500 characters or fewer.');
  if (form.tmdb_api_key.length > 120) errors.push('TMDB API key is too long.');

  return { errors, form };
}

app.get('/admin/settings', auth.requireAdmin, (req, res) => {
  res.render('admin/settings', {
    pageTitle: 'Settings',
    form: { ...res.locals.settings },
    errors: [],
    usesDefaultPassword: auth.usesDefaultPassword(),
  });
});

app.post('/admin/settings', auth.requireAdmin, (req, res) => {
  const { errors, form } = validateSettingsInput(req.body);
  if (errors.length) {
    return res.status(422).render('admin/settings', {
      pageTitle: 'Settings',
      form,
      errors,
      usesDefaultPassword: auth.usesDefaultPassword(),
    });
  }
  db.saveSettings(form);
  res.redirect('/admin/settings?saved=1');
});

app.get(
  '/admin/import',
  auth.requireAdmin,
  async (req, res) => {
    const apiKey = tmdb.getApiKey(res.locals.settings);
    const q = getParam(req.query.q).trim().slice(0, 100);
    let results = [];
    let searchError = '';
    if (q && !apiKey) {
      searchError = 'Add a TMDB API key in Settings to search and import titles.';
    } else if (q) {
      try {
        results = await tmdb.search(apiKey, q);
      } catch (err) {
        searchError = err.message;
      }
    }
    res.render('admin/import', {
      pageTitle: 'Import from TMDB',
      q,
      results,
      searchError,
      hasApiKey: Boolean(apiKey),
    });
  }
);

app.post('/admin/import/add', auth.requireAdmin, async (req, res) => {
  const apiKey = tmdb.getApiKey(res.locals.settings);
  if (!apiKey) {
    return res.redirect('/admin/import?error=' + encodeURIComponent('Add a TMDB API key in Settings first.'));
  }
  try {
    const details = await tmdb.getDetails(apiKey, req.body.type, req.body.tmdb_id);
    const existing = db.getTitleByExternal(details.type, details.external_id);
    if (existing) {
      db.updateTitle(existing.id, {
        ...existing,
        ...details,
        season_episodes: details.season_episodes || existing.season_episodes || '',
        featured: existing.featured,
      });
      return res.redirect('/admin/titles?saved=1');
    }
    db.createTitle(details);
    return res.redirect('/admin/titles?imported=1');
  } catch (err) {
    return res.redirect('/admin/import?error=' + encodeURIComponent(err.message));
  }
});

app.use((req, res) => {
  res.status(404).render('error', {
    pageTitle: 'Page not found',
    status: 404,
    message: 'We could not find that page. It may have been moved or removed.',
  });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).render('error', {
    pageTitle: 'Something went wrong',
    status: 500,
    message: isProduction ? 'Something went wrong. Please try again later.' : String(err && err.message ? err.message : err),
  });
});

const server = app.listen(PORT, HOST, () => {
  console.log(`Freevie is running at http://localhost:${PORT} (bound to ${HOST})`);
  console.log(`Admin panel: http://localhost:${PORT}/admin`);
  console.log(`Health check: http://localhost:${PORT}/healthz`);
  if (process.env.ADMIN_PASSWORD) {
    console.log('Admin password: set via ADMIN_PASSWORD');
  } else {
    console.log('Admin password: admin123 (default — set ADMIN_PASSWORD to change it)');
  }
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received, shutting down...`);
  const forceTimer = setTimeout(() => {
    db.close();
    process.exit(1);
  }, 10000);
  forceTimer.unref();
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
