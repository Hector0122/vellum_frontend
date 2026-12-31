import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// versión visible en la app, como en viñeta: VITE_APP_VERSION si llega del entorno; si no, git describe (tag o commit)
process.env.VITE_APP_VERSION ??= (() => {
  try { return execSync('git describe --tags --always --dirty', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return 'dev' }
})()

export default defineConfig({
  plugins: [
    react(),
    {
      // pdf.js pide por su nombre lo que decodifica JPEG 2000 y JBIG2, comunes en mangas escaneados (src/pdf.ts)
      name: 'pdfjs-wasm',
      apply: 'build',
      generateBundle() {
        for (const f of ['openjpeg.wasm', 'jbig2.wasm', 'qcms_bg.wasm'])
          this.emitFile({ type: 'asset', fileName: `pdfjs/${f}`, source: readFileSync(new URL(`node_modules/pdfjs-dist/wasm/${f}`, import.meta.url)) })
      },
    },
    VitePWA({
      strategies: 'injectManifest', // service worker propio (src/sw.ts) para recibir libros compartidos
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate', // la nueva versión se instala sola la próxima vez que abres la app
      injectRegister: 'auto',
      manifest: {
        name: 'Vellum',
        short_name: 'Vellum',
        description: 'Tus libros y mangas, en la tablet, el celular y la laptop',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        theme_color: '#F5A623', // primary de la marca vellum (arcd_kit)
        background_color: '#FFFFFF',
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Android: aparece en "Compartir" con la PWA instalada
        share_target: {
          action: '/compartir',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'libro', accept: ['application/epub+zip', '.epub', 'application/vnd.comicbook+zip', 'application/x-cbz', '.cbz', 'application/pdf', '.pdf'] }] },
        },
        // escritorio (Chrome/Edge): "Abrir con Vellum" para archivos .epub, .cbz y .pdf
        file_handlers: [{ action: '/', accept: { 'application/epub+zip': ['.epub'], 'application/vnd.comicbook+zip': ['.cbz'], 'application/pdf': ['.pdf'] } }],
        launch_handler: { client_mode: 'focus-existing' },
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        globIgnores: ['assets/pdf*'], // pdf.js se guarda al abrir el primer PDF (src/sw.ts)
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
})
