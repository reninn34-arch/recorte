/**
 * Atajos de teclado que se pueden cambiar: las acciones de una sola letra de la línea de tiempo. Un cambio dice
 * «la acción que va en V pasa a la X» (`{ v: 'x' }`): se guarda por la tecla de siempre y solo vale sin Ctrl.
 */
export const ACCIONES_ATAJO: { tecla: string; nombre: string }[] = [
  { tecla: 'v', nombre: 'Herramienta selección' },
  { tecla: 'c', nombre: 'Herramienta cuchilla' },
  { tecla: 'n', nombre: 'Recorte rodado' },
  { tecla: 'y', nombre: 'Deslizar el contenido' },
  { tecla: 'u', nombre: 'Desplazar el clip' },
  { tecla: 'h', nombre: 'Herramienta mano' },
  { tecla: 's', nombre: 'Dividir en el cabezal' },
  { tecla: 't', nombre: 'Añadir un texto' },
  { tecla: 'm', nombre: 'Poner una marca' },
  { tecla: 'i', nombre: 'Marcar entrada' },
  { tecla: 'o', nombre: 'Marcar salida' },
  { tecla: 'j', nombre: 'Atrás 5 s' },
  { tecla: 'k', nombre: 'Pausa' },
  { tecla: 'l', nombre: 'Reproducir / adelante 5 s' }
]

/** Letras que ya usan otros comandos (hasta el cabezal, congelar, cuadro, ir a un ángulo…): no se pueden dar a otra acción. */
const RESERVADAS = new Set(['f', 'q', 'w', 'e'])
const DE_SIEMPRE = new Set(ACCIONES_ATAJO.map((a) => a.tecla))

/** Los cambios válidos: letras a-z distintas, sin las reservadas, y sin pisar la tecla de otra acción que no se movió. */
export function normalizarAtajos(entrada: unknown): Record<string, string> {
  const crudo = entrada && typeof entrada === 'object' ? (entrada as Record<string, unknown>) : {}
  const cambios = Object.entries(crudo).filter(
    (par): par is [string, string] => DE_SIEMPRE.has(par[0]) && typeof par[1] === 'string' && /^[a-z]$/.test(par[1]) && par[1] !== par[0] && !RESERVADAS.has(par[1])
  )
  const salida: Record<string, string> = {}
  const usadas = new Set<string>()
  for (const [de, a] of cambios) {
    if (usadas.has(a)) continue
    // Su letra nueva no puede ser la de otra acción que sigue en su sitio.
    if (DE_SIEMPRE.has(a) && !cambios.some(([d2]) => d2 === a)) continue
    usadas.add(a)
    salida[de] = a
  }
  // Un ciclo roto (v→c y c→c ya descartado) no puede dejar dos acciones en la misma tecla: las usadas son únicas por construcción.
  return salida
}

/**
 * La tecla que se pulsó, vista como la tecla de siempre de esa acción: con `{ v: 'x' }`, X vale como V y V ya no hace
 * nada. Devuelve '' cuando la tecla quedó libre (su acción se fue a otra).
 */
export function traducirTecla(letra: string, atajos: Record<string, string> | undefined): string {
  if (!atajos || !/^[a-z]$/.test(letra)) return letra
  for (const [de, a] of Object.entries(atajos)) if (a === letra) return de
  return letra in atajos ? '' : letra
}
