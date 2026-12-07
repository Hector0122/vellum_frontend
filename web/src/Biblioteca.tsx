import { useEffect, useMemo, useState } from 'react'
import { borrarLibro, listarLibros, type Libro } from './almacen.ts'
import { paraContinuar } from './metadatos.ts'

function Portada({ libro }: { libro: Libro }) {
  const url = useMemo(() => (libro.portada ? URL.createObjectURL(libro.portada) : null), [libro.portada])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
    ? <img className="portada" src={url} alt="" />
    : <div className="portada sin-portada" aria-hidden="true">{libro.titulo.slice(0, 1)}</div>
}

const porcentaje = (l: Libro) => Math.round((l.progreso?.fraccion ?? 0) * 100)

export function Biblioteca({ onAbrir, onImportar, aviso }: {
  onAbrir: (id: string) => void
  onImportar: (archivos: File[]) => void
  aviso?: string
}) {
  const [libros, setLibros] = useState<Libro[]>()
  const cargar = () => listarLibros().then(ls => setLibros(ls.sort((a, b) => (b.abierto ?? b.creado) - (a.abierto ?? a.creado))))
  useEffect(() => { cargar() }, [aviso])

  const continuar = libros && paraContinuar(libros)
  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    onImportar(Array.from(e.target.files ?? []))
    e.target.value = ''
  }
  const borrar = async (l: Libro) => {
    if (!confirm(`¿Quitar "${l.titulo}" de este dispositivo? Se borran también sus subrayados.`)) return
    await borrarLibro(l.id)
    cargar()
  }

  return (
    <main className="pantalla"
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); onImportar(Array.from(e.dataTransfer.files)) }}>
      <header>
        <h1>Vellum</h1>
        <label className="btn primario">
          Importar EPUB
          <input type="file" accept=".epub,application/epub+zip" multiple hidden onChange={elegir} />
        </label>
      </header>

      {aviso && <p className="aviso">{aviso}</p>}

      {continuar && (
        <button className="continuar" onClick={() => onAbrir(continuar.id)}>
          <Portada libro={continuar} />
          <span className="continuar-texto">
            <small>Continuar leyendo</small>
            <strong>{continuar.titulo}</strong>
            {continuar.autor && <span>{continuar.autor}</span>}
            <span className="barra-progreso"><span style={{ width: `${porcentaje(continuar)}%` }} /></span>
            <small>{porcentaje(continuar)}%</small>
          </span>
        </button>
      )}

      {libros?.length === 0 && (
        <p className="vacio">Tu biblioteca está vacía. Importa un EPUB desde este dispositivo, o compártelo a Vellum desde otra app.</p>
      )}

      <ul className="estante">
        {libros?.map(l => (
          <li key={l.id} className="libro-tarjeta">
            <button className="abrir" onClick={() => onAbrir(l.id)}>
              <Portada libro={l} />
              <strong>{l.titulo}</strong>
              {l.autor && <span className="autor">{l.autor}</span>}
              <span className="barra-progreso"><span style={{ width: `${porcentaje(l)}%` }} /></span>
            </button>
            <button className="quitar" onClick={() => borrar(l)} aria-label={`Quitar ${l.titulo}`}>✕</button>
          </li>
        ))}
      </ul>
      <p className="version">Vellum {import.meta.env.VITE_APP_VERSION}</p>
    </main>
  )
}
