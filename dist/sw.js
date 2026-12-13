const CACHE = "povorot-shell-b11d83089c4d"
const SHELL = ["./","./index.html","./assets/index-DGmbGgDw.js","./assets/map-Bn3nCOea.js","./assets/index-B036TyFd.css","./assets/map-Do8bDHir.css","./assets/maplibre-gl-worker-C6xj8iGO.js","./apple-touch-icon.png","./icon-192.png","./icon-512.png","./licenses/lucide.txt","./licenses/maplibre-gl.txt","./licenses/openfreemap-liberty.txt","./manifest.webmanifest","./photos/bolshoi.jpg","./photos/danilovsky.jpg","./photos/gorky.jpg","./photos/market.jpg","./photos/moscow-city.jpg","./photos/tretyakov.jpg","./photos/vdnh.jpg","./photos/zaryadye.jpg"]
const local = path => new URL(path, self.registration.scope).href
const cachedURLs = new Set(SHELL.map(local))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...cachedURLs])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('povorot-shell-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE)
      return await cache.match(local('./index.html'), { ignoreVary: true }) || Response.error()
    }))
  } else if (cachedURLs.has(request.url)) {
    event.respondWith(caches.open(CACHE).then(async cache => await cache.match(request, { ignoreVary: true }) || fetch(request)))
  }
})
