// -----------------------------------------------------------------------------
// A fake Bbox Miami decoder over real HTTP, for trying the integration without
// the hardware: `node tools/fake-bbox-server.js [port] [--session]`.
// It serves the in-memory decoder of the tests (test/helpers/fakeBbox.js), so
// its answers are the real ones of the fixtures. With --session, it refuses
// the calls without a session (no token endpoint here: credentials cannot be
// tried this way).
// -----------------------------------------------------------------------------

import http from 'node:http';
import { API_PATH } from '../src/bbox/client.js';
import { FakeBbox } from '../test/helpers/fakeBbox.js';

const port = Number(process.argv[2]) || 8080;
const decoder = new FakeBbox({ requireSession: process.argv.includes('--session') });

http
  .createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith(API_PATH)) {
        res.writeHead(404).end();
        return;
      }
      const answer = decoder.handle(url.pathname.slice(API_PATH.length), {
        method: req.method,
        headers: req.headers,
        body,
      });
      res.writeHead(answer.status, {
        ...answer.headers,
        ...(answer.body ? { 'content-type': 'application/json' } : {}),
      });
      res.end(answer.body);
      console.log(`${req.method} ${url.pathname} → ${answer.status}`);
    });
  })
  .listen(port, () => console.log(`Fake Bbox Miami on port ${port}`));
