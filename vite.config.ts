import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

function ownerRoutePlugin() {
  const rewriteMiddleware = (req: any, _res: any, next: () => void) => {
    const rawUrl = String(req.url || '');
    const [pathname, query] = rawUrl.split('?');
    const isOwnerPath =
      pathname === '/owner' ||
      pathname === '/owner/' ||
      (pathname.startsWith('/owner/') && !/\.[a-zA-Z0-9]{1,6}$/.test(pathname));
    if (req.method === 'GET' && isOwnerPath) {
      req.url = `/owner.html${query ? `?${query}` : ''}`;
    }
    next();
  };
  return {
    name: 'playnix-owner-route-rewrite',
    configureServer(server: any) {
      server.middlewares.use(rewriteMiddleware);
    },
    configurePreviewServer(server: any) {
      server.middlewares.use(rewriteMiddleware);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), ownerRoutePlugin()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          owner: path.resolve(import.meta.dirname, 'owner.html'),
        },
        output: {
          manualChunks(id) {
            if (id.includes('firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
          },
        },
      },
      chunkSizeWarningLimit: 600,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
