import { useEffect, useState } from 'react'
import { actualizarLibro, archivosAqui, borrarArchivo, type Libro } from './almacen.ts'
import { serieIdDe, tituloDe, type Manga } from './manga.ts'
import { leerClave, quitarLibro } from './sincronizar.ts'

const numero = (t: string) => { const n = Number(t.replace(',', '.')); return t.trim() && Number.isFinite(n) && n >= 0 && n < 1e4 ? n : null }

// Corregir de qué serie y tomo es (sale del nombre del archivo, que a veces viene mal) y quitarlo.
export function OpcionesManga({ libro, onCerrar, onCambio }: { libro: Libro; onCerrar: () => void; onCambio: () => void }) {
  const m = libro.manga!
  const [serie, setSerie] = useState(m.serie)
  const [tomo, setTomo] = useState(m.tomo?.toString() ?? '')
  const [capitulo, setCapitulo] = useState(m.capitulo?.toString() ?? '')
  const [autor, setAutor] = useState(m.autor)
  const [aqui, setAqui] = useState(false)
  useEffect(() => { archivosAqui().then(s => setAqui(s.has(libro.id))) }, [libro.id])

  const hacer = async (f: () => Promise<unknown>) => { await f(); onCambio(); onCerrar() }
  const guardar = () => hacer(async () => {
    const nombre = serie.trim()
    const manga: Manga = {
      ...m, serie: nombre, serieId: nombre === m.serie ? m.serieId : serieIdDe(nombre, m.id),
      tomo: numero(tomo), capitulo: numero(capitulo), autor: autor.trim(), actualizado: Date.now(),
    }
    await actualizarLibro(m.id, { manga, titulo: tituloDe(manga), autor: manga.autor })
  })
  const borrar = () => {
    const donde = leerClave() ? 'de todos tus dispositivos' : 'de este dispositivo'
    if (confirm(`¿Borrar "${libro.titulo}" ${donde}?`)) hacer(() => quitarLibro(libro.id))
  }

  return (
    <div className="panel" onClick={onCerrar}>
      <form className="hoja-inferior opciones" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); if (serie.trim()) guardar() }}>
        <label className="campo">Serie<input value={serie} onChange={e => setSerie(e.target.value)} maxLength={300} required /></label>
        <div className="campos">
          <label className="campo">Tomo<input value={tomo} onChange={e => setTomo(e.target.value)} inputMode="decimal" /></label>
          <label className="campo">Capítulo<input value={capitulo} onChange={e => setCapitulo(e.target.value)} inputMode="decimal" /></label>
        </div>
        <label className="campo">Autor<input value={autor} onChange={e => setAutor(e.target.value)} maxLength={300} /></label>
        <div className="acciones">
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button className="btn primario">Guardar</button>
        </div>
        <div className="acciones quitar-manga">
          {aqui && libro.enNube && <button type="button" className="btn" onClick={() => hacer(() => borrarArchivo(libro.id))}>Quitar solo de aquí</button>}
          <button type="button" className="btn peligro" onClick={borrar}>Borrar</button>
        </div>
      </form>
    </div>
  )
}
