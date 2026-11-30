import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const isProdFlag = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticDist = isProdFlag && fs.existsSync(distIndex);

  const appDataDir = path.resolve(__dirname, 'app_data');
  const blobsDir = path.join(appDataDir, 'blobs');
  const libraryFile = path.join(appDataDir, 'library.json');
  const safeBlobKeyRe = /^[A-Za-z0-9._-]{1,128}$/;

  const detectBlobMime = (buf: Buffer): string => {
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      return 'image/png';
    }
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
      return 'image/webp';
    }
    if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
    const head = buf.subarray(0, 256).toString('utf8').trimStart();
    if (head.startsWith('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
    return 'application/octet-stream';
  };

  let viteServer: { close: () => Promise<void>; middlewares: express.RequestHandler } | null = null;

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'Neon Atelier PRO',
      mode: useStaticDist ? 'production' : 'development',
      port: PORT,
    });
  });

  app.get('/api/library', (_req, res) => {
    try {
      if (!fs.existsSync(libraryFile)) {
        res.json({ exists: false, library: null });
        return;
      }
      const data = JSON.parse(fs.readFileSync(libraryFile, 'utf8'));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ exists: true, library: data });
    } catch {
      res.json({ exists: false, library: null });
    }
  });

  const saveLibraryHandler: express.RequestHandler = (req, res) => {
    try {
      fs.mkdirSync(appDataDir, { recursive: true });
      const tmp = `${libraryFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(req.body), 'utf8');
      fs.renameSync(tmp, libraryFile);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save library' });
    }
  };
  app.put('/api/library', express.json({ limit: '50mb' }), saveLibraryHandler);
  app.post('/api/library', express.json({ limit: '50mb' }), saveLibraryHandler);

  app.get('/api/blobs/:blobKey', (req, res) => {
    const key = req.params.blobKey || '';
    if (!safeBlobKeyRe.test(key)) {
      res.status(400).json({ error: 'Invalid blob key' });
      return;
    }
    const target = path.join(blobsDir, key);
    if (!fs.existsSync(target)) {
      res.status(404).json({ error: 'Blob not found' });
      return;
    }
    const buf = fs.readFileSync(target);
    const mimePath = path.join(blobsDir, `${key}.mime`);
    const mime = fs.existsSync(mimePath)
      ? fs.readFileSync(mimePath, 'utf8').trim()
      : detectBlobMime(buf);
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  });

  const saveBlobHandler: express.RequestHandler = (req, res) => {
    const key = req.params.blobKey || '';
    if (!safeBlobKeyRe.test(key)) {
      res.status(400).json({ error: 'Invalid blob key' });
      return;
    }
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
    fs.mkdirSync(blobsDir, { recursive: true });
    const target = path.join(blobsDir, key);
    const tmp = path.join(blobsDir, `${key}.tmp`);
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, target);
    const mime = (req.headers['content-type'] || '').split(';')[0].trim() || detectBlobMime(body);
    fs.writeFileSync(path.join(blobsDir, `${key}.mime`), mime, 'utf8');
    res.json({ ok: true, blobKey: key });
  };
  app.put('/api/blobs/:blobKey', express.raw({ type: '*/*', limit: '64mb' }), saveBlobHandler);
  app.post('/api/blobs/:blobKey', express.raw({ type: '*/*', limit: '64mb' }), saveBlobHandler);

  app.delete('/api/blobs', (_req, res) => {
    try {
      if (fs.existsSync(blobsDir)) {
        fs.rmSync(blobsDir, { recursive: true, force: true });
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to clear blobs' });
    }
  });

  if (useStaticDist) {
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: __dirname,
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[Neon Atelier PRO] Received ${signal}. Shutting down local server…`);
    server.close(async () => {
      if (viteServer) {
        try {
          await viteServer.close();
        } catch {
          // ignore close errors
        }
      }
      process.exit(0);
    });
    // Force exit safeguard if keep-alive sockets linger
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  server.listen(PORT, HOST, () => {
    const modeLabel = useStaticDist ? 'production (dist)' : 'development (Vite middleware)';
    console.log(`[Neon Atelier PRO] Local server ready (${modeLabel})`);
    console.log(`[Neon Atelier PRO] Open in your browser: http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Neon Atelier PRO] Failed to start server:', err);
  process.exit(1);
});
