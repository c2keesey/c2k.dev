// Shows this build next to the live site: serves the build from build.sh, but
// takes /api answers from c2k.page, so both show the same readings.
//
//   scripts/parity/build.sh 5321 && node scripts/parity/preview.mjs 5320 5321
import { createServer, request } from 'node:http';

const [port = 5320, app = 5321] = process.argv.slice(2).map(Number);

createServer(async (req, res) => {
  if (req.method === 'GET' && /^\/api\/(status|activity)$/.test(req.url)) {
    try {
      const live = await fetch(`https://c2k.page${req.url}`, { signal: AbortSignal.timeout(8000) });
      res.writeHead(live.status, { 'Content-Type': 'application/json' });
      return res.end(await live.text());
    } catch {
      res.writeHead(502);
      return res.end();
    }
  }
  const up = request({ port: app, host: '127.0.0.1', path: req.url, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', () => res.writeHead(502).end());
  req.pipe(up);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
