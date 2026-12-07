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
