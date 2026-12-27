'use strict';

const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', 'dist', 'index.html');
if (!fs.existsSync(file)) {
  console.error('dist/index.html not found; run the Expo web export first.');
  process.exit(1);
}

let html = fs.readFileSync(file, 'utf8');
html = html.replace(/<title>.*?<\/title>/i, '<title>Freevie — Watch together</title>');
const head = `
    <meta name="description" content="Freevie — discover free films and host synchronized watch parties with friends." />
    <meta name="theme-color" content="#070707" />
    <meta property="og:title" content="Freevie — Watch together" />
    <meta property="og:description" content="Discover free films and host synchronized watch parties for up to 20 friends." />
    <meta property="og:type" content="website" />
    <meta name="color-scheme" content="dark" />
    <style>
      html, body { background-color: #070707; }
      body {
        color: #f4f2ee;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        -webkit-font-smoothing: antialiased;
        overscroll-behavior-y: none;
      }
      ::selection { background: rgba(255, 77, 61, 0.35); color: #ffffff; }
      video::-webkit-media-controls-panel { background-image: linear-gradient(transparent, rgba(0, 0, 0, 0.7)); }
    </style>`;
if (!html.includes('name="description"')) html = html.replace('</head>', `${head}\n  </head>`);
fs.writeFileSync(file, html);
console.log('Post-processed dist/index.html for Freevie.');
