import type { Escena, Pintura, PinturaCapa, ZonaPintura } from './escena'

/**
 * El pintor del motor: pinta una Escena (escena.ts) con la tarjeta gráfica (WebGL2), en un canvas de la página o en uno
 * fuera de pantalla. Es el mismo para el monitor y para el MP4: lo que cambia es solo de dónde salen las imágenes de cada
 * fuente (un <video> que se reproduce, o el cuadro exacto que se exporta).
 *
 * Cada clip pasa por tres pasos, como en el MP4:
 *  1. «clip»: de qué parte de la fuente sale cada píxel del cuadro (zoom, encuadre, cámara) y su color.
 *  2. «desenfoque»: gaussiano en dos pasadas (horizontal y vertical), si lo lleva; el color, el doble (como en 4:2:0).
 *  3. «poner»: Transformar (escala, giro, posición) y el recorte sobre negro, con su opacidad sobre lo de debajo.
 */

/** Una imagen ya en la tarjeta (un cuadro YUV convertido aquí): se usa tal cual, sin volver a subirla. */
export interface TexturaFuente {
  textura: WebGLTexture
  ancho: number
  alto: number
}

/** Una imagen de una fuente que WebGL puede leer. */
export type ImagenFuente = TexImageSource | TexturaFuente

/**
 * Una imagen en crudo, como la manda la exportación: RGBA (con transparencia) o YUV 4:2:0 en BT.709 de rango limitado
 * (los planos Y, U y V seguidos), que es como sale del decodificador y pesa menos de la mitad.
 */
export interface ImagenCruda {
  ancho: number
  alto: number
  datos: Uint8Array
  formato?: 'rgba' | 'yuv420p'
  /**
   * Una imagen que no cambia (una foto, un logo, un rótulo quieto): la primera vez llega con sus datos y se queda en la
   * tarjeta con este nombre; las siguientes llega sin datos (vacía) y se usa la guardada.
   */
  fija?: string
}

/** Un LUT 3D (como Lut3D de src/shared/lut.ts): puntos por lado y r, g, b de 0 a 1 con el rojo variando más rápido. */
export interface LutPintor {
  tamano: number
  datos: Float32Array | number[]
}

const VERTICE = `#version 300 es
in vec2 p;
out vec2 q;
out vec2 g;
void main() {
  // q: 0 a 1 con el origen arriba a la izquierda (como los píxeles del cuadro); g: como las texturas de los lienzos.
  q = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  g = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`

const CLIP = `#version 300 es
precision highp float;
in vec2 q;
out vec4 color;
uniform sampler2D fuente;
uniform highp sampler2D curvas;
uniform highp sampler3D lut;
uniform bool conLut;
uniform float nLut;
uniform float intensidadLut;
uniform vec2 cuadro;
uniform vec4 ventana;
uniform vec4 destino;
uniform vec4 vista;
uniform bool conCurvas;
uniform float nCurva;
uniform vec3 eq;
uniform bool conMatriz;
uniform mat3 matriz;
uniform bool invertir;
uniform bool conZona;
uniform vec3 zonaSel;
uniform vec3 zonaCambio;
// La separación RGB: cuántos píxeles del cuadro se corren el rojo (a la izquierda) y el azul (a la derecha).
uniform float rgbPx;

float suaveZona(float p) { return p <= 0.0 ? 0.0 : p >= 1.0 ? 1.0 : p * p * (3.0 - 2.0 * p); }
float matizDe(vec3 c, float mx, float cr) {
  float h = mx == c.r ? mod((c.g - c.b) / cr, 6.0) : mx == c.g ? (c.b - c.r) / cr + 2.0 : (c.r - c.g) / cr + 4.0;
  return mod(h * 60.0 + 360.0, 360.0);
}
// El color por zonas, como colorZona (src/shared/timeline/color.ts): zonaSel = tono, ancho y suavidad de la zona;
// zonaCambio = giro del tono, saturación y luz.
vec3 colorZona(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float cr = mx - mn;
  if (cr < 1e-6) return c;
  float h = matizDe(c, mx, cr);
  float d = abs(mod(h - zonaSel.x + 540.0, 360.0) - 180.0);
  float borde = max(1.0, zonaSel.y * (0.2 + 1.8 * zonaSel.z));
  float porTono = d <= zonaSel.y ? 1.0 : 1.0 - suaveZona((d - zonaSel.y) / borde);
  float w = porTono * suaveZona((cr / mx - 0.04) / 0.16);
  if (w <= 0.0) return c;
  float l = (mx + mn) / 2.0;
  float s = cr / (1.0 - abs(2.0 * l - 1.0));
  h = mod(h + zonaCambio.x * w + 360.0, 360.0);
  s = clamp(s * (1.0 + zonaCambio.y * w), 0.0, 1.0);
  l = clamp(l + zonaCambio.z * w * (zonaCambio.z > 0.0 ? 1.0 - l : l) * 0.8, 0.0, 1.0);
  float C = (1.0 - abs(2.0 * l - 1.0)) * s;
  float X = C * (1.0 - abs(mod(h / 60.0, 2.0) - 1.0));
  float m = l - C / 2.0;
  vec3 q = h < 60.0 ? vec3(C, X, 0.0) : h < 120.0 ? vec3(X, C, 0.0) : h < 180.0 ? vec3(0.0, C, X) : h < 240.0 ? vec3(0.0, X, C) : h < 300.0 ? vec3(X, 0.0, C) : vec3(C, 0.0, X);
  return q + m;
}

float enCurva(float v, int canal) {
  float x = clamp(v, 0.0, 1.0) * (nCurva - 1.0);
  int i = int(min(nCurva - 2.0, floor(x)));
  float a = texelFetch(curvas, ivec2(i, 0), 0)[canal];
  float b = texelFetch(curvas, ivec2(i + 1, 0), 0)[canal];
  return a + (b - a) * (x - float(i));
}

// El color del clip en un punto del cuadro final (0 a 1), antes de la cámara: la cadena de color del MP4.
vec3 colorEn(vec2 en) {
  vec2 p = (vista.xy + en * vista.zw) * cuadro;
  vec2 d = (p - destino.xy) / destino.zw;
  if (d.x < 0.0 || d.y < 0.0 || d.x > 1.0 || d.y > 1.0) return vec3(0.0);
  vec3 c = texture(fuente, ventana.xy + d * ventana.zw).rgb;
  // El LUT del clip (trilineal, como lut3d de FFmpeg), mezclado con el original según su intensidad.
  if (conLut) c = mix(c, texture(lut, clamp(c, 0.0, 1.0) * ((nLut - 1.0) / nLut) + 0.5 / nLut).rgb, intensidadLut);
  if (conCurvas) c = vec3(enCurva(c.r, 0), enCurva(c.g, 1), enCurva(c.b, 2));
  if (eq != vec3(0.0, 1.0, 1.0)) {
    // Como eq de FFmpeg: sobre YUV (BT.709, rango de video: el MP4 sale en BT.709 y FFmpeg ya convierte al leer), la luz
    // se estira desde el gris y el color desde el centro.
    float y = 0.0627451 + dot(c, vec3(0.182586, 0.614231, 0.0620071));
    float u = 0.501961 + dot(c, vec3(-0.100644, -0.338572, 0.439216));
    float v = 0.501961 + dot(c, vec3(0.439216, -0.398942, -0.0402738));
    y = clamp((y - 0.5) * eq.y + 0.5 + eq.x, 0.0, 1.0);
    u = clamp((u - 0.501961) * eq.z + 0.501961, 0.0, 1.0);
    v = clamp((v - 0.501961) * eq.z + 0.501961, 0.0, 1.0);
    float l = 1.164384 * (y - 0.0627451);
    c = clamp(vec3(l + 1.792741 * (v - 0.501961), l - 0.213249 * (u - 0.501961) - 0.532909 * (v - 0.501961), l + 2.112402 * (u - 0.501961)), 0.0, 1.0);
  }
  if (conZona) c = clamp(colorZona(clamp(c, 0.0, 1.0)), 0.0, 1.0);
  if (conMatriz) c = clamp(matriz * c, 0.0, 1.0);
  if (invertir) c = 1.0 - c;
  return c;
}

void main() {
  vec3 c = colorEn(q);
  if (rgbPx > 0.0) {
    // Como rgbashift de FFmpeg, ya en el cuadro final: el rojo se lee más a la derecha y el azul más a la izquierda (el
    // borde del cuadro se estira, como su «smear»).
    float k = rgbPx / cuadro.x;
    float borde = 0.5 / cuadro.x;
    c.r = colorEn(vec2(clamp(q.x + k, borde, 1.0 - borde), q.y)).r;
    c.b = colorEn(vec2(clamp(q.x - k, borde, 1.0 - borde), q.y)).b;
  }
  color = vec4(c, 1.0);
}`

