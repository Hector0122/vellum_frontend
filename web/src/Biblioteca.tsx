import { useEffect, useMemo, useState } from 'react'
import { mdiArrowLeft, mdiBookOpenPageVariantOutline, mdiBookPlusOutline, mdiClose, mdiCloudDownloadOutline, mdiDotsVertical, mdiKeyVariant, mdiSync, mdiWeatherNight, mdiWeatherSunny } from '@mdi/js'
import { Icon } from './Icon.tsx'
import { cambiarModo, useModo } from './modo.ts'
import { archivosAqui, listarLibros, type Libro } from './almacen.ts'
import { estante, etiquetaDe } from './manga.ts'
import { paraContinuar } from './metadatos.ts'
import { OpcionesManga } from './OpcionesManga.tsx'
import { ClaveIncorrecta, guardarClave, leerClave, quitarLibro, sincronizar, subirMangas } from './sincronizar.ts'

function Portada({ libro }: { libro: Libro }) {
  const url = useMemo(() => (libro.portada ? URL.createObjectURL(libro.portada) : null), [libro.portada])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
    ? <img className="portada" src={url} alt="" />
    : <div className="portada sin-portada" aria-hidden="true">{libro.titulo.slice(0, 1)}</div>
}

// Android no reconoce .cbz en todos los teléfonos y lo muestra como archivo suelto (octet-stream)
const ACEPTA = '.epub,.cbz,.pdf,application/epub+zip,application/pdf,application/vnd.comicbook+zip,application/x-cbz,application/zip,application/octet-stream'

const porcentaje = (l: Libro) => Math.round((l.progreso?.fraccion ?? 0) * 100)

export function Biblioteca({ serie, onAbrir, onSerie, onSalir, onImportar, aviso }: {
  serie: string | null // la que está abierta; null = toda la biblioteca
  onAbrir: (id: string) => void
  onSerie: (serieId: string) => void
  onSalir: () => void
  onImportar: (archivos: File[]) => void
  aviso?: string
}) {
  const [libros, setLibros] = useState<Libro[]>()
  const modo = useModo()
  const [aqui, setAqui] = useState(new Set<string>()) // mangas ya bajados en este dispositivo
  const [opciones, setOpciones] = useState<Libro | null>(null)
  const cargar = async () => { const [ls, a] = await Promise.all([listarLibros(), archivosAqui()]); setAqui(a); setLibros(ls) }
  useEffect(() => { cargar() }, [aviso])

  const continuar = libros && paraContinuar(libros)
  const elegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    onImportar(Array.from(e.target.files ?? []))
    e.target.value = ''
  }
  const borrar = async (l: Libro) => {
    const donde = leerClave() ? 'de todos tus dispositivos' : 'de este dispositivo'
    if (!confirm(`¿Quitar "${l.titulo}" ${donde}? Sus subrayados se guardan y vuelven si lo importas otra vez.`)) return
    await quitarLibro(l.id)
    cargar()
  }

  const lugares = libros && estante(libros)
  // si a la serie solo le queda un tomo (borraste los demás), se ve igual aquí
  const abierta = serie && lugares?.find(l => ('tomos' in l ? l.serieId : l.libro.manga?.serieId) === serie)
  const tomos = abierta ? ('tomos' in abierta ? abierta.tomos : [abierta.libro]) : []

  const tarjeta = (l: Libro, titulo = l.titulo) => (
    <li key={l.id} className="libro-tarjeta">
      <button className="abrir" onClick={() => onAbrir(l.id)}>
        <Portada libro={l} />
        <strong>{titulo}</strong>
        {l.autor && !serie && <span className="autor">{l.autor}</span>}
        <span className="barra-progreso"><span style={{ width: `${porcentaje(l)}%` }} /></span>
        {l.manga && !aqui.has(l.id) && <small className="sin-bajar"><Icon path={mdiCloudDownloadOutline} size={16} />Se baja al abrirlo</small>}
      </button>
      {l.manga
        ? <button className="quitar" onClick={() => setOpciones(l)} aria-label={`Opciones de ${l.titulo}`}><Icon path={mdiDotsVertical} size={18} /></button>
        : <button className="quitar" onClick={() => borrar(l)} aria-label={`Quitar ${l.titulo}`}><Icon path={mdiClose} size={18} /></button>}
    </li>
  )
  const hoja = opciones && <OpcionesManga libro={opciones} onCerrar={() => setOpciones(null)} onCambio={cargar} />

  if (serie) return (
    <main className="pantalla">
      <header>
        <button className="icono-btn" onClick={onSalir} aria-label="Volver a la biblioteca"><Icon path={mdiArrowLeft} /></button>
        <h1 className="titulo-serie">{tomos[0]?.manga?.serie}</h1>
      </header>
      {libros && !tomos.length && <p className="vacio">Ya no hay tomos de esta serie.</p>}
      <ul className="estante">{tomos.map(l => tarjeta(l, etiquetaDe(l.manga!) || l.titulo))}</ul>
      {hoja}
    </main>
  )

  return (
    <main className="pantalla"
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); onImportar(Array.from(e.dataTransfer.files)) }}>
      <header>
        <h1 className="wordmark">Vellum</h1>
        <button className="icono-btn" onClick={() => cambiarModo(modo === 'dark' ? 'light' : 'dark')}
          aria-label={modo === 'dark' ? 'Modo claro' : 'Modo oscuro'} title={modo === 'dark' ? 'Modo claro' : 'Modo oscuro'}>
          <Icon path={modo === 'dark' ? mdiWeatherSunny : mdiWeatherNight} />
        </button>
        <label className="btn primario">
          <Icon path={mdiBookPlusOutline} size={18} />
          Importar
          <input type="file" accept={ACEPTA} multiple hidden onChange={elegir} />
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
        <p className="vacio"><Icon path={mdiBookOpenPageVariantOutline} size={48} />Tu biblioteca está vacía. Importa un EPUB, o un manga en CBZ o PDF, desde este dispositivo, o compártelo a Vellum desde otra app.</p>
      )}

      <ul className="estante">
        {lugares?.map(l => 'libro' in l ? tarjeta(l.libro) : (
          <li key={l.serieId} className="libro-tarjeta">
            <button className="abrir" onClick={() => onSerie(l.serieId)}>
              <Portada libro={paraContinuar(l.tomos) ?? l.tomos[0]} />
              <strong>{l.serie}</strong>
              <span className="autor">{l.tomos.length} {l.tomos.every(t => t.manga!.tomo === null) ? 'capítulos' : 'tomos'}</span>
            </button>
          </li>
        ))}
      </ul>
      {libros && <Sincronizacion cuantos={libros.length} onCambio={cargar} />}
      <p className="version">Vellum {import.meta.env.VITE_APP_VERSION}</p>
      {hoja}
    </main>
  )
}

