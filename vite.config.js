import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function offlineShell() {
  return {
    name: 'offline-quote-shell',
    apply: 'build',
    writeBundle({ dir }, bundle) {
      const files = [
        '/',
        '/branding/br-logo-horizontal.png',
        '/manifest.webmanifest',
        '/cotizador-aluxor/',
        '/cotizador-aluxor/history.js',
        ...readdirSync(join(dir, 'cotizador-aluxor/assets')).map(name => '/cotizador-aluxor/assets/' + name),
        ...Object.keys(bundle).filter(name => name.startsWith('assets/') && !name.endsWith('.map')).map(name => '/' + name),
      ];
      const worker = readFileSync('public/service-worker.js', 'utf8');
      const hash = createHash('sha256').update(worker);
      for (const file of files) {
        const path = file.endsWith('/') ? file + 'index.html' : file;
        hash.update(file).update(readFileSync(join(dir, path)));
      }
      const manifest = JSON.stringify({ files, revision: hash.digest('hex').slice(0, 16) });
      writeFileSync(join(dir, 'service-worker.js'), worker.replace('/* BUILD_SHELL */ null', manifest));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), offlineShell()],
  server: {
    host: '0.0.0.0',
    // Reject arbitrary Host headers; Vite still permits localhost and IPs.
    // For a trusted named local host, configure __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS.
    allowedHosts: [],
  },
});