const DESENFOQUE = `#version 300 es
precision highp float;
in vec2 g;
out vec4 color;
uniform sampler2D imagen;
uniform vec2 paso;
uniform float sigma;
// 0: la pasada horizontal (lee RGB, deja YUV); 1: la vertical (lee YUV, deja RGB).
uniform int etapa;
// Como gblur sobre el MP4 (4:2:0): el color está a la mitad de resolución, así que se emborrona el doble que la luz.
const mat3 A_YUV = mat3(0.2126, -0.114572, 0.5, 0.7152, -0.385428, -0.454153, 0.0722, 0.5, -0.045847);
const mat3 A_RGB = mat3(1.0, 1.0, 1.0, 0.0, -0.187324, 1.8556, 1.5748, -0.468124, 0.0);
void main() {
  float sc = sigma * 2.0;
  int radio = int(ceil(sc * 3.0));
  vec3 suma = vec3(0.0);
  vec2 peso = vec2(0.0);
  for (int i = -radio; i <= radio; i++) {
    float x = float(i * i);
    vec2 w = vec2(exp(-x / (2.0 * sigma * sigma)), exp(-x / (2.0 * sc * sc)));
    if (float(abs(i)) > ceil(sigma * 3.0)) w.x = 0.0;
    vec3 m = texture(imagen, g + paso * float(i)).rgb;
    if (etapa == 0) m = A_YUV * m;
    suma += m * vec3(w.x, w.y, w.y);
    peso += w;
  }
  vec3 r = suma / vec3(peso.x, peso.y, peso.y);
  color = vec4(etapa == 0 ? r : clamp(A_RGB * r, 0.0, 1.0), 1.0);
}`

const PONER = `#version 300 es
precision highp float;
in vec2 q;
out vec4 color;
uniform sampler2D imagen;
uniform vec2 cuadro;
uniform vec2 tam;
uniform float giro;
uniform vec2 centro;
uniform vec4 recorte;
uniform float opacidad;
void main() {
  // Al revés de Transformar: de este píxel del cuadro al del clip antes de escalarlo, girarlo y correrlo.
  vec2 d = q * cuadro - centro;
  float c = cos(giro), s = sin(giro);
  d = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  vec2 r = d / tam + 0.5;
  vec3 col = vec3(0.0);
  if (r.x >= 0.0 && r.y >= 0.0 && r.x <= 1.0 && r.y <= 1.0 && r.x >= recorte.x && r.x <= 1.0 - recorte.y && r.y >= recorte.z && r.y <= 1.0 - recorte.w) {
    // Los lienzos guardan la primera fila abajo.
    col = texture(imagen, vec2(r.x, 1.0 - r.y)).rgb;
  }
  color = vec4(col, opacidad);
}`

// Una capa de encima: su medio (con transparencia), escalado, girado alrededor de su pivote, volteado y recortado. Con
// `conMarco`, también sus esquinas redondeadas y su borde, como las máscaras de prepararMarco (exportar.ts): en píxeles de
// su tamaño de trabajo, con medio píxel de suavizado. Con `premult`, sale con el color multiplicado por su transparencia
// (para difuminarla y ponerla después).
const CAPA = `#version 300 es
precision highp float;
in vec2 q;
out vec4 color;
uniform sampler2D imagen;
uniform vec2 cuadro;
uniform vec2 tam;
uniform float giro;
uniform vec2 pivote;
uniform vec2 ancla;
uniform vec4 recorte;
uniform vec2 voltear;
uniform float opacidad;
uniform bool conMarco;
uniform vec2 trabajo;
uniform float radio;
uniform float borde;
uniform vec3 colorBorde;
uniform bool premult;
uniform bool conEsquinas;
uniform float despliegue;
uniform mat3 homo;
float dentro(vec2 x, vec4 r, float rad) {
  float R = max(0.5, rad);
  float dx = max(max(r.x + R - x.x, x.x - (r.z - R)), 0.0);
  float dy = max(max(r.y + R - x.y, x.y - (r.w - R)), 0.0);
  return clamp(R - length(vec2(dx, dy)) + 0.5, 0.0, 1.0);
}
void main() {
  vec2 r;
  if (conEsquinas) {
    // Pegada a una superficie (escena.ts: homografia): del punto del cuadro a la capa, en perspectiva.
    vec3 h = homo * vec3(q * cuadro, 1.0);
    if (h.z <= 0.0) discard;
    r = h.xy / h.z;
  } else {
    vec2 d = q * cuadro - pivote;
    float c = cos(giro), s = sin(giro);
    d = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
    r = d / tam + ancla;
  }
  bool visible = !(r.x < recorte.x || r.x > 1.0 - recorte.y || r.y < recorte.z || r.y > 1.0 - recorte.w);
  if (!visible && !conMarco) discard;
  vec2 u = mix(r, 1.0 - r, voltear);
  vec4 m = visible ? texture(imagen, u) : vec4(0.0);
  if (despliegue < 1.0) {
    float t = min(1.0, despliegue / 0.55);
    float frente = 1.0 - 1.1*t*t*(3.0-2.0*t) + 0.056*sin(25.0*u.x + 8.0*despliegue)*sin(3.141593*t);
    if (u.y < frente) discard;
    vec2 celda = fract(u * vec2(tam.x/tam.y, 1.0) * 44.0) - 0.5;
    float punto = 1.0 - smoothstep(0.13, 0.23, length(celda));
    float velo = clamp((1.39 - 1.5*despliegue - u.y)/0.29, 0.0, 1.0);
    m.rgb = mix(m.rgb, mix(vec3(64,76,112), vec3(173,188,225), punto)/255.0, velo);
  }
  if (!premult) {
    color = vec4(m.rgb, m.a * opacidad);
    return;
  }
  vec4 p = vec4(m.rgb * m.a, m.a);
  if (conMarco) {
    vec2 x = r * trabajo;
    vec4 caja = vec4(recorte.x * trabajo.x, recorte.z * trabajo.y, (1.0 - recorte.y) * trabajo.x, (1.0 - recorte.w) * trabajo.y);
    float fuera = dentro(x, caja, radio);
    if (radio > 0.5) p *= fuera;
    if (borde > 0.0) {
      float a = clamp(fuera - dentro(x, caja + vec4(borde, borde, -borde, -borde), max(0.0, radio - borde)), 0.0, 1.0);
      p = vec4(colorBorde, 1.0) * a + p * (1.0 - a);
    }
  }
  color = p * opacidad;
}`

// Un desenfoque gaussiano en una dirección sobre un lienzo (con el color ya multiplicado por su transparencia, como
// premultiply + gblur de FFmpeg), leyendo corrido `corre`. Con `aSombra`, deja la sombra: su color con la transparencia
// difuminada por `sombra.a`.
const DIFUMINAR = `#version 300 es
precision highp float;
in vec2 g;
out vec4 color;
uniform sampler2D imagen;
uniform vec2 paso;
uniform float sigma;
uniform vec2 corre;
uniform bool aSombra;
uniform vec4 sombra;
void main() {
  int radio = sigma > 0.05 ? int(ceil(sigma * 3.0)) : 0;
  vec4 suma = vec4(0.0);
  float peso = 0.0;
  for (int i = -radio; i <= radio; i++) {
    float w = radio > 0 ? exp(-float(i * i) / (2.0 * sigma * sigma)) : 1.0;
    suma += texture(imagen, g - corre + paso * float(i)) * w;
    peso += w;
  }
  vec4 r = suma / peso;
  color = aSombra ? vec4(sombra.rgb, 1.0) * r.a * sombra.a : r;
}`

// Una capa ya lista (color por transparencia) sobre el cuadro: normal (con la mezcla de WebGL) o con un modo de fusión
// como blend de FFmpeg (a = lo de debajo, b = la capa), puesto solo donde está la capa.
const COMPONER = `#version 300 es
precision highp float;
in vec2 g;
out vec4 color;
uniform sampler2D imagen;
uniform sampler2D fondo;
uniform float opacidad;
uniform int modo;
vec3 mezclar(vec3 a, vec3 b) {
  if (modo == 1) return a * b;
  if (modo == 2) return 1.0 - (1.0 - a) * (1.0 - b);
  if (modo == 3) return mix(1.0 - 2.0 * (1.0 - a) * (1.0 - b), 2.0 * a * b, vec3(lessThan(a, vec3(0.5))));
  if (modo == 4) return max(a, b);
  if (modo == 5) return min(a, b);
  if (modo == 6) return abs(a - b);
  return min(vec3(1.0), a + b);
}
void main() {
  vec4 p = texture(imagen, g) * opacidad;
  if (modo == 0) {
    color = p;
    return;
  }
  vec3 a = texture(fondo, g).rgb;
  vec3 b = p.a > 1e-5 ? clamp(p.rgb / p.a, 0.0, 1.0) : vec3(0.0);
  color = vec4(mix(a, mezclar(a, b), p.a), 1.0);
}`

const MODOS = ['multiply', 'screen', 'overlay', 'lighten', 'darken', 'difference', 'addition']

