// El guion de la vista de «Explicativo 3D»: los tiempos y el sonido (la vista va sin sonido, pero el motor lo pide).
export const DURACION = 6
export const POSTER = 4.8
export const T = { foco: 0.3, iconos: [1.1, 1.45, 1.8], claro: 3.0, palabras: [0.25, 0.5, 0.75, 1.0, 1.25] }
export function sonido(M) {
  T.iconos.forEach((t) => M.toca('pop', t, { vol: 0.5 }))
  M.toca('subida', T.claro - 0.2, { vol: 0.4 })
}
