-- La ficha de cada tomo de manga (serie, tomo, sentido, páginas): el JSON ya validado por el Worker.
-- Se guarda cuando el archivo ya está completo en R2 (`mangas/<id>`, su portada en `portadas/<id>`),
-- así que estar aquí quiere decir que se puede bajar. `actualizado` decide cuál gana.
CREATE TABLE mangas (
  id TEXT PRIMARY KEY,
  actualizado INTEGER NOT NULL,
  datos TEXT NOT NULL
);