// Una pasada de la caja de una zona difuminada (como boxblur de FFmpeg): la media de 2·radio+1 píxeles en una
// dirección, sin salir de la zona (en el borde, el espejo). Solo se pinta dentro de la zona (scissor).
const CAJA = `#version 300 es
precision highp float;
out vec4 color;
uniform sampler2D imagen;
uniform ivec4 zona;
uniform int radio;
uniform ivec2 dir;
int espejo(int i, int lo, int hi) {
  if (i < lo) i = 2 * lo - i - 1;
  if (i >= hi) i = 2 * hi - i - 1;
  return clamp(i, lo, hi - 1);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 suma = vec4(0.0);
  for (int k = -radio; k <= radio; k++) {
    ivec2 q = p + dir * k;
    suma += texelFetch(imagen, ivec2(espejo(q.x, zona.x, zona.x + zona.z), espejo(q.y, zona.y, zona.y + zona.w)), 0);
  }
  color = suma / float(2 * radio + 1);
}`

// Una zona de borde suave: un óvalo que se funde con lo de alrededor (como pesoOvalo en timeline/clips.ts).
const OVALO = `#version 300 es
precision highp float;
out vec4 color;
uniform sampler2D tapada;
uniform sampler2D original;
uniform ivec4 zona;
uniform float suave;
uniform bool negro;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 medio = vec2(zona.zw) * 0.5;
  float d = length((gl_FragCoord.xy - vec2(zona.xy) - medio) / medio);
  float peso = 1.0 - smoothstep(1.0 - suave, 1.0, d);
  vec4 o = texelFetch(original, p, 0);
  color = mix(o, negro ? vec4(0.0, 0.0, 0.0, 1.0) : texelFetch(tapada, p, 0), peso);
}`

// Una transición entre dos clips ya pintados (A sale, B entra), como xfade de FFmpeg (libavfilter/vf_xfade.c): con
// su progreso P (1 al empezar, 0 al acabar) y en píxeles enteros (x, y desde arriba a la izquierda).
const TRANSICION = `#version 300 es
precision highp float;
precision highp int;
out vec4 color;
uniform sampler2D A;
uniform sampler2D B;
uniform int tipo;
uniform float P;
uniform ivec2 tam;
vec3 a(int x, int y) { return texelFetch(A, ivec2(x, tam.y - 1 - y), 0).rgb; }
vec3 b(int x, int y) { return texelFetch(B, ivec2(x, tam.y - 1 - y), 0).rgb; }
// mix y smoothstep como los de xfade (su mix es a·m + b·(1−m)).
vec3 mezcla(vec3 p, vec3 q, float m) { return p * m + q * (1.0 - m); }
float suave(float e0, float e1, float v) { float t = clamp((v - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
int envolver(int i, int n) { return int(mod(float(i), float(n))); }
float gris(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// El cuadro del giro encogido a gw×gh (el vecino más cercano, como scale) y puesto en (gx, gy) sobre negro (pad).
vec3 encogido(int cual, int px, int py, float gx, float gy, float gw, float gh) {
  float u = float(px) - gx, v = float(py) - gy;
  if (u < 0.0 || u >= gw || v < 0.0 || v >= gh) return vec3(0.0);
  int sx = min(tam.x - 1, int(floor((u + 0.5) * float(tam.x) / gw)));
  int sy = min(tam.y - 1, int(floor((v + 0.5) * float(tam.y) / gh)));
  return cual == 0 ? a(sx, sy) : b(sx, sy);
}
float nube(float u, float v) {
  return 0.5 + 0.18 * (sin(7.1 * u + 2.0 * sin(5.3 * v)) + sin(6.7 * v + 2.0 * sin(4.9 * u + 1.3)) + 0.5 * sin(11.3 * (u + v) + 0.7) + 0.25 * sin(23.7 * u - 17.9 * v + 2.1));
}
void main() {
  int W = tam.x, H = tam.y;
  int x = int(gl_FragCoord.x);
  int y = H - 1 - int(gl_FragCoord.y);
  float fw = float(W), fh = float(H);
  vec3 A0 = a(x, y), B0 = b(x, y);
  vec3 r = A0;
  const float fase = 0.2;
  if (tipo == 1) r = mezcla(A0, B0, P);
  else if (tipo == 2 || tipo == 3) {
    // xfade usa Y = 0 y Y = 255 (más negro que el negro y más blanco que el blanco en video de rango limitado).
    vec3 bg = vec3(tipo == 2 ? -16.0 / 219.0 : 239.0 / 219.0);
    r = mezcla(mezcla(A0, bg, suave(1.0 - fase, 1.0, P)), mezcla(bg, B0, suave(fase, 1.0, P)), P);
  } else if (tipo == 4) {
    r = mezcla(mezcla(A0, vec3(gris(A0)), suave(1.0 - fase, 1.0, P)), mezcla(vec3(gris(B0)), B0, suave(fase, 1.0, P)), P);
  } else if (tipo == 6) { int z = int(fw * P); r = x > z ? B0 : A0; }
  else if (tipo == 7) { int z = int(fw * (1.0 - P)); r = x > z ? A0 : B0; }
  else if (tipo == 8) { int z = int(fh * P); r = y > z ? B0 : A0; }
  else if (tipo == 9) { int z = int(fh * (1.0 - P)); r = y > z ? A0 : B0; }
  else if (tipo >= 10 && tipo <= 21) {
    // Empujar (slide), tapar (cover) y destapar (reveal).
    bool h = tipo == 10 || tipo == 11 || tipo == 14 || tipo == 15 || tipo == 18 || tipo == 19;
    bool menos = tipo == 10 || tipo == 12 || tipo == 14 || tipo == 16 || tipo == 18 || tipo == 20;
    int n = h ? W : H;
    int z = int((menos ? -P : P) * float(n));
    int zi = z + (h ? x : y);
    int zz = envolver(zi, n);
    bool dentro = zi >= 0 && zi < n;
    ivec2 q = h ? ivec2(zz, y) : ivec2(x, zz);
    if (tipo <= 13) r = dentro ? b(q.x, q.y) : a(q.x, q.y);
    else if (tipo <= 17) r = dentro ? b(q.x, q.y) : A0;
    else r = dentro ? B0 : a(q.x, q.y);
  } else if (tipo >= 22 && tipo <= 25) {
    float sm = tipo == 22 ? 1.0 + float(x) / fw - P * 2.0
      : tipo == 23 ? 1.0 + (fw - 1.0 - float(x)) / fw - P * 2.0
      : tipo == 24 ? 1.0 + float(y) / fh - P * 2.0
      : 1.0 + (fh - 1.0 - float(y)) / fh - P * 2.0;
    r = mezcla(B0, A0, suave(0.0, 1.0, sm));
  } else if (tipo == 26 || tipo == 27) {
    float z = length(vec2(float(W / 2), float(H / 2)));
    float p = ((tipo == 26 ? P : 1.0 - P) - 0.5) * 3.0;
    float sm = length(vec2(float(x - W / 2), float(y - H / 2))) / z + p;
    r = tipo == 26 ? mezcla(A0, B0, suave(0.0, 1.0, sm)) : mezcla(B0, A0, suave(0.0, 1.0, sm));
  } else if (tipo == 28) {
    float z = pow(2.0 * abs(P - 0.5), 3.0) * length(vec2(float(W / 2), float(H / 2)));
    float dist = length(vec2(float(x - W / 2), float(y - H / 2)));
    r = z < dist ? vec3(0.0) : (P < 0.5 ? B0 : A0);
  } else if (tipo == 29) {
    int zh = int(abs(P - 0.5) * fh);
    int zw = int(abs(P - 0.5) * fw);
    bool dentro = abs(x - W / 2) < zw && abs(y - H / 2) < zh;
    r = !dentro ? vec3(0.0) : (P < 0.5 ? B0 : A0);
  } else if (tipo == 30) {
    float sm = atan(float(x - W / 2), float(y - H / 2)) - (P - 0.5) * (3.14159265358979 * 2.5);
    r = mezcla(B0, A0, suave(0.0, 1.0, sm));
  } else if (tipo >= 31 && tipo <= 34) {
    float h2 = fh / 2.0, w2 = fw / 2.0;
    float sm = tipo == 31 ? 2.0 - abs((float(y) - h2) / h2) - P * 2.0
      : tipo == 32 ? 1.0 + abs((float(y) - h2) / h2) - P * 2.0
      : tipo == 33 ? 2.0 - abs((float(x) - w2) / w2) - P * 2.0
      : 1.0 + abs((float(x) - w2) / w2) - P * 2.0;
    r = mezcla(B0, A0, suave(0.0, 1.0, sm));
  } else if (tipo == 35) {
    float z = P > 0.0 ? 0.5 + (float(y) / fh - 0.5) / P : -1.0;
    r = z < 0.0 || z > 1.0 ? B0 : a(x, int(floor(z * (fh - 1.0) + 0.5)));
  } else if (tipo == 36) {
    float z = P > 0.0 ? 0.5 + (float(x) / fw - 0.5) / P : -1.0;
    r = z < 0.0 || z > 1.0 ? B0 : a(int(floor(z * (fw - 1.0) + 0.5)), y);
  } else if (tipo == 37) {
    float zf = suave(0.5, 1.0, P);
    float u = 0.5 + (float(x) / fw - 0.5) * zf;
    float v = 0.5 + (float(y) / fh - 0.5) * zf;
    vec3 zv = a(int(ceil(u * (fw - 1.0))), int(ceil(v * (fh - 1.0))));
    r = mezcla(zv, B0, suave(0.0, 0.5, P));
  } else if (tipo == 38) {
    float k = clamp(((1.0 - P) * 1.15 - nube(float(x) / fw, float(y) / fh)) / 0.15, 0.0, 1.0);
    r = A0 + (B0 - A0) * k;
  } else if (tipo >= 39 && tipo <= 40) {
    // Giro (transiciones.ts: GIRO, encogidoGiro y muestraPropia hacen esta misma cuenta, como scale + pad + rotate).
    float q = 1.0 - P;
    float sc = 1.0 - 0.85 * sin(3.141592654 * q);
    float gw = max(2.0, trunc(fw * sc / 2.0) * 2.0), gh = max(2.0, trunc(fh * sc / 2.0) * 2.0);
    float gx = floor((fw - gw) / 4.0) * 2.0, gy = floor((fh - gh) / 4.0) * 2.0;
    float ang = (tipo == 39 ? 1.0 : -1.0) * 6.283185307 * suave(0.0, 1.0, q);
    float c = cos(ang), s = sin(ang);
    float dx = float(x) - (fw - 1.0) / 2.0, dy = float(y) - (fh - 1.0) / 2.0;
    float xs = (fw - 1.0) / 2.0 + dx * c + dy * s;
    float ys = (fh - 1.0) / 2.0 - dx * s + dy * c;
    float x1 = floor(xs), y1 = floor(ys);
    if (x1 < -1.0 || x1 > fw || y1 < -1.0 || y1 > fh) r = vec3(0.0);
    else {
      float fx = xs - x1, fy = ys - y1;
      int ix = int(clamp(x1, 0.0, fw - 1.0)), iy = int(clamp(y1, 0.0, fh - 1.0));
      int ix1 = min(ix + 1, W - 1), iy1 = min(iy + 1, H - 1);
      vec3 ra = mix(mix(encogido(0, ix, iy, gx, gy, gw, gh), encogido(0, ix1, iy, gx, gy, gw, gh), fx), mix(encogido(0, ix, iy1, gx, gy, gw, gh), encogido(0, ix1, iy1, gx, gy, gw, gh), fx), fy);
      vec3 rb = mix(mix(encogido(1, ix, iy, gx, gy, gw, gh), encogido(1, ix1, iy, gx, gy, gw, gh), fx), mix(encogido(1, ix, iy1, gx, gy, gw, gh), encogido(1, ix1, iy1, gx, gy, gw, gh), fx), fy);
      r = mix(ra, rb, clamp((q - 0.4) / 0.2, 0.0, 1.0));
    }
  } else if (tipo == 41) {
    // Onda (transiciones.ts: ONDA y exprOnda).
    float q = 1.0 - P;
    float u = float(x) + 0.04 * fw * sin(3.141592654 * q) * sin(6.283185307 * (3.0 * float(y) / fh + 2.0 * q));
    int ux = int(clamp(u + 0.5, 0.0, fw - 1.0));
    r = mix(a(ux, y), b(ux, y), suave(0.35, 0.65, q));
  } else if (tipo == 46) {
    vec2 grid = max(vec2(1.0), floor(27.0 * vec2(fw, fh) / max(fw, fh) + 0.5));
    vec2 celda = floor(vec2(x, y) * grid / vec2(fw, fh));
    float cx = celda.x, cy = celda.y;
    float radio = length(celda + 0.5 - grid * 0.5) / length(grid);
    float borde = mod(13.0*cx*cy + 7.0*cx + 11.0*cy + 5.0*cx*cx + 3.0*cy*cy, 47.0);
    float paso = (P >= 0.776 ? -0.3 : 1.22 * sqrt((0.776-P)/0.776)) - 2.0*radio - 0.134 + 0.28*pow(1.0-borde/46.0,4.0);
    ivec2 ini = ivec2((celda + 0.25) * vec2(fw, fh) / grid);
    ivec2 fin = ivec2((celda + 0.75) * vec2(fw, fh) / grid);
    vec3 pixel = (a(ini.x,ini.y) + a(fin.x,ini.y) + a(ini.x,fin.y) + a(fin.x,fin.y)) * 0.25;
    int tono = int(mod(mod(cx*17.0 + cy*31.0 + cx*cy*7.0, 43.0), 4.0));
    vec3 azul = tono == 0 ? vec3(16,119,177) : tono == 1 ? vec3(19,145,212) : tono == 2 ? vec3(32,190,240) : vec3(0,135,202);
    r = paso < -0.11 ? mix(A0, pixel, min(1.0,6.0*(1.0-P))) : paso < 0.11 ? azul/255.0 : B0;
  } else if (tipo >= 42) {
    // Empujar rápido (42 ←, 43 →, 44 ↑, 45 ↓; transiciones.ts: BORROSO y recortesBorroso): siete recortes de la tira
    // de los dos clips, corridos según la velocidad, y su media.
    float q = 1.0 - P;
    bool hz = tipo == 42 || tipo == 43;
    bool adelante = tipo == 42 || tipo == 44;
    int n = hz ? W : H;
    float fn = float(n);
    float o = suave(0.0, 1.0, q) * fn;
    float paso = 0.16 * q * (1.0 - q) * fn;
    vec3 suma = vec3(0.0);
    for (int k = 0; k < 7; k++) {
      float corre = o + float(k - 3) * paso;
      int rc = int(clamp(roundEven(adelante ? corre : fn - corre), 0.0, fn));
      rc = rc / 2 * 2;
      int pos = (hz ? x : y) + rc;
      bool primero = pos < n;
      int t = primero ? pos : pos - n;
      bool deA = primero == adelante;
      suma += hz ? (deA ? a(t, y) : b(t, y)) : (deA ? a(x, t) : b(x, t));
    }
    r = suma / 7.0;
  }
  color = vec4(r, 1.0);
}`

