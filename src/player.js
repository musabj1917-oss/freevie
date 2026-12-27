'use strict';

function isHttpUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderTemplate(template, values) {
  return String(template || '').replace(/\{(\w+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      return encodeURIComponent(String(values[key] ?? ''));
    }
    return match;
  });
}

function appendQuery(urlString, queryString) {
  const clean = String(queryString || '')
    .trim()
    .replace(/^\?/, '');
  if (!clean) return urlString;
  try {
    const url = new URL(urlString);
    for (const [key, value] of new URLSearchParams(clean)) {
      url.searchParams.set(key, value);
    }
    return url.toString();
  } catch {
    return urlString;
  }
}

function deriveTvTemplate(movieTemplate) {
  const template = String(movieTemplate || '').trim();
  if (!template || !template.includes('{id}')) return '';
  if (template.includes('{season}') || template.includes('{episode}')) return template;

  const cutIndex = template.search(/[?#]/);
  let base = cutIndex >= 0 ? template.slice(0, cutIndex) : template;
  const suffix = cutIndex >= 0 ? template.slice(cutIndex) : '';

  const replaced = base.replace(/\/movie(?=\/|$)/i, '/tv');
  if (replaced === base) return '';
  base = replaced.replace(/\/+$/, '');
  return `${base}/{season}/{episode}${suffix}`;
}

function getTvTemplate(settings) {
  if (!settings) return '';
  return String(settings.tv_embed_template || '').trim() || deriveTvTemplate(settings.movie_embed_template);
}

function buildEmbedUrl({ settings, title, season, episode }) {
  if (!settings || !title) return '';
  const isTv = title.type === 'tv';
  const template = isTv ? getTvTemplate(settings) : String(settings.movie_embed_template || '').trim();
  if (!template) return '';

  const rendered = renderTemplate(template, {
    id: title.external_id,
    tmdb_id: title.external_id,
    season: isTv ? season : '',
    episode: isTv ? episode : '',
  });

  if (!isHttpUrl(rendered)) return '';
  return appendQuery(rendered, settings.embed_query);
}

function validateEmbedTemplate(template, label) {
  const value = String(template || '').trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) return `${label} must start with http:// or https://.`;
  if (!value.includes('{id}')) return `${label} must include the {id} placeholder.`;
  return '';
}

module.exports = {
  isHttpUrl,
  renderTemplate,
  appendQuery,
  deriveTvTemplate,
  getTvTemplate,
  buildEmbedUrl,
  validateEmbedTemplate,
};
