// Funciones puras sobre metadatos y la biblioteca (probadas en metadatos.test.ts).

// foliate-js da los textos como cadena o como mapa por idioma ({ en: 'Title', fr: 'Titre' })
type Texto = string | Record<string, string> | null | undefined
type Contribuidor = string | { name?: Texto } | null | undefined

export const textoDe = (t: Texto): string =>
  !t ? '' : typeof t === 'string' ? t.trim() : (Object.values(t)[0] ?? '').trim()

export const autoresDe = (a: Contribuidor | Contribuidor[]): string =>
  (Array.isArray(a) ? a : [a])
    .map(c => (typeof c === 'string' ? c.trim() : textoDe(c?.name)))
    .filter(Boolean)
    .join(', ')

// "Continuar leyendo": el último libro abierto que no está terminado
export const paraContinuar = <L extends { abierto?: number; progreso?: { fraccion: number } }>(libros: L[]) =>
  libros
    .filter(l => l.abierto && (l.progreso?.fraccion ?? 0) < 0.995)
    .sort((a, b) => b.abierto! - a.abierto!)[0]

// id estable del libro: el mismo archivo da el mismo id en cualquier dispositivo
export async function huella(datos: ArrayBuffer) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', datos))
  return Array.from(h.slice(0, 16), b => b.toString(16).padStart(2, '0')).join('')
}

// La de un manga: huella de las huellas de cada pedazo, para no meter cientos de MB en la memoria de la tablet.
export async function huellaPorPartes(archivo: Blob, parte = 8 * 1024 * 1024) {
  const partes: Uint8Array<ArrayBuffer>[] = []
  for (let i = 0; i < archivo.size; i += parte)
    partes.push(new Uint8Array(await crypto.subtle.digest('SHA-256', await archivo.slice(i, i + parte).arrayBuffer())))
  return huella(await new Blob(partes).arrayBuffer())
}
