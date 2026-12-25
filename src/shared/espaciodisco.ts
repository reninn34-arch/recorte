/** Qué se puede quitar para liberar espacio (ver main/limpieza.ts). */
export type QueLiberar = 'copias' | 'versiones'

export type EspacioLiberable = Record<QueLiberar, { archivos: number; bytes: number }>