// La transición «desenfoque» (hblur de xfade): la mezcla de los dos (tipo 0), su suma acumulada por filas (tipo 1,
// de `paso` en `paso`) y la media de cada ventana de `ventana` píxeles hacia la derecha (tipo 2).
/**
 * De YUV 4:2:0 (BT.709, rango limitado) a RGB, en una textura. Cada muestra de color vale para su 2×2, como lo hace
 * FFmpeg al pasar a RGBA sin cambiar el tamaño (así el motor ve lo mismo que veía antes).
 */
const DE_YUV = `#version 300 es
precision highp float;
out vec4 color;
uniform sampler2D Y;
uniform sampler2D U;
uniform sampler2D V;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  float y = texelFetch(Y, px, 0).r;
  float u = texelFetch(U, px / 2, 0).r;
  float v = texelFetch(V, px / 2, 0).r;
  float l = (y * 255.0 - 16.0) / 219.0;
  float cb = (u * 255.0 - 128.0) / 224.0;
  float cr = (v * 255.0 - 128.0) / 224.0;
  color = vec4(clamp(vec3(l + 1.5748 * cr, l - 0.18732 * cb - 0.46812 * cr, l + 1.8556 * cb), 0.0, 1.0), 1.0);
}`

/**
 * Del cuadro pintado (RGB, con la primera fila abajo) a un plano de YUV 4:2:0 BT.709 de rango limitado, cuatro valores
 * por píxel RGBA y con la primera fila arriba: plano 0, la luz; 1 y 2, el color (la media de cada 2×2, como FFmpeg).
 */
const A_YUV = `#version 300 es
precision highp float;
out vec4 color;
uniform sampler2D cuadro;
uniform int plano;
uniform ivec2 tam;
vec3 en(int x, int y) {
  return texelFetch(cuadro, ivec2(clamp(x, 0, tam.x - 1), tam.y - 1 - clamp(y, 0, tam.y - 1)), 0).rgb;
}
float valor(int i, int fila) {
  if (plano == 0) return (16.0 + 219.0 * dot(en(i, fila), vec3(0.2126, 0.7152, 0.0722))) / 255.0;
  int x = i * 2;
  int y = fila * 2;
  vec3 a = (en(x, y) + en(x + 1, y) + en(x, y + 1) + en(x + 1, y + 1)) * 0.25;
  vec3 k = plano == 1 ? vec3(-0.114572, -0.385428, 0.5) : vec3(0.5, -0.454153, -0.045847);
  return (128.0 + 224.0 * dot(a, k)) / 255.0;
}
void main() {
  ivec2 f = ivec2(gl_FragCoord.xy);
  color = vec4(valor(f.x * 4, f.y), valor(f.x * 4 + 1, f.y), valor(f.x * 4 + 2, f.y), valor(f.x * 4 + 3, f.y));
}`

