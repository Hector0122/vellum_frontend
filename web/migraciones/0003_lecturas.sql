-- Cuánto lees, por dispositivo, libro y día. `segundos` es el total de ese día en ese dispositivo
-- (no lo que se suma), así que recibirlo dos veces no cambia nada.
-- `avisado` = el `actualizado` que Veya ya recibió; si es menor, falta avisarle.
CREATE TABLE lecturas (
  dispositivo TEXT NOT NULL,
  libro_id TEXT NOT NULL,
  fecha TEXT NOT NULL,
  titulo TEXT NOT NULL,
  autor TEXT NOT NULL,
  segundos INTEGER NOT NULL,
  fraccion REAL NOT NULL,
  capitulo TEXT NOT NULL,
  terminado INTEGER NOT NULL,
  actualizado INTEGER NOT NULL,
  avisado INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dispositivo, libro_id, fecha)
);
