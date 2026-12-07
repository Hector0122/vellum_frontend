# Vellum web (PWA)

Lector de EPUB local, tipo Kindle, para celular y laptop. Usa [foliate-js](https://github.com/johnfactotum/foliate-js) para leer.
Todo vive en el dispositivo (IndexedDB): libros, progreso, subrayados, notas y tema. No hay cuenta ni servidor.

```sh
npm install
npm run dev       # desarrollo
npm run build     # tsc + build con service worker (offline)
npm run preview   # sirve dist/ como en producción
npm run lint      # oxlint
npm test          # node --test
```

## Cómo entran los libros

- Botón **Importar EPUB** (o arrastrar el archivo a la ventana).
- **Compartir → Vellum** en Android, con la PWA instalada (Web Share Target, `POST /compartir`).
- **Abrir con → Vellum** en escritorio, con la PWA instalada (`file_handlers` en Chrome/Edge).

El id de cada libro es la huella SHA-256 del archivo: el mismo EPUB no se duplica y tiene el mismo id en cualquier dispositivo.

## Versión

La biblioteca muestra la versión abajo (`VITE_APP_VERSION`; si no llega del entorno, `git describe --tags --always --dirty`).

## Sincronización (Cloudflare Worker + D1)

Entre dispositivos viajan solo el progreso, los subrayados y las notas; cada EPUB se queda en su dispositivo
(el id del libro es la huella del archivo, así que el mismo EPUB se reconoce en todos lados).
No hay cuentas: una clave personal (`SYNC_TOKEN`) que escribes una vez en cada dispositivo, como en viñeta.
El mismo Worker sirve la PWA (`worker/index.ts`, `wrangler.jsonc`, `migraciones/`).

Probar en local (D1 local, nada se sube):

```sh
echo 'SYNC_TOKEN=una-clave-de-prueba' > .dev.vars        # .dev.vars no se versiona
npx wrangler d1 migrations apply vellum --local
npm run worker                                           # build + wrangler dev en http://localhost:8787
```

Desplegar (una sola vez lo primero, luego solo `npm run deploy`):

```sh
npx wrangler login
npx wrangler d1 create vellum                    # copia el database_id a wrangler.jsonc
npx wrangler d1 migrations apply vellum --remote
npx wrangler secret put SYNC_TOKEN               # tu clave; la misma que escribirás en cada dispositivo
npm run deploy
```