const BORRON = `#version 300 es
precision highp float;
precision highp int;
out vec4 color;
uniform sampler2D A;
uniform sampler2D B;
uniform sampler2D S;
uniform int tipo;
uniform float P;
uniform int paso;
uniform int ventana;
uniform int W;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (tipo == 0) color = vec4(texelFetch(A, p, 0).rgb * P + texelFetch(B, p, 0).rgb * (1.0 - P), 1.0);
  else if (tipo == 1) color = texelFetch(S, p, 0) + (p.x >= paso ? texelFetch(S, ivec2(p.x - paso, p.y), 0) : vec4(0.0));
  else {
    int fin = min(p.x + ventana, W) - 1;
    vec4 suma = texelFetch(S, ivec2(fin, p.y), 0) - (p.x > 0 ? texelFetch(S, ivec2(p.x - 1, p.y), 0) : vec4(0.0));
    color = vec4(suma.rgb / float(fin - p.x + 1), 1.0);
  }
}`

const TIPOS_TRANSICION = ['fade', 'fadeblack', 'fadewhite', 'fadegrays', 'hblur', 'wipeleft', 'wiperight', 'wipeup', 'wipedown', 'slideleft', 'slideright', 'slideup', 'slidedown', 'coverleft', 'coverright', 'coverup', 'coverdown', 'revealleft', 'revealright', 'revealup', 'revealdown', 'smoothleft', 'smoothright', 'smoothup', 'smoothdown', 'circleopen', 'circleclose', 'circlecrop', 'rectcrop', 'radial', 'horzopen', 'horzclose', 'vertopen', 'vertclose', 'squeezeh', 'squeezev', 'zoomin', 'custom:nube',
  // Las propias (TRANSICIONES_PROPIAS de transiciones.ts, en el mismo orden): tipos 39 a 45 del sombreador.
  'custom:giro-derecha', 'custom:giro-izquierda', 'custom:onda',
  'custom:borroso-izquierda', 'custom:borroso-derecha', 'custom:borroso-arriba', 'custom:borroso-abajo', 'custom:mosaico-azul']

interface Programa {
  p: WebGLProgram
  u: (nombre: string) => WebGLUniformLocation | null
}

