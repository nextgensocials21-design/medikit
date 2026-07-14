// This script acts as a safety net for browsers stuck on the old Service Worker cache.
// If the browser tries to load an old, deleted JavaScript file, Vercel will serve this file instead.
// It will gracefully force the browser to reload, fetching the new uncached app!

console.log("MediKids: Old cache detected. Automatically updating...");

// Wait 1.5 seconds to give the background sw.js self-destruct script time to finish
setTimeout(() => {
  window.location.reload();
}, 1500);
