// Local preview of the same relative URLs as GitHub Pages. Never log query
// strings: navigations can contain a private invitation or sign-in link.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const scope = '/reverse-audio/';
const mime = {
  html: 'text/html', js: 'text/javascript', css: 'text/css',
  json: 'application/json', svg: 'image/svg+xml', png: 'image/png',
};

createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const file = path.slice(scope.length) || 'index.html';
  const type = mime[file.split('.').pop()];
  if (req.headers.host !== 'localhost:4173' || !['GET', 'HEAD'].includes(req.method) ||
      !path.startsWith(scope) || !/^[a-z0-9-]+\.(?:html|css|js|json|svg|png)$/.test(file) ||
      file === 'firebase.json') return res.writeHead(404).end();
  try {
    const body = await readFile(new URL(file, root));
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4173, '127.0.0.1', () => {
  console.log('Reverse Audio · http://localhost:4173/reverse-audio/');
  console.log('Der Online-Modus nutzt das konfigurierte Firebase-Projekt. Zum Beenden Strg+C drücken.');
});
