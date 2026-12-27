'use strict';

const { ensureSchema } = require('../lib/db');
const { autoAddMovies, discoverMovies } = require('../lib/discovery');

async function main() {
  const args = process.argv.slice(2);
  const preview = args.includes('--preview');
  const limitArg = args.find((arg) => arg.startsWith('--limit='));
  const pageArg = args.find((arg) => arg.startsWith('--page='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : 12;
  const page = pageArg ? Number(pageArg.split('=')[1]) : undefined;

  await ensureSchema();
  if (preview) {
    const titles = await discoverMovies({ limit, page: page || 1 });
    console.log(JSON.stringify({ preview: true, count: titles.length, titles: titles.map((t) => ({ external_id: t.external_id, title: t.title, year: t.year, genres: t.genres, stream_url: t.stream_url })) }, null, 2));
    return;
  }
  const result = await autoAddMovies({ limit, page });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
}

main().catch((error) => {
  console.error('Discovery failed:', error.message);
  process.exit(1);
});
