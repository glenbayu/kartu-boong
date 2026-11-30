import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../shared/types.js';
import { getServerUrls, printStartupBanner } from './network.js';
import { RoomManager } from './room/roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isCompiledDist = __dirname.includes(`${path.sep}dist${path.sep}`);
const isProd =
  process.argv.includes('--prod') ||
  process.env.NODE_ENV === 'production' ||
  isCompiledDist;

function findProjectRoot(startDir: string): string {
  let current = startDir;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(current, 'package.json'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

const projectRoot = findProjectRoot(__dirname);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

async function bootstrap(): Promise<void> {
  const app = express();
  app.use(express.json());

  const httpServer = http.createServer(app);
  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(
    httpServer,
    {
      // The client is served from this same host. Do not grant arbitrary
      // websites permission to use the Socket.IO polling transport.
      allowRequest: (request, callback) => {
        const origin = request.headers.origin;
        if (!origin) {
          // Native/non-browser clients do not send Origin; room/session
          // authorization is still enforced by RoomManager.
          callback(null, true);
          return;
        }

        try {
          const originHost = new URL(origin).host;
          callback(null, originHost === request.headers.host);
        } catch {
          callback(null, false);
        }
      },
    }
  );

  const serverUrls = getServerUrls(PORT);
  const roomManager = new RoomManager(io, serverUrls);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', game: 'Kartu Boong', mode: isProd ? 'production' : 'development' });
  });

  app.get('/api/network-info', (_req, res) => {
    res.json({
      port: PORT,
      urls: serverUrls,
      rooms: roomManager.getRoomSummaries(),
    });
  });

  io.on('connection', (socket) => {
    roomManager.registerSocket(socket);
  });

  if (isProd) {
    const clientDistDir = path.resolve(projectRoot, 'dist', 'client');
    app.use(
      express.static(clientDistDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.use((req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api') ||
        req.path.startsWith('/socket.io')
      ) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.resolve(projectRoot, 'vite.config.ts'),
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, () => {
    printStartupBanner(PORT, isProd ? 'production' : 'development', serverUrls);
  });
}

bootstrap().catch((err) => {
  console.error('Gagal menjalankan server Kartu Boong:', err);
  process.exit(1);
});
