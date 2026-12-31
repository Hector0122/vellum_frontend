# Vellum

PWA para leer libros (EPUB) y manga (CBZ y PDF) en la tablet, el celular y la laptop: biblioteca, progreso, subrayados y notas, con sincronización entre dispositivos.

**https://vellum.hectorparamo.workers.dev** — ábrela en el celular y "Agregar a pantalla de inicio" para instalarla. Para sincronizar pide una clave personal (`SYNC_TOKEN` del Worker).

## Cómo está hecho

Todo vive en [`web/`](web/README.md): React DOM + Vite + [foliate-js](https://github.com/johnfactotum/foliate-js) para los EPUB, [pdf.js](https://github.com/mozilla/pdf.js) para los PDF, `vite-plugin-pwa` para que funcione sin internet. Los libros y el progreso viven en el dispositivo (IndexedDB); un Cloudflare Worker (`web/worker/`) sirve la PWA y sincroniza con D1 (progreso, subrayados, notas) y R2 (los archivos).

## En local

Requiere Node 26.

```sh
cd web
npm install
npm run dev       # Vite con recarga en vivo
```

Para probar también la sincronización con el Worker (D1 local, nada se sube):

```sh
echo 'SYNC_TOKEN=una-clave-de-prueba' > .dev.vars
npx wrangler d1 migrations apply vellum --local
npm run worker    # http://localhost:8787
```

Checks (los mismos que corre CI en cada PR):

```sh
cd web && npm run lint && npm test && npm run build
```

## Desplegar

Desde `web/`, con `wrangler login` hecho:

```sh
npx wrangler d1 migrations apply vellum --remote   # solo si hay migraciones nuevas en web/migraciones
npm run deploy                                     # compila la PWA y despliega el Worker
```

## Versión

La biblioteca muestra la versión abajo: `VITE_APP_VERSION` si llega del entorno; si no, `git describe --tags --always --dirty` al compilar.

## Licencia

MIT — ver [LICENSE](LICENSE)
