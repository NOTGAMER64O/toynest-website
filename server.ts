import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import app, {
  SITE_BASE_URL,
  buildProductSeoMeta,
  findProductBySlugOrId,
  injectNotFoundSeoIntoHtml,
  injectProductSeoIntoHtml,
  loadCatalogProductsForSeo,
  runScheduledAutomationTick,
} from './api/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isStandaloneProd =
  process.env.NODE_ENV === 'production' && !fs.existsSync('/etc/nginx/nginx.conf');
const PORT = isStandaloneProd ? (process.env.PORT ? parseInt(process.env.PORT, 10) : 3000) : 3000;

function isOwnerHostRequest(req: express.Request): boolean {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  const hostname = rawHost.split(':')[0] || '';
  return hostname.startsWith('owner.');
}

function isOwnerPortalPageRequest(req: express.Request): boolean {
  const reqPath = String(req.path || '');
  if (reqPath.startsWith('/api/') || reqPath === '/api' || reqPath === '/sitemap.xml') {
    return false;
  }
  if (reqPath === '/owner' || reqPath === '/owner.html' || reqPath.startsWith('/owner/')) {
    if (
      reqPath.startsWith('/owner/assets/') ||
      (/\.[a-zA-Z0-9]{1,6}$/.test(reqPath) && reqPath !== '/owner.html')
    ) {
      return false;
    }
    return true;
  }
  if (!isOwnerHostRequest(req)) {
    return false;
  }
  // Allow Vite internals, source modules, and static assets on owner.* subdomain to pass through cleanly
  if (
    reqPath.startsWith('/assets/') ||
    reqPath.startsWith('/src/') ||
    reqPath.startsWith('/@') ||
    reqPath.startsWith('/node_modules/') ||
    /\.[a-zA-Z0-9]{1,6}$/.test(reqPath)
  ) {
    return false;
  }
  const accept = String(req.headers.accept || '');
  return accept.includes('text/html') || accept === '*/*' || accept === '';
}

// Static files from public for local/Cloud Run server
app.use(express.static(path.join(__dirname, 'public')));

async function startServer() {
  if (process.env.VERCEL) {
    return;
  }
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Serve dedicated separate Owner Portal on owner.* host or /owner path
    app.get('*', async (req, res, next) => {
      if (!isOwnerPortalPageRequest(req)) {
        return next();
      }
      try {
        const rawTemplate = fs.readFileSync(path.join(__dirname, 'owner.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(transformed);
      } catch (err) {
        return next(err);
      }
    });

    // Inject accurate per-product SEO metadata in dev mode on direct /products/:slug visits or refreshes
    app.get(['/products/:slug', '/products/:slug/'], async (req, res, next) => {
      try {
        const accept = String(req.headers.accept || '');
        if (!accept.includes('text/html') && accept !== '*/*' && accept !== '') {
          return next();
        }
        const rawTemplate = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);

        const requestedSlug = String(req.params.slug || '').trim();
        const allProducts = await loadCatalogProductsForSeo();
        const matched = findProductBySlugOrId(requestedSlug, allProducts);

        const html = matched
          ? injectProductSeoIntoHtml(
              transformed,
              buildProductSeoMeta(matched, allProducts, { origin: SITE_BASE_URL })
            )
          : injectNotFoundSeoIntoHtml(transformed, requestedSlug, SITE_BASE_URL);

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(html);
      } catch (err) {
        return next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      if (isOwnerPortalPageRequest(req)) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
        res.setHeader('Cache-Control', 'no-store');
        const ownerDistHtml = path.join(__dirname, 'dist/owner.html');
        if (fs.existsSync(ownerDistHtml)) {
          return res.sendFile(ownerDistHtml);
        }
      }
      return res.sendFile(path.join(__dirname, 'dist/index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Playnix server running on http://0.0.0.0:${PORT}`);
  });

  // Periodic background scheduler for Playnix AI time-based automations (60s cadence)
  setTimeout(() => {
    runScheduledAutomationTick().catch(() => {});
  }, 5_000);
  setInterval(() => {
    runScheduledAutomationTick().catch(() => {});
  }, 60_000);
}

startServer();

export default app;
