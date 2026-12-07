-- Un registro por progreso de libro (id = huella del EPUB) o por subrayado (id = uuid).
-- `datos` es el JSON ya validado por el Worker; `actualizado` decide cuál gana.
CREATE TABLE registros (
  tipo TEXT NOT NULL CHECK (tipo IN ('progreso', 'subrayado')),
  id TEXT NOT NULL,
  actualizado INTEGER NOT NULL,
  datos TEXT NOT NULL,
  PRIMARY KEY (tipo, id)
);
