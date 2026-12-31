import { defineConfig } from 'vite';
const build = (process.env.WORKERS_CI_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA || '').slice(0, 7) || new Date().toISOString().slice(0, 16).replace('T', ' ');
export default defineConfig({
  define: { __BUILD__: JSON.stringify(build) },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 },
  plugins: [{ name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) }); } }],
});
