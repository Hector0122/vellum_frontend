-- Libros quitados en algún dispositivo (id = huella del EPUB). Los otros dispositivos los quitan al sincronizar,
-- salvo que los hayan importado después de `borrado`. Volver a subir el libro borra la marca.
CREATE TABLE libros_borrados (
  id TEXT PRIMARY KEY,
  borrado INTEGER NOT NULL
);