const VEYA = 'https://veya.hectorparamo.workers.dev'

type Estado = 'sincronizando' | 'al-dia' | 'sin-internet' | 'clave-incorrecta'
const TEXTOS: Record<Estado, string> = {
  sincronizando: 'Sincronizando…',
  'al-dia': 'Libros, progreso, subrayados y notas al día',
  'sin-internet': 'Sin conexión: se sincroniza cuando vuelva el internet',
  'clave-incorrecta': 'La clave no es correcta',
}

// Como en viñeta: sin cuenta, una clave personal (la misma en todos tus dispositivos). También viajan los EPUB.
function Sincronizacion({ cuantos, onCambio }: { cuantos: number; onCambio: () => void }) {
  const [clave, setClave] = useState(leerClave)
  const [escrita, setEscrita] = useState('')
  const [estado, setEstado] = useState<Estado>('sincronizando')
  const [porElegir, setPorElegir] = useState<string[]>([])
  const [subida, setSubida] = useState('')

  const ahora = async (c: string) => {
    setEstado('sincronizando')
    try {
      const { subrayados, progresos, libros, porElegir } = await sincronizar(c)
      setEstado('al-dia')
      setPorElegir(porElegir)
      if (subrayados.length || progresos.length || libros) onCambio()
      await subirMangas(c, setSubida) // al final: pesan, y lo demás ya quedó al día
    } catch (e) {
      setEstado(e instanceof ClaveIncorrecta ? 'clave-incorrecta' : 'sin-internet')
    }
    setSubida('')
  }
  // al abrir la biblioteca (también al salir del lector) y al importar o quitar libros
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (clave) ahora(clave) }, [clave, cuantos])

  return (
    <section className="sincro" aria-live="polite">
      {clave ? <>
        <p>{subida || TEXTOS[estado]}</p>
        {porElegir.length > 0 && (
          <p>Veya no sabe cuál es {porElegir.map(t => `«${t}»`).join(', ')}. <a href={VEYA} target="_blank" rel="noreferrer">Elígelo en Veya</a> y tu lectura pasa sola.</p>
        )}
        <div className="acciones-sincro">
          <button className="btn" onClick={() => ahora(clave)} disabled={estado === 'sincronizando' || !!subida}><Icon path={mdiSync} size={18} />Sincronizar ahora</button>
          <button className="btn" onClick={() => { guardarClave(null); setClave(null) }}><Icon path={mdiKeyVariant} size={18} />Cambiar clave</button>
        </div>
      </> : <>
        <label className="campo">Clave de sincronización
          <input value={escrita} onChange={e => setEscrita(e.target.value)} autoComplete="off" autoCapitalize="none"
            spellCheck={false} placeholder="La misma en todos tus dispositivos" />
        </label>
        <button className="btn" disabled={!escrita.trim()}
          onClick={() => { const c = escrita.trim(); guardarClave(c); setEscrita(''); setClave(c) }}>Conectar</button>
      </>}
    </section>
  )
}
