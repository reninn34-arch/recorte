import type { CapaGrafico, FormaCapa, Grafico, GrupoCapa, TextoCapa } from './grafico'

export const duracionTarjeta = (id: string) => id === 'comparacion' ? 5.6 : 3

// El cabezal de cada parte arranca a una hora distinta. Sincronizar las claves
// con el tiempo de la tarjeta mantiene los textos anclados al panel al acercar.
export function recorridoComparacion(largo: number, retraso: number, ancho: number) {
  const poses = [[0.29, 0, 1], [0.375, 0.08, 1.12], [0.65, 0.08, 1.12], [4.4/5.6, -0.08, 1.12]]
    .filter(([t]) => t * largo >= retraso - 0.001)
  return {
    x: poses.map(([t, x]) => ({ f: t * largo - retraso, v: 0.5 + x * ancho })),
    ancho: poses.map(([t, , escala]) => ({ f: t * largo - retraso, v: ancho * escala }))
  }
}

const azul = '#28b6ff'
const blanco = '#f8faff'
const tinta = '#151829'

function caja(x: number, y: number, ancho: number, alto: number, relleno: string, radio = 22): FormaCapa {
  return { tipo: 'forma', forma: 'rectangulo', x, y, ancho, alto, relleno, radio }
}

function texto(nombre: string, contenido: string, x: number, y: number, tamano: number, color = blanco, peso = 700): TextoCapa {
  return { tipo: 'texto', nombre, texto: contenido, x, y, tamano, color, peso }
}

function grupo(nombre: string, retraso: number, capas: CapaGrafico[], entrada: GrupoCapa['entrada'] = 'fundido'): GrupoCapa {
  return { tipo: 'grupo', nombre, x: capas[0].x, y: capas[0].y, capas, entrada, retraso }
}

function panel(x: number, lado: number): CapaGrafico[] {
  const pie = 210 + lado / 2
  return [
    { ...caja(x, pie, lado * 0.82, 18, '#4469ff'), nombre: 'Halo inferior', desenfoque: 22, opacidad: 0.85 },
    { ...caja(x, 210, lado, lado, '#101122', 34), nombre: 'Panel', relleno2: '#060711', angulo: 180,
      borde: 2, colorBorde: '#252b49', brilloDentro: 0.26, colorBrilloDentro: '#233777' },
    { ...caja(x, pie - 7, lado * 0.86, 9, '#466bff'), nombre: 'Reflejo', desenfoque: 9, brillo: 0.7, colorBrillo: '#376bff' },
    { ...caja(x, pie - 2, lado * 0.8, 2, '#9fbaff'), nombre: 'Luz del borde', opacidad: 0.78 }
  ]
}

function tarjeta(id: string, nombre: string, ancho: number, capas: CapaGrafico[]) {
  const grafico: Grafico = { disposicion: 'columna', alinear: 'centro', separacion: 0,
    margenX: 0, margenY: 0, elementos: [], lienzo: { ancho, alto: 420 }, capas }
  return { id, nombre, grafico }
}

// Los grupos definen los tiempos de entrada. Sus hijos se editan en Gráficos.
export const TARJETAS = [
  tarjeta('comparacion', 'Comparación luminosa', 860, [
    grupo('Opción izquierda', 0, [...panel(222, 390), texto('Muestra izquierda', 'Aa', 222, 157, 154, blanco, 400)], 'despliegue'),
    grupo('Opción derecha', 0.70, [...panel(638, 390),
      { ...texto('Muestra derecha', 'aa', 638, 164, 160, azul, 400), fuente: 'coiny' }], 'despliegue'),
    ...[222, 638].flatMap((x, i): CapaGrafico[] => [
      { ...texto('Título', i ? 'Más llamativa' : 'Más finita', x, 285, 23), anchoMax: 334,
        entrada: 'fundido', retraso: 0.33 + i * 0.7 },
      { ...texto('Detalle', i ? 'para el texto destacado' : 'para el texto de apoyo', x, 325, 18, '#c1c6db', 400),
        anchoMax: 334, entrada: 'fundido', retraso: i ? 4.4 : 2.1 }
    ])
  ]),
  tarjeta('ficha', 'Ficha verificada', 540, [
    { ...caja(270, 210, 500, 360, '#10203c', 28), nombre: 'Panel azul', relleno2: '#108cce', angulo: 135,
      brilloDentro: 0.38, colorBrilloDentro: '#108ada', borde: 4, colorBorde: azul, entrada: 'pop' },
    grupo('Mensaje', 0.17, [
      texto('Etiqueta', 'IDEA CLAVE', 142, 109, 17, '#a0e4ff'),
      { ...texto('Titular', 'El contraste dirige\nla mirada.', 270, 208, 39), anchoMax: 410 },
      { ...texto('Detalle', 'Destaca una idea a la vez.', 270, 304, 22, '#dcf5ff', 400), anchoMax: 410 }
    ]),
    grupo('Verificación', 0.44, [
      { ...caja(456, 97, 68, 68, '#119ff4'), forma: 'circulo', brillo: 0.45, colorBrillo: azul },
      { ...caja(447, 101, 17, 6, blanco), giro: 45 }, { ...caja(462, 96, 31, 6, blanco), giro: -45 }
    ], 'pop')
  ]),
  tarjeta('comentarios', 'Caja de comentarios', 526, [
    grupo('Conversación', 0, [
      { ...caja(263, 210, 490, 350, '#ffffff', 38), sombra: 0.38 },
      texto('Encabezado', 'Comentarios', 263, 78, 26, tinta),
      ...[146, 202].flatMap((y, i) => [caja(71, y, 35, 35, '#ccd0da'), caja(102 + (i ? 91 : 124), y, i ? 182 : 248, 13, '#e3e5eb')]),
      { ...caja(223, 315, 358, 78, '#fafafa', 39), borde: 2, colorBorde: '#dfe1e7' }
    ], 'pop'),
    { ...texto('Respuesta', 'TIPOGRAFÍA', 223, 315, 32, tinta), anchoMax: 330, entrada: 'fundido', retraso: 0.28 },
    grupo('Enviar', 0.52, [
      { ...caja(451, 315, 75, 75, '#119ff4'), forma: 'circulo' },
      caja(451, 315, 5, 34, blanco), { ...caja(444, 306, 21, 5, blanco), giro: -45 },
      { ...caja(458, 306, 21, 5, blanco), giro: 45 }
    ], 'pop')
  ]),
  tarjeta('accion', 'Llamada a la acción', 430, [
    grupo('Panel luminoso', 0, panel(215, 380), 'despliegue'),
    grupo('Palabra destacada', 0.54, [
      texto('Indicación', 'Comenta la palabra', 215, 78, 19, blanco, 400),
      { ...texto('Palabra', 'tipografía', 215, 143, 55, azul, 400), fuente: 'coiny', anchoMax: 342 }
    ]),
    grupo('Detalle', 0.8, [
      { ...texto('Recurso', 'Guía de estilos', 215, 238, 22, '#d8dcf2', 400), anchoMax: 322 },
      caja(215, 274, 276, 1, '#292e48')
    ]),
    grupo('Botón', 1.05, [
      { ...caja(215, 335, 290, 56, '#262b45', 28), relleno2: '#161a2d', angulo: 180, borde: 1, colorBorde: '#393f61' },
      { ...texto('Acción', 'Comentar', 215, 335, 20), anchoMax: 264 }
    ], 'pop')
  ])
]
