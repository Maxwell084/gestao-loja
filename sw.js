self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// Online-only: never cache credentials or business data.
self.addEventListener('fetch',()=>{});
