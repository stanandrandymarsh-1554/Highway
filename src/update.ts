declare const __BUILD__: string;
/** Home Screen apps stay in memory for days, so check for a new deployment whenever the app comes back to the front. */
export function watchForUpdates(idle: () => boolean, btn: HTMLElement) {
  $build(); if (!import.meta.env.PROD) return;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  const check = async () => { try { const r = await fetch('/version.json?' + Date.now(), { cache: 'no-store' }); if (!r.ok) return; const { build } = await r.json(); if (build && build !== __BUILD__) { if (idle() && sessionStorage.getItem('tried') !== build) { sessionStorage.setItem('tried', build); location.reload(); } else btn.classList.add('on'); } } catch { /* offline */ } };
  btn.onclick = () => location.reload(); void check(); document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(); }); setInterval(() => { if (!document.hidden) void check(); }, 60000);
}
function $build() { const e = document.querySelector('#build'); if (e) e.textContent = 'Build ' + __BUILD__; }
