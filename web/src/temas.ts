export type Tema = 'claro' | 'sepia' | 'oscuro'

export const TEMAS: Record<Tema, { nombre: string; fondo: string; texto: string; enlace: string }> = {
  claro: { nombre: 'Claro', fondo: '#ffffff', texto: '#1f2933', enlace: '#2f5f99' },
  sepia: { nombre: 'Sepia', fondo: '#f4ecd8', texto: '#5f4b32', enlace: '#8a5a1c' },
  oscuro: { nombre: 'Oscuro', fondo: '#121212', texto: '#e4e0d8', enlace: '#9cc3ff' },
}

// Los mismos colores de subrayado que la app nativa (src/shared/theme/colors.ts)
export const COLORES = [
  { nombre: 'Amarillo', valor: '#F6D365' },
  { nombre: 'Verde', valor: '#8FD19E' },
  { nombre: 'Azul', valor: '#7FB3FF' },
  { nombre: 'Rosa', valor: '#F5A3B7' },
  { nombre: 'Morado', valor: '#C6A5FF' },
]

const CLAVE = 'vellum.tema'
export function temaGuardado(): Tema {
  try {
    const t = localStorage.getItem(CLAVE)
    if (t && t in TEMAS) return t as Tema
  } catch {}
  return 'sepia'
}
export function guardarTema(t: Tema) {
  try { localStorage.setItem(CLAVE, t) } catch {}
}

// CSS que foliate-js inyecta dentro del libro
export const cssDelLibro = (t: Tema) => {
  const { fondo, texto, enlace } = TEMAS[t]
  return `
    html { --theme-bg-color: ${fondo}; color-scheme: ${t === 'oscuro' ? 'dark' : 'light'}; background: ${fondo} !important; color: ${texto} !important; }
    body { background: transparent !important; color: inherit !important; }
    p, li, blockquote, dd { line-height: 1.5; text-align: justify; hyphens: auto; -webkit-hyphens: auto; widows: 2; orphans: 2; }
    a:link, a:visited { color: ${enlace} !important; }
    ${t === 'oscuro' ? 'img { filter: brightness(.85); }' : ''}
  `
}
