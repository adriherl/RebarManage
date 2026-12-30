// Copies the site and its libraries to dist, and writes the public database settings from the environment.
import {cpSync, mkdirSync, rmSync, writeFileSync, readFileSync} from 'node:fs';
const env = (...names) => names.map(n => process.env[n]).find(Boolean) || '';
const url = env('SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL'), key = env('SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY');
if (/^sb_secret_/.test(key) || (key.split('.')[1] && JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'service_role')) throw Error('This is a secret Supabase key. Use the publishable key: this file is public.');
if (!url || !key) console.warn('Supabase settings are missing. The site will show a setup message.');
rmSync('dist', {recursive: true, force: true}); cpSync('site', 'dist', {recursive: true}); mkdirSync('dist/vendor/fonts', {recursive: true});
writeFileSync('dist/config.js', `window.CONFIG = ${JSON.stringify({url, key})};\n`);
const lib = {'supabase.js': '@supabase/supabase-js/dist/umd/supabase.js', 'three.min.js': 'three/build/three.min.js', 'OrbitControls.js': 'three/examples/js/controls/OrbitControls.js', 'pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js', 'exceljs.min.js': 'exceljs/dist/exceljs.min.js'};
for (const [to, from] of Object.entries(lib)) cpSync(`node_modules/${from}`, `dist/vendor/${to}`);
let css = '';
for (const w of [400, 500, 600]) { const f = `ibm-plex-sans-latin-${w}-normal.woff2`; cpSync(`node_modules/@fontsource/ibm-plex-sans/files/${f}`, `dist/vendor/fonts/${f}`); css += `@font-face{font-family:"IBM Plex Sans";font-weight:${w};font-display:swap;src:url(fonts/${f}) format("woff2")}\n`; }
writeFileSync('dist/vendor/fonts.css', css);
