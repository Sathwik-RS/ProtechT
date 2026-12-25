import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (
      !parsed.projectId ||
      parsed.projectId === 'remixed-project-id'
    ) {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
}

const firebaseConfig = loadFirebaseConfig();
const adminApp = firebaseConfig.projectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId })
  : null;

const bootstrapEmail = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'ProTechT' });
  });

  app.get('/api/config/status', (_req: Request, res: Response) => {
    res.json({
      firebaseConfigured: Boolean(firebaseConfig.projectId),
      bootstrapSecretConfigured: Boolean(bootstrapEmail),
      adminSdkMode: 'id-token-only',
      emailSendingConfigured: false,
      storageConfigured: false,
    });
  });

  // Verifies a Firebase ID token using firebase-admin/auth (requires no IAM role).
  app.post('/api/auth/verify', async (req: Request, res: Response) => {
    if (!adminApp) {
      res.status(503).json({ error: 'Firebase project is not configured.' });
      return;
    }

    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Bearer authorization token.' });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken || idToken.length > 8192) {
      res.status(401).json({ error: 'Invalid authorization token format.' });
      return;
    }

    try {
      const decoded = await getAuth(adminApp).verifyIdToken(idToken);
      const tokenEmail = typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '';
      const emailVerified = Boolean(decoded.email_verified);
      const matchesBootstrapSecret =
        Boolean(bootstrapEmail) && emailVerified && tokenEmail === bootstrapEmail;

      res.json({
        valid: true,
        uid: decoded.uid,
        email: decoded.email || null,
        emailVerified,
        matchesBootstrapSecret,
      });
    } catch {
      res.status(401).json({ error: 'Session token could not be verified.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`ProTechT server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ProTechT server:', err);
  process.exit(1);
});
