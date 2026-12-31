// Archivos grandes (un tomo de manga pesa más de los 100 MB que Cloudflare acepta de un jalón): se suben por
// partes, y si se corta (sin internet, cerraste la app) sigue desde la última parte que llegó.

export const PARTE = 10 * 1024 * 1024 // R2 pide 5 MB o más por parte, todas iguales menos la última

type Parte = { partNumber: number; etag: string }
type Subida = { ruta: string; uploadId: string; partes: Parte[] }
type Api = (ruta: string, init?: RequestInit) => Promise<Response>
type Guardado = { leer(): Subida | null; guardar(s: Subida | null): void }

export async function subirPorPartes(api: Api, guardado: Guardado, ruta: string, archivo: Blob, avance: (fraccion: number) => void, parte = PARTE) {
  let s = guardado.leer()
  const retomada = s?.ruta === ruta
  if (!s || !retomada) {
    s = { ruta, uploadId: (await (await api(ruta, { method: 'POST' })).json()).uploadId, partes: [] }
    guardado.guardar(s)
  }
  const cuantas = Math.max(1, Math.ceil(archivo.size / parte))
  const conId = (r: string) => `${r}?subida=${encodeURIComponent(s!.uploadId)}`
  try {
    for (let n = 1; n <= cuantas; n++) {
      avance((n - 1) / cuantas)
      if (s.partes.some(p => p.partNumber === n)) continue
      const etag = (await (await api(conId(`${ruta}/${n}`), { method: 'PUT', body: archivo.slice((n - 1) * parte, n * parte) })).json()).etag
      s.partes.push({ partNumber: n, etag })
      guardado.guardar(s)
    }
    await api(conId(`${ruta}/fin`), { method: 'POST', body: JSON.stringify([...s.partes].sort((a, b) => a.partNumber - b.partNumber)) })
  } catch (e) {
    // El servidor dijo que no (p. ej. R2 olvidó una subida de hace días): la próxima empieza de cero.
    // Sin internet se conserva para seguir donde iba.
    if (e instanceof Rechazo) guardado.guardar(null)
    throw e
  }
  guardado.guardar(null)
  avance(1)
}

export class Rechazo extends Error {}