/** La viñeta, con la cuenta del filtro «vignette» de FFmpeg (que en YUV de rango limitado hunde también el negro). */
const VINETA = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 cuadro;
uniform float angulo;
void main() {
  float d = length(gl_FragCoord.xy - 0.5 - cuadro * 0.5) / length(cuadro * 0.5);
  float c = cos(angulo * min(d, 1.0));
  float f = c * c * c * c;
  // Un grano fijo de medio nivel: sin él, el degradado sale en anillos.
  float grano = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  color = vec4(vec3((1.0 - f) * 16.0 / 219.0 + grano), f);
}`

export class Pintor {
  readonly gl: WebGL2RenderingContext
  private clip: Programa
  private desenfoque: Programa
  private poner: Programa
  private capa: Programa
  private caja: Programa
  private ovalo: Programa
  private difuminar: Programa
  private componer: Programa
  private transicion: Programa
  private borron: Programa
  private deYuv: Programa
  private aYuv: Programa
  private vinetaP: Programa
  /** Los cuadros YUV subidos en este cuadro (planos y su conversión a RGB), por orden: se reusan de un cuadro a otro. */
  private yuv: { planos: WebGLTexture[]; rgb: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }[] = []
  /** Para leer en YUV: una copia del cuadro y los tres planos. */
  private fijas = new Map<string, TexturaFuente>()
  private salidaYuv: { copia: WebGLTexture; planos: { tex: WebGLTexture; fb: WebGLFramebuffer }[]; w: number; h: number } | null = null
  /** Los dos clips de una transición, cada uno en su cuadro (y, para «desenfoque», dos de sumas en 32 bits). */
  private trCuadros: { tex: WebGLTexture; fb: WebGLFramebuffer }[] = []
  private trSumas: { tex: WebGLTexture; fb: WebGLFramebuffer }[] = []
  private trTam = { w: 0, h: 0 }
  private fondo: WebGLTexture | null = null
  private texFuente: WebGLTexture
  /** La textura de la última imagen puesta (la de la fuente, o un cuadro YUV ya convertido). */
  private fuenteActual: WebGLTexture | null = null
  private texCurvas: WebGLTexture
  private luts = new Map<string, { tex: WebGLTexture; n: number }>()
  private capas: { tex: WebGLTexture; fb: WebGLFramebuffer }[] = []
  private tam = { w: 0, h: 0 }

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('Este equipo no tiene WebGL2: el motor no puede pintar.')
    this.gl = gl
    this.clip = this.programa(CLIP)
    this.desenfoque = this.programa(DESENFOQUE)
    this.poner = this.programa(PONER)
    this.capa = this.programa(CAPA)
    this.caja = this.programa(CAJA)
    this.ovalo = this.programa(OVALO)
    this.difuminar = this.programa(DIFUMINAR)
    this.componer = this.programa(COMPONER)
    this.transicion = this.programa(TRANSICION)
    this.borron = this.programa(BORRON)
    this.deYuv = this.programa(DE_YUV)
    this.aYuv = this.programa(A_YUV)
    this.vinetaP = this.programa(VINETA)
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    for (const pr of [this.clip, this.desenfoque, this.poner, this.capa, this.caja, this.ovalo, this.difuminar, this.componer, this.transicion, this.borron, this.deYuv, this.aYuv, this.vinetaP]) {
      const loc = gl.getAttribLocation(pr.p, 'p')
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    }
    this.texFuente = this.textura(gl.LINEAR)
    this.texCurvas = this.textura(gl.NEAREST)
  }

  private programa(fragmento: string): Programa {
    const gl = this.gl
    const sombreador = (tipo: number, fuente: string) => {
      const s = gl.createShader(tipo)!
      gl.shaderSource(s, fuente)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Motor: ${gl.getShaderInfoLog(s)}`)
      return s
    }
    const p = gl.createProgram()!
    gl.attachShader(p, sombreador(gl.VERTEX_SHADER, VERTICE))
    gl.attachShader(p, sombreador(gl.FRAGMENT_SHADER, fragmento))
    gl.bindAttribLocation(p, 0, 'p')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Motor: ${gl.getProgramInfoLog(p)}`)
    const cache = new Map<string, WebGLUniformLocation | null>()
    return { p, u: (n) => (cache.has(n) ? cache.get(n)! : (cache.set(n, gl.getUniformLocation(p, n)), cache.get(n)!)) }
  }

  private textura(filtro: number): WebGLTexture {
    const gl = this.gl
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }

  /** Dos lienzos intermedios del tamaño del cuadro (el clip y su desenfoque, o una capa con sus efectos). */
  private medir(w: number, h: number): void {
    if (this.tam.w === w && this.tam.h === h) return
    const gl = this.gl
    for (const c of this.capas) {
      gl.deleteTexture(c.tex)
      gl.deleteFramebuffer(c.fb)
    }
    this.capas = [0, 1, 2].map(() => {
      const tex = this.textura(gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
      const fb = gl.createFramebuffer()!
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
      return { tex, fb }
    })
    // Una copia del cuadro tal como va (para los modos de fusión, que mezclan con lo de debajo).
    if (this.fondo) gl.deleteTexture(this.fondo)
    this.fondo = this.textura(gl.NEAREST)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null)
    this.tam = { w, h }
  }

  /**
   * Pinta la escena. `imagen(fuente, segundo)` da la imagen de cada fuente en ese segundo (o null si aún no está: ese
   * clip sale negro).
   */
  pintar(
    escena: Escena,
    imagen: (fuente: string, tFuente: number) => ImagenFuente | null,
    lut: (archivo: string) => LutPintor | null = () => null,
    /** En una transición, el cuadro ya hecho del clip que sale (el monitor lo tiene; si no, se pinta su clip). */
    previo: (() => ImagenFuente | null) | null = null
  ): void {
    this.lutDe = lut
    const gl = this.gl
    const { ancho: W, alto: H } = escena
    if (gl.canvas.width !== W || gl.canvas.height !== H) {
      gl.canvas.width = W
      gl.canvas.height = H
    }
    gl.getExtension('EXT_color_buffer_float')
    this.medir(W, H)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, W, H)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const tr = escena.transicion && escena.pinturas.length === 2 ? escena.transicion : null
    if (tr) this.pintarTransicion(escena, tr, W, H, imagen, previo)
    else for (const p of escena.pinturas) this.pintarClip(p, W, H, imagen(p.fuente, p.tFuente))
    for (const c of escena.capas ?? []) {
      const img = imagen(c.fuente, c.tFuente)
      if (img) this.pintarCapa(c, W, H, img)
    }
  }

  /** Oscurece las esquinas del cuadro ya pintado (`fuerza` de 0 a 1, la del filtro «viñeta»). */
  vineta(fuerza: number): void {
    const gl = this.gl
    const { width: W, height: H } = gl.canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, W, H)
    gl.useProgram(this.vinetaP.p)
    gl.uniform2f(this.vinetaP.u('cuadro'), W, H)
    gl.uniform1f(this.vinetaP.u('angulo'), 0.2 + 0.6 * fuerza)
    gl.enable(gl.BLEND)
    // Lo que queda: cuadro × f − (lo que se hunde el negro).
    gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT)
    gl.blendFunc(gl.ONE, gl.SRC_ALPHA)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.blendEquation(gl.FUNC_ADD)
    gl.disable(gl.BLEND)
  }

  /** Capas que van sobre el cuadro ya terminado (los subtítulos, que los filtros no tocan). */
  encima(capas: Escena['capas'], W: number, H: number, imagen: (fuente: string, tFuente: number) => ImagenFuente | null): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, W, H)
    for (const c of capas ?? []) {
      const img = imagen(c.fuente, c.tFuente)
      if (img) this.pintarCapa(c, W, H, img)
    }
  }

  /** Pone la imagen de una fuente en la unidad de textura activa (la sube si no está ya en la tarjeta). */
  private ponerFuente(img: ImagenFuente | null): void {
    const gl = this.gl
    this.fuenteActual = img && 'textura' in img ? img.textura : this.texFuente
    gl.bindTexture(gl.TEXTURE_2D, this.fuenteActual)
    if (img && 'textura' in img) return
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    if (img) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]))
  }

  /** Sube un cuadro YUV 4:2:0 (ancho y alto pares) a la tarjeta y lo pasa a RGB ahí; `n` es su sitio en este cuadro. */
  private subirYuv(n: number, w: number, h: number, datos: Uint8Array): TexturaFuente {
    const gl = this.gl
    let t = this.yuv[n]
    if (!t || t.w !== w || t.h !== h) {
      if (t) {
        for (const x of [...t.planos, t.rgb]) gl.deleteTexture(x)
        gl.deleteFramebuffer(t.fb)
      }
      const planos = [
        [w, h],
        [w / 2, h / 2],
        [w / 2, h / 2]
      ].map(([a, b]) => {
        const tex = this.textura(gl.NEAREST)
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, a, b)
        return tex
      })
      const rgb = this.textura(gl.LINEAR)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h)
      const fb = gl.createFramebuffer()!
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rgb, 0)
      t = this.yuv[n] = { planos, rgb, fb, w, h }
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    const cw = w / 2
    const ch = h / 2
    const trozos: [number, number, number][] = [
      [w, h, 0],
      [cw, ch, w * h],
      [cw, ch, w * h + cw * ch]
    ]
    trozos.forEach(([a, b, desde], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, t.planos[i])
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, a, b, gl.RED, gl.UNSIGNED_BYTE, datos, desde)
    })
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb)
    gl.viewport(0, 0, w, h)
    gl.disable(gl.BLEND)
    gl.useProgram(this.deYuv.p)
    gl.uniform1i(this.deYuv.u('Y'), 0)
    gl.uniform1i(this.deYuv.u('U'), 1)
    gl.uniform1i(this.deYuv.u('V'), 2)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.activeTexture(gl.TEXTURE0)
    return { textura: t.rgb, ancho: w, alto: h }
  }

  /** Una imagen fija (RGBA): se sube la primera vez que llega con datos y luego se usa la de la tarjeta. */
  private subirFija(nombre: string, im: ImagenCruda): TexturaFuente {
    const gl = this.gl
    const guardada = this.fijas.get(nombre)
    if (!im.datos.length) {
      if (!guardada) throw new Error(`Falta la imagen ${nombre}.`)
      return guardada
    }
    if (guardada) gl.deleteTexture(guardada.textura)
    const textura = this.textura(gl.LINEAR)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, im.ancho, im.alto, 0, gl.RGBA, gl.UNSIGNED_BYTE, im.datos)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    const t = { textura, ancho: im.ancho, alto: im.alto }
    this.fijas.set(nombre, t)
    return t
  }

  /**
   * Pinta una escena con imágenes en crudo (la ventana del motor al exportar) y devuelve el cuadro: en YUV 4:2:0
   * (BT.709, rango limitado) si se pide y el ancho es múltiplo de 8 y el alto par; si no, en RGBA.
   */
  pintarCrudas(escena: Escena, imagenes: Record<string, ImagenCruda>, lut: (archivo: string) => LutPintor | null, yuv = false): Uint8Array {
    const mapa = new Map<string, ImagenFuente>()
    let n = 0
    for (const [k, im] of Object.entries(imagenes)) {
      if (im.fija) mapa.set(k, this.subirFija(im.fija, im))
      else if (im.formato === 'yuv420p') mapa.set(k, this.subirYuv(n++, im.ancho, im.alto, im.datos))
      else mapa.set(k, new ImageData(new Uint8ClampedArray(im.datos.buffer as ArrayBuffer, im.datos.byteOffset, im.datos.byteLength), im.ancho, im.alto))
    }
    this.pintar(escena, (f, t) => mapa.get(`${f}@${t}`) ?? null, lut)
    return yuv && escena.ancho % 8 === 0 && escena.alto % 2 === 0 ? this.leerYuv() : this.leer()
  }

  /** El cuadro pintado en YUV 4:2:0 (BT.709, rango limitado): los planos Y, U y V seguidos, la primera fila arriba. */
  leerYuv(): Uint8Array {
    const gl = this.gl
    const w = gl.drawingBufferWidth
    const h = gl.drawingBufferHeight
    let s = this.salidaYuv
    if (!s || s.w !== w || s.h !== h) {
      if (s) {
        gl.deleteTexture(s.copia)
        for (const p of s.planos) {
          gl.deleteTexture(p.tex)
          gl.deleteFramebuffer(p.fb)
        }
      }
      const copia = this.textura(gl.NEAREST)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB8, w, h)
      const planos = [
        [w / 4, h],
        [w / 8, h / 2],
        [w / 8, h / 2]
      ].map(([a, b]) => {
        const tex = this.textura(gl.NEAREST)
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, a, b)
        const fb = gl.createFramebuffer()!
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
        return { tex, fb }
      })
      s = this.salidaYuv = { copia, planos, w, h }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, s.copia)
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h)
    gl.useProgram(this.aYuv.p)
    gl.uniform1i(this.aYuv.u('cuadro'), 0)
    gl.uniform2i(this.aYuv.u('tam'), w, h)
    gl.disable(gl.BLEND)
    const datos = new Uint8Array((w * h * 3) / 2)
    const medidas = [
      [w / 4, h, 0],
      [w / 8, h / 2, w * h],
      [w / 8, h / 2, w * h + (w * h) / 4]
    ]
    medidas.forEach(([a, b], i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.planos[i].fb)
      gl.viewport(0, 0, a, b)
      gl.uniform1i(this.aYuv.u('plano'), i)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    })
    medidas.forEach(([a, b, desde], i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.planos[i].fb)
      gl.readPixels(0, 0, a, b, gl.RGBA, gl.UNSIGNED_BYTE, datos, desde)
    })
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    return datos
  }

  /** El cuadro pintado, en RGBA y con la primera fila arriba (como lo quiere FFmpeg). */
  leer(): Uint8Array {
    const gl = this.gl
    const w = gl.drawingBufferWidth
    const h = gl.drawingBufferHeight
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    const abajo = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, abajo)
    // WebGL lee de abajo arriba.
    const fila = w * 4
    const arriba = new Uint8Array(abajo.length)
    for (let y = 0; y < h; y++) arriba.set(abajo.subarray((h - 1 - y) * fila, (h - y) * fila), y * fila)
    return arriba
  }

  private lutDe: (archivo: string) => LutPintor | null = () => null

  /** La textura 3D de un LUT (se sube una vez por archivo). */
  private texturaLut(archivo: string): { tex: WebGLTexture; n: number } | null {
    const ya = this.luts.get(archivo)
    if (ya) return ya
    const l = this.lutDe(archivo)
    if (!l) return null
    const gl = this.gl
    const n = l.tamano
    const datos = new Float32Array(n * n * n * 4)
    for (let i = 0, j = 0; i < n * n * n * 3; i += 3, j += 4) {
      datos[j] = l.datos[i]
      datos[j + 1] = l.datos[i + 1]
      datos[j + 2] = l.datos[i + 2]
      datos[j + 3] = 1
    }
    const tex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_3D, tex)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, datos)
    for (const e of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, e, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    const r = { tex, n }
    this.luts.set(archivo, r)
    return r
  }

  /** Un cuadro del tamaño del cuadro final (para los clips de una transición). */
  private cuadroNuevo(w: number, h: number, formato: 'medio' | 'suma'): { tex: WebGLTexture; fb: WebGLFramebuffer } {
    const gl = this.gl
    const tex = this.textura(gl.NEAREST)
    if (formato === 'medio') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null)
    const fb = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return { tex, fb }
  }

  /**
   * Dos clips con una transición, como xfade: cada uno en su cuadro (sobre negro) y luego mezclados. El que sale, del
   * cuadro ya hecho si lo hay (`previo`).
   */
  private pintarTransicion(
    escena: Escena,
    tr: { tipo: string; progreso: number },
    W: number,
    H: number,
    imagen: (fuente: string, tFuente: number) => ImagenFuente | null,
    previo: (() => ImagenFuente | null) | null
  ): void {
    const gl = this.gl
    if (this.trTam.w !== W || this.trTam.h !== H) {
      for (const c of [...this.trCuadros, ...this.trSumas]) {
        gl.deleteTexture(c.tex)
        gl.deleteFramebuffer(c.fb)
      }
      this.trCuadros = [this.cuadroNuevo(W, H, 'medio'), this.cuadroNuevo(W, H, 'medio')]
      this.trSumas = []
      this.trTam = { w: W, h: H }
    }
    const hecho = previo?.() ?? null
    escena.pinturas.forEach((p, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.trCuadros[i].fb)
      gl.viewport(0, 0, W, H)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (i === 0 && hecho) this.pintarCuadroHecho(hecho, W, H, this.trCuadros[0].fb)
      else this.pintarClip({ ...p, opacidad: 1 }, W, H, imagen(p.fuente, p.tFuente), this.trCuadros[i].fb)
    })
    const tipo = TIPOS_TRANSICION.indexOf(tr.tipo) + 1 || 1
    gl.disable(gl.BLEND)
    gl.viewport(0, 0, W, H)
    if (tipo === 5) {
      // «Desenfoque»: la media de una ventana que crece hasta medio cuadro y vuelve, con sumas acumuladas por filas.
      if (!this.trSumas.length) this.trSumas = [this.cuadroNuevo(W, H, 'suma'), this.cuadroNuevo(W, H, 'suma')]
      const P = tr.progreso
      const prog = P <= 0.5 ? P * 2 : (1 - P) * 2
      const ventana = 1 + Math.trunc(Math.trunc(W / 2) * prog)
      gl.useProgram(this.borron.p)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.trCuadros[0].tex)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, this.trCuadros[1].tex)
      gl.uniform1i(this.borron.u('A'), 0)
      gl.uniform1i(this.borron.u('B'), 1)
      gl.uniform1i(this.borron.u('S'), 2)
      gl.uniform1f(this.borron.u('P'), P)
      gl.uniform1i(this.borron.u('W'), W)
      gl.uniform1i(this.borron.u('ventana'), ventana)
      gl.uniform1i(this.borron.u('tipo'), 0)
      // Sin leer de lo que se escribe (las sumas del cuadro anterior seguirían puestas).
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, this.trSumas[1].tex)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.trSumas[0].fb)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      let de = 0
      gl.uniform1i(this.borron.u('tipo'), 1)
      gl.activeTexture(gl.TEXTURE2)
      for (let paso = 1; paso < W; paso *= 2) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.trSumas[1 - de].fb)
        gl.bindTexture(gl.TEXTURE_2D, this.trSumas[de].tex)
        gl.uniform1i(this.borron.u('paso'), paso)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        de = 1 - de
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, this.trSumas[de].tex)
      gl.uniform1i(this.borron.u('tipo'), 2)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.activeTexture(gl.TEXTURE0)
      return
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.useProgram(this.transicion.p)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.trCuadros[0].tex)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.trCuadros[1].tex)
    gl.uniform1i(this.transicion.u('A'), 0)
    gl.uniform1i(this.transicion.u('B'), 1)
    gl.uniform1i(this.transicion.u('tipo'), tipo)
    gl.uniform1f(this.transicion.u('P'), tr.progreso)
    gl.uniform2i(this.transicion.u('tam'), W, H)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.activeTexture(gl.TEXTURE0)
  }

  /** Un cuadro ya hecho (del tamaño que sea) estirado al cuadro entero, en `destino`. */
  private pintarCuadroHecho(img: ImagenFuente, W: number, H: number, destino: WebGLFramebuffer): void {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, destino)
    gl.viewport(0, 0, W, H)
    gl.disable(gl.BLEND)
    gl.useProgram(this.capa.p)
    gl.activeTexture(gl.TEXTURE0)
    this.ponerFuente(img)
    gl.uniform1i(this.capa.u('imagen'), 0)
    gl.uniform2f(this.capa.u('cuadro'), W, H)
    gl.uniform2f(this.capa.u('tam'), W, H)
    gl.uniform1f(this.capa.u('giro'), 0)
    gl.uniform2f(this.capa.u('pivote'), W / 2, H / 2)
    gl.uniform2f(this.capa.u('ancla'), 0.5, 0.5)
    gl.uniform4f(this.capa.u('recorte'), 0, 0, 0, 0)
    gl.uniform2f(this.capa.u('voltear'), 0, 0)
    gl.uniform1i(this.capa.u('conMarco'), 0)
    gl.uniform1i(this.capa.u('conEsquinas'), 0)
    gl.uniform1f(this.capa.u('despliegue'), 1)
    gl.uniform1i(this.capa.u('premult'), 0)
    gl.uniform1f(this.capa.u('opacidad'), 1)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  private pintarClip(p: Pintura, W: number, H: number, img: ImagenFuente | null, destino: WebGLFramebuffer | null = null): void {
    const gl = this.gl
    // 1. El clip con su color, en el primer lienzo.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.capas[0].fb)
    gl.viewport(0, 0, W, H)
    gl.disable(gl.BLEND)
    gl.useProgram(this.clip.p)
    gl.activeTexture(gl.TEXTURE0)
    this.ponerFuente(img)
    gl.uniform1i(this.clip.u('fuente'), 0)
    const c = p.color
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.texCurvas)
    if (c.curvas) {
      const n = c.curvas.r.length
      const datos = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) datos.set([c.curvas.r[i], c.curvas.g[i], c.curvas.b[i], 1], i * 4)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 1, 0, gl.RGBA, gl.FLOAT, datos)
      gl.uniform1f(this.clip.u('nCurva'), n)
    }
    gl.uniform1i(this.clip.u('curvas'), 1)
    const lut = c.lut ? this.texturaLut(c.lut.archivo) : null
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_3D, lut?.tex ?? null)
    gl.uniform1i(this.clip.u('lut'), 2)
    gl.uniform1i(this.clip.u('conLut'), lut ? 1 : 0)
    if (lut && c.lut) {
      gl.uniform1f(this.clip.u('nLut'), lut.n)
      gl.uniform1f(this.clip.u('intensidadLut'), Math.min(1, Math.max(0, c.lut.intensidad)))
    }
    gl.uniform1i(this.clip.u('conCurvas'), c.curvas ? 1 : 0)
    gl.uniform2f(this.clip.u('cuadro'), W, H)
    gl.uniform4f(this.clip.u('ventana'), p.ventana.x, p.ventana.y, p.ventana.w, p.ventana.h)
    gl.uniform4f(this.clip.u('destino'), p.destino.x, p.destino.y, p.destino.w, p.destino.h)
    gl.uniform4f(this.clip.u('vista'), p.vista.x, p.vista.y, p.vista.w, p.vista.h)
    gl.uniform3f(this.clip.u('eq'), c.brillo, c.contraste, c.saturacion)
    gl.uniform1i(this.clip.u('conMatriz'), c.matriz ? 1 : 0)
    // La matriz va por filas; GLSL la quiere por columnas.
    if (c.matriz) gl.uniformMatrix3fv(this.clip.u('matriz'), true, c.matriz)
    gl.uniform1i(this.clip.u('invertir'), c.invertir ? 1 : 0)
    gl.uniform1f(this.clip.u('rgbPx'), c.rgb)
    gl.uniform1i(this.clip.u('conZona'), c.zona ? 1 : 0)
    if (c.zona) {
      gl.uniform3f(this.clip.u('zonaSel'), c.zona.matiz, c.zona.ancho, c.zona.suave)
      gl.uniform3f(this.clip.u('zonaCambio'), c.zona.giro, c.zona.sat, c.zona.luz)
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    let lista = 0
    // 2. El desenfoque: horizontal al segundo lienzo y vertical de vuelta al primero.
    if (p.desenfoque > 0.3) {
      gl.useProgram(this.desenfoque.p)
      gl.uniform1f(this.desenfoque.u('sigma'), p.desenfoque)
      gl.uniform1i(this.desenfoque.u('imagen'), 0)
      gl.activeTexture(gl.TEXTURE0)
      for (const [de, a, paso] of [
        [0, 1, [1 / W, 0]],
        [1, 0, [0, 1 / H]]
      ] as const) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.capas[a].fb)
        gl.bindTexture(gl.TEXTURE_2D, this.capas[de].tex)
        gl.uniform1i(this.desenfoque.u('etapa'), de)
        gl.uniform2f(this.desenfoque.u('paso'), paso[0], paso[1])
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      lista = 0
    }
    // 2b. Las zonas tapadas: en negro, o difuminadas con una caja (dos pasadas en cada dirección, como boxblur lp=2).
    for (const z of p.zonas ?? []) this.taparZona(z, W, H)
    // 3. Al cuadro, con Transformar, el recorte y su opacidad.
    gl.bindFramebuffer(gl.FRAMEBUFFER, destino)
    gl.useProgram(this.poner.p)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.capas[lista].tex)
    gl.uniform1i(this.poner.u('imagen'), 0)
    gl.uniform2f(this.poner.u('cuadro'), W, H)
    gl.uniform2f(this.poner.u('tam'), p.tam.w, p.tam.h)
    gl.uniform1f(this.poner.u('giro'), (p.giro * Math.PI) / 180)
    gl.uniform2f(this.poner.u('centro'), p.centro.x, p.centro.y)
    gl.uniform4f(this.poner.u('recorte'), p.recorte.izq, p.recorte.der, p.recorte.arr, p.recorte.aba)
    gl.uniform1f(this.poner.u('opacidad'), p.opacidad)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  /** Tapa una zona del primer lienzo (el clip ya con su color y su desenfoque). Los lienzos guardan la primera fila abajo. */
  private taparZona(z: ZonaPintura, W: number, H: number): void {
    const gl = this.gl
    const y = H - z.y - z.h
    gl.disable(gl.BLEND)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(z.x, y, z.w, z.h)
    if (z.negro && !z.suave) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.capas[0].fb)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.disable(gl.SCISSOR_TEST)
      return
    }
    const copiar = (de: number, a: number) => {
      gl.disable(gl.SCISSOR_TEST)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.capas[de].fb)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.capas[a].fb)
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.enable(gl.SCISSOR_TEST)
    }
    // Con borde suave, el original se guarda en el tercer lienzo para fundirlo al final.
    if (z.suave) copiar(0, 2)
    if (z.negro) {
      this.fundirZona(z, y, W, H)
      return
    }
    copiar(0, 1)
    gl.useProgram(this.caja.p)
    gl.viewport(0, 0, W, H)
    gl.uniform1i(this.caja.u('imagen'), 0)
    gl.uniform4i(this.caja.u('zona'), z.x, y, z.w, z.h)
    gl.uniform1i(this.caja.u('radio'), Math.max(1, Math.round(z.radio)))
    gl.activeTexture(gl.TEXTURE0)
    let de = 1
    for (const dir of [[1, 0], [1, 0], [0, 1], [0, 1]]) {
      const a = 1 - de
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.capas[a].fb)
      gl.bindTexture(gl.TEXTURE_2D, this.capas[de].tex)
      gl.uniform2i(this.caja.u('dir'), dir[0], dir[1])
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      de = a
    }
    if (z.suave) {
      this.fundirZona(z, y, W, H)
      return
    }
    // Tras cuatro pasadas, el resultado está en el segundo lienzo (fuera de la zona, la copia): vuelve al primero.
    copiar(1, 0)
    gl.disable(gl.SCISSOR_TEST)
  }

  /** El óvalo de una zona de borde suave: lo tapado (segundo lienzo) sobre el original (tercero), en el primero. */
  private fundirZona(z: ZonaPintura, y: number, W: number, H: number): void {
    const gl = this.gl
    gl.useProgram(this.ovalo.p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.capas[0].fb)
    gl.viewport(0, 0, W, H)
    gl.uniform1i(this.ovalo.u('tapada'), 0)
    gl.uniform1i(this.ovalo.u('original'), 1)
    gl.uniform4i(this.ovalo.u('zona'), z.x, y, z.w, z.h)
    gl.uniform1f(this.ovalo.u('suave'), z.suave)
    gl.uniform1i(this.ovalo.u('negro'), z.negro ? 1 : 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.capas[2].tex)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.capas[1].tex)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.disable(gl.SCISSOR_TEST)
  }

  private pintarCapa(c: PinturaCapa, W: number, H: number, img: ImagenFuente): void {
    const gl = this.gl
    const efectos = Boolean(c.marco || c.sombra || c.desenfoque > 0.05 || c.fusion)
    gl.bindFramebuffer(gl.FRAMEBUFFER, efectos ? this.capas[0].fb : null)
    gl.viewport(0, 0, W, H)
    gl.useProgram(this.capa.p)
    gl.activeTexture(gl.TEXTURE0)
    this.ponerFuente(img)
    gl.uniform1i(this.capa.u('imagen'), 0)
    gl.uniform2f(this.capa.u('cuadro'), W, H)
    gl.uniform2f(this.capa.u('tam'), c.tam.w, c.tam.h)
    gl.uniform1f(this.capa.u('giro'), (c.giro * Math.PI) / 180)
    gl.uniform2f(this.capa.u('pivote'), c.pivote.x, c.pivote.y)
    gl.uniform2f(this.capa.u('ancla'), c.ancla.x, c.ancla.y)
    gl.uniform4f(this.capa.u('recorte'), c.recorte.izq, c.recorte.der, c.recorte.arr, c.recorte.aba)
    gl.uniform2f(this.capa.u('voltear'), c.voltearH ? 1 : 0, c.voltearV ? 1 : 0)
    gl.uniform1i(this.capa.u('conMarco'), c.marco ? 1 : 0)
    gl.uniform1i(this.capa.u('conEsquinas'), c.homografia ? 1 : 0)
    gl.uniform1f(this.capa.u('despliegue'), c.despliegue ?? 1)
    // WebGL lee las matrices por columnas: la de escena.ts va por filas.
    if (c.homografia) {
      const m = c.homografia
      gl.uniformMatrix3fv(this.capa.u('homo'), false, [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]])
    }
    if (c.marco) {
      gl.uniform2f(this.capa.u('trabajo'), c.marco.trabajo.w, c.marco.trabajo.h)
      gl.uniform1f(this.capa.u('radio'), c.marco.radio)
      gl.uniform1f(this.capa.u('borde'), c.marco.borde)
      gl.uniform3f(this.capa.u('colorBorde'), ...c.marco.colorBorde)
    }
    gl.uniform1i(this.capa.u('premult'), efectos ? 1 : 0)
    if (!efectos) {
      gl.uniform1f(this.capa.u('opacidad'), c.opacidad)
      // Con su transparencia sobre lo de debajo (como overlay de FFmpeg).
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      return
    }
    // Con efectos, como el MP4: la capa con sus esquinas y su borde en el primer lienzo; debajo, su sombra; todo
    // difuminado; y al cuadro con su opacidad (normal o con su modo de fusión).
    gl.uniform1f(this.capa.u('opacidad'), 1)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    const difuminar = (sigma: number, corre: [number, number], sombra: PinturaCapa['sombra']) => {
      gl.useProgram(this.difuminar.p)
      gl.uniform1i(this.difuminar.u('imagen'), 0)
      gl.uniform1f(this.difuminar.u('sigma'), sigma)
      gl.activeTexture(gl.TEXTURE0)
      for (const [de, a, paso] of [
        [0, 1, [1 / W, 0]],
        [1, 0, [0, 1 / H]]
      ] as const) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.capas[a].fb)
        gl.bindTexture(gl.TEXTURE_2D, this.capas[de].tex)
        gl.uniform2f(this.difuminar.u('paso'), paso[0], paso[1])
        gl.uniform2f(this.difuminar.u('corre'), de === 0 ? corre[0] : 0, de === 0 ? corre[1] : 0)
        const aSombra = de === 1 && sombra
        gl.uniform1i(this.difuminar.u('aSombra'), aSombra ? 1 : 0)
        if (aSombra) gl.uniform4f(this.difuminar.u('sombra'), ...sombra.color, sombra.opacidad)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
    }
    if (c.sombra) {
      // Se corre abajo a la derecha de la capa (girada con ella); los lienzos guardan la primera fila abajo.
      const a = (c.giro * Math.PI) / 180
      const k = c.sombra.corre
      const ox = k * (Math.cos(a) - Math.sin(a))
      const oy = k * (Math.sin(a) + Math.cos(a))
      difuminar(c.sombra.sigma, [ox / W, -oy / H], c.sombra)
      // La capa encima de su sombra.
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.capas[0].fb)
      gl.useProgram(this.capa.p)
      gl.bindTexture(gl.TEXTURE_2D, this.fuenteActual)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.disable(gl.BLEND)
    }
    if (c.desenfoque > 0.05) difuminar(c.desenfoque, [0, 0], null)
    // Al cuadro.
    const modo = c.fusion ? MODOS.indexOf(c.fusion) + 1 : 0
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.useProgram(this.componer.p)
    if (modo > 0) {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, this.fondo)
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H)
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.capas[0].tex)
    gl.uniform1i(this.componer.u('imagen'), 0)
    gl.uniform1i(this.componer.u('fondo'), 1)
    gl.uniform1f(this.componer.u('opacidad'), c.opacidad)
    gl.uniform1i(this.componer.u('modo'), Math.max(0, modo))
    if (modo > 0) gl.disable(gl.BLEND)
    else {
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
}
