import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { agriqRouter } from './server/agriqRoutes';
import { folioRouter } from './server/folioRoutes';
import { patentLedgerRouter } from './server/patentLedgerRoutes';
import { renderRouter } from './server/renderRoutes';
import { safetyRouter } from './server/safetyRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 8080);

const app = express();
app.use(express.json({ limit: '25mb' }));

// Health check endpoint for Cloud Run & monitoring
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    workspaces: [
      'safety-pattern-explorer',
      'agriscope-rd',
      'patentledger',
      'render-2d-to-3d',
      'folio-dashboard',
    ],
  });
});

// Namespaced API routers for all 5 workspaces
app.use('/api/safety', safetyRouter);
app.use('/api/agriq', agriqRouter);
app.use('/api/patentledger', patentLedgerRouter);
app.use('/api/render', renderRouter);
app.use('/api/folio', folioRouter);

// Backward-compatible proxy redirects for any previously saved Firestore dossiers
app.get('/api/research/patent-image', (req: Request, res: Response) => {
  const target = req.originalUrl.replace(
    '/api/research/patent-image',
    '/api/safety/research/patent-image',
  );
  res.redirect(307, target);
});

app.get('/api/patent/asset', (req: Request, res: Response) => {
  const target = req.originalUrl.replace(
    '/api/patent/asset',
    '/api/agriq/patent/asset',
  );
  res.redirect(307, target);
});

app.get('/api/patents/image', (req: Request, res: Response) => {
  const target = req.originalUrl.replace(
    '/api/patents/image',
    '/api/folio/patents/image',
  );
  res.redirect(307, target);
});

// Hackathon deliverable downloads
app.get('/Team_4_Purple_Hackathon_Completed.pptx', (_req: Request, res: Response) => {
  const filePath = path.resolve(__dirname, 'public', 'Team_4_Purple_Hackathon_Completed.pptx');
  res.download(filePath, 'Team_4_Purple_Hackathon_Completed.pptx');
});

app.get('/Team_4_Purple_Hackathon_Completed.txt', (_req: Request, res: Response) => {
  const filePath = path.resolve(__dirname, 'public', 'Team_4_Purple_Hackathon_Completed.txt');
  res.download(filePath, 'Team_4_Purple_Hackathon_Completed.txt');
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const publicDir = path.resolve(__dirname, 'public');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir));
    }
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Team 4 Purple Unified Suite (5 Workspaces) listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
