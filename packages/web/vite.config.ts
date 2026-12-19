import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Emits a precaching Service Worker (dist/sw.js) listing all built app & font assets for 100% offline iPhone/PWA use */
function offlinePrecachePlugin() {
  return {
    name: 'poker-zero-offline-sw',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;

      const precacheUrls: string[] = ['./', './index.html'];
      const walk = (dir: string, relBase = '') => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            walk(full, rel);
          } else if (!entry.name.endsWith('.map') && entry.name !== 'sw.js') {
            precacheUrls.push(`./${rel}`);
          }
        }
      };
      walk(distDir);

      const cacheVersion = `poker-zero-offline-${Date.now().toString(36)}`;
      const swSource = `const CACHE_NAME = ${JSON.stringify(cacheVersion)};
const PRECACHE_URLS = ${JSON.stringify([...new Set(precacheUrls)], null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('poker-zero-offline-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!req.url.startsWith(self.registration.scope) || url.pathname.startsWith('/api/')) return;
  // Keep each installed shell paired with its own hashed JS and CSS, including during updates.
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    event.respondWith((async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2200);
      try {
        const res = await fetch(req, {signal: controller.signal});
        if (res.ok) return res;
      } catch {
        // Tunnel or weak signal. Use the last fully installed release.
      } finally {
        clearTimeout(timeout);
      }
      const cache = await caches.open(CACHE_NAME);
      return await cache.match('./index.html') || new Response('', {status: 503});
    })());
    return;
  }
  event.respondWith(caches.open(CACHE_NAME).then(async cache =>
    await cache.match(req) || fetch(req)
  ));
});
`;
      fs.writeFileSync(path.join(distDir, 'sw.js'), swSource);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), offlinePrecachePlugin()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3847',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: process.env.VITE_STATIC_MODE !== 'true',
  },
});
