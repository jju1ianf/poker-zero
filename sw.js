const CACHE_NAME = "poker-zero-offline-mxm5m35i";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./apple-touch-icon.png",
  "./assets/fraunces-latin-600-normal-3aH1UR1I.woff",
  "./assets/fraunces-latin-600-normal-BAyo8ngR.woff2",
  "./assets/fraunces-latin-ext-600-normal-B0Dy4lqi.woff",
  "./assets/fraunces-latin-ext-600-normal-BtzmzP0X.woff2",
  "./assets/fraunces-vietnamese-600-normal-BjlAJixd.woff2",
  "./assets/fraunces-vietnamese-600-normal-DlAl5EAR.woff",
  "./assets/index-BxGiiM34.js",
  "./assets/index-D31vVtPC.css",
  "./assets/inter-cyrillic-400-normal-HOLc17fK.woff",
  "./assets/inter-cyrillic-400-normal-obahsSVq.woff2",
  "./assets/inter-cyrillic-500-normal-BasfLYem.woff2",
  "./assets/inter-cyrillic-500-normal-CxZf_p3X.woff",
  "./assets/inter-cyrillic-600-normal-4D_pXhcN.woff",
  "./assets/inter-cyrillic-600-normal-CWCymEST.woff2",
  "./assets/inter-cyrillic-700-normal-CjBOestx.woff2",
  "./assets/inter-cyrillic-700-normal-DrXBdSj3.woff",
  "./assets/inter-cyrillic-ext-400-normal-BQZuk6qB.woff2",
  "./assets/inter-cyrillic-ext-400-normal-DQukG94-.woff",
  "./assets/inter-cyrillic-ext-500-normal-B0yAr1jD.woff2",
  "./assets/inter-cyrillic-ext-500-normal-BmqWE9Dz.woff",
  "./assets/inter-cyrillic-ext-600-normal-Bcila6Z-.woff",
  "./assets/inter-cyrillic-ext-600-normal-Dfes3d0z.woff2",
  "./assets/inter-cyrillic-ext-700-normal-BjwYoWNd.woff2",
  "./assets/inter-cyrillic-ext-700-normal-LO58E6JB.woff",
  "./assets/inter-greek-400-normal-B4URO6DV.woff2",
  "./assets/inter-greek-400-normal-q2sYcFCs.woff",
  "./assets/inter-greek-500-normal-BIZE56-Y.woff2",
  "./assets/inter-greek-500-normal-Xzm54t5V.woff",
  "./assets/inter-greek-600-normal-BZpKdvQh.woff",
  "./assets/inter-greek-600-normal-plRanbMR.woff2",
  "./assets/inter-greek-700-normal-BUv2fZ6O.woff",
  "./assets/inter-greek-700-normal-C3JjAnD8.woff2",
  "./assets/inter-greek-ext-400-normal-DGGRlc-M.woff2",
  "./assets/inter-greek-ext-400-normal-KugGGMne.woff",
  "./assets/inter-greek-ext-500-normal-2j5mBUwD.woff",
  "./assets/inter-greek-ext-500-normal-C4iEst2y.woff2",
  "./assets/inter-greek-ext-600-normal-B8X0CLgF.woff",
  "./assets/inter-greek-ext-600-normal-DRtmH8MT.woff2",
  "./assets/inter-greek-ext-700-normal-BoQ6DsYi.woff",
  "./assets/inter-greek-ext-700-normal-qfdV9bQt.woff2",
  "./assets/inter-latin-400-normal-C38fXH4l.woff2",
  "./assets/inter-latin-400-normal-CyCys3Eg.woff",
  "./assets/inter-latin-500-normal-BL9OpVg8.woff",
  "./assets/inter-latin-500-normal-Cerq10X2.woff2",
  "./assets/inter-latin-600-normal-CiBQ2DWP.woff",
  "./assets/inter-latin-600-normal-LgqL8muc.woff2",
  "./assets/inter-latin-700-normal-BLAVimhd.woff",
  "./assets/inter-latin-700-normal-Yt3aPRUw.woff2",
  "./assets/inter-latin-ext-400-normal-77YHD8bZ.woff",
  "./assets/inter-latin-ext-400-normal-C1nco2VV.woff2",
  "./assets/inter-latin-ext-500-normal-BxGbmqWO.woff",
  "./assets/inter-latin-ext-500-normal-CV4jyFjo.woff2",
  "./assets/inter-latin-ext-600-normal-CIVaiw4L.woff",
  "./assets/inter-latin-ext-600-normal-D2bJ5OIk.woff2",
  "./assets/inter-latin-ext-700-normal-Ca8adRJv.woff2",
  "./assets/inter-latin-ext-700-normal-TidjK2hL.woff",
  "./assets/inter-vietnamese-400-normal-Bbgyi5SW.woff",
  "./assets/inter-vietnamese-400-normal-DMkecbls.woff2",
  "./assets/inter-vietnamese-500-normal-DOriooB6.woff2",
  "./assets/inter-vietnamese-500-normal-mJboJaSs.woff",
  "./assets/inter-vietnamese-600-normal-BuLX-rYi.woff",
  "./assets/inter-vietnamese-600-normal-Cc8MFFhd.woff2",
  "./assets/inter-vietnamese-700-normal-BZaoP0fm.woff",
  "./assets/inter-vietnamese-700-normal-DlLaEgI2.woff2",
  "./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff",
  "./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2",
  "./assets/jetbrains-mono-cyrillic-700-normal-BWTpRfYl.woff2",
  "./assets/jetbrains-mono-cyrillic-700-normal-CEoEElIJ.woff",
  "./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff",
  "./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2",
  "./assets/jetbrains-mono-greek-700-normal-C6CZE3T8.woff2",
  "./assets/jetbrains-mono-greek-700-normal-DEigVDxa.woff",
  "./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2",
  "./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff",
  "./assets/jetbrains-mono-latin-700-normal-BYuf6tUa.woff2",
  "./assets/jetbrains-mono-latin-700-normal-D3wTyLJW.woff",
  "./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2",
  "./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff",
  "./assets/jetbrains-mono-latin-ext-700-normal-CZipNAKV.woff2",
  "./assets/jetbrains-mono-latin-ext-700-normal-CxPITLHs.woff",
  "./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff",
  "./assets/jetbrains-mono-vietnamese-700-normal-BDLVIk2r.woff",
  "./icon-192.png",
  "./icon-512.png",
  "./manifest.webmanifest"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never intercept local API calls
  if (url.pathname.startsWith('/api/')) return;

  // Network-first for HTML navigations so deployed GitHub Pages updates load immediately without stale UI,
  // while falling back cleanly to cached index.html when offline!
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then((c) => c || new Response('', { status: 503 })))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => new Response('', { status: 503 }));
    })
  );
});
