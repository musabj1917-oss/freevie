'use strict';

const { ensureSchema, countTitles, getSettings, query } = require('../lib/db');

async function main() {
  await ensureSchema();
  const [total, settings] = await Promise.all([countTitles(), getSettings()]);
  const runs = await query('SELECT id, source, added, scanned, errors, created_at FROM discovery_runs ORDER BY id DESC LIMIT 3');
  console.log(JSON.stringify({ ok: true, titles: total, discovery_page: settings.discovery_page, recent_runs: runs }, null, 2));
}

main().catch((error) => {
  console.error('Database setup failed:', error.message);
  process.exit(1);
});
