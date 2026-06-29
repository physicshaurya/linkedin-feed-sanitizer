/* Strip React rehydration scripts from a captured LinkedIn <body> and wrap it
 * into a standalone HTML document the e2e tests can load via file://. */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const dir = dirname(fileURLToPath(import.meta.url));
const src = resolve(dir, 'real-feed-body.html');
if (!fs.existsSync(src)) {
  console.error('Missing real-feed-body.html — drop a captured feed body there first.');
  process.exit(1);
}
let body = fs.readFileSync(src, 'utf8');
body = body.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/data-rehydrated="true"/gi, '');
const wrapped = body.trim().startsWith('<body') ? body : `<body>${body}</body>`;
const doc = `<!doctype html><html><head><meta charset="utf-8"><title>LI feed fixture</title></head>${wrapped}</html>`;
fs.writeFileSync(resolve(dir, 'real-feed.html'), doc);
console.log('Wrote real-feed.html (' + doc.length + ' bytes)');
