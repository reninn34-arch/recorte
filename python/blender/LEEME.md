# Crear en 3D con Blender

Escribes un script de Python en `codigo` y Blender lo corre por detrás, sin abrir su ventana. Todo lo de «El taller» ya está
importado, junto con `bpy`, `math` y `Vector`; puedes usar cualquier cosa de bpy. Sale una imagen para que lo mires y, con
`guardar`, entra a la biblioteca listo para `escena_3d`.

## Cómo se trabaja
1. Haz una primera versión, mira la imagen y corrige. La escena queda guardada: con `continuar` solo escribes lo que cambia
   (`bpy.data.objects['pelo']`), no todo otra vez.
2. Cuando se vea bien, `guardar: true`.
3. Úsalo en `escena_3d`: un personaje u objeto con `"modelo": "<id>"`; un escenario con `"ambiente": "<id>"`.

## Medidas
- El frente mira a -Y, arriba es +Z, y `.L` (la izquierda del personaje) es +X. Todo apoya en z = 0.
- Personaje: 1 de alto, con un solo esqueleto. Objeto: centrado en el origen.
- Escenario: ahí un personaje mide 1.4 y actúa en el origen, en un claro de unos 2.5 de radio. La cámara mira desde -Y: lo
  importante va detrás (Y de 2 a 12) y a los lados, nada por delante. `luces(cielo='#…')` elige el color del cielo.

## Un personaje
Lo más rápido es `muneco(...)`: ya trae cuerpo, cara, pelo, esqueleto y trece animaciones. Cámbiale lo que haga falta y
agrégale lo suyo:

    esq, p = muneco(piel='#8ecae6', ropa='#ffb703', peinado=None, cabeza=0.34, grosor=1.2, linea=0.004)
    c = punto(esq, 'cabeza', 0.5)
    for lado, s in LADOS:
        vestir(cilindro('oreja', c + Vector((s*0.1, 0, 0.2)), 0.05, 0.16, '#8ecae6', punta=0.01), esq, 'cabeza')

Para uno distinto (animal de pie, robot, monstruo) hazlo tú: `esqueleto(...)` con sus medidas, las piezas con `tubo`, `masa`,
`esfera` y `punto(esq, 'brazo.L')` para ponerlas donde van, `vestir(pieza, esq, huesos)` en cada una y al final
`animaciones(esq)`. Las animaciones salen del esqueleto: sirven para cualquier proporción.

Una animación suya:

    accion(esq, 'dormirse', [(0, {}), (1, {'cabeza': (25, 0, 8), 'cuerpo': (0, 0, -0.02)}), (2, {'cabeza': (20, 0, 8)})])

Para uno de cuatro patas o con alas, arma tu propia armature con bpy y anima sus huesos en acciones (`bpy.data.actions`): cada
acción sale como una animación con su nombre.

## Animaciones nuevas para un personaje que ya existe
Con `importa: "<id>"` (uno de la biblioteca: Zuno, uno que trajo el usuario…) se abre con su esqueleto, sus animaciones y sus
caras; la respuesta dice sus huesos, sus animaciones y los nombres de sus caras. Al guardar sin `nombre` (o con el suyo), se
le suman las animaciones nuevas y sigue con todo lo suyo.

    huesos()                                   # imprime cada hueso, su padre y hacia dónde apunta
    animar('pensar', [(0, {}), (0.6, {'cabeza': (8, 0, 12), 'brazo.R': (0, 0, 70)}), (2.4, {})])
    animar('caminar_mirando_atras', [(0, {'cabeza': (0, 60, 0)})], desde='caminar')   # encima de una que ya tiene
    cara('pensar', [(0, 'Normal'), (0.5, 'Preocupado'), (2.2, 'Normal')])

- Una pose dice cuántos grados gira cada hueso sobre su reposo, en sus propios ejes (Y va a lo largo del hueso: girar en Y
  es torcerlo); `'mueve': {'raiz': (0, 0, -0.1)}` lo corre. Mira la imagen y corrige: los ejes cambian de un esqueleto a otro.
- `desde`: la nueva va encima de otra (camina y además saluda). `repite=False` para las que no se repiten (caerse).
- Lo que en sus animaciones está escondido (lágrimas, vapor…) sigue escondido.

## Un escenario
    s = terreno(color='#8fc46a')
    dispersar([arbol(), pino()], 26, suelo=s)
    dispersar(roca(), 8, desde=1, hasta=6, suelo=s, semilla=9)
    c = casa(); c.location = (3.4, 4.2, altura(s, 3.4, 4.2))
    luces(cielo='#bfe3f7')

Para un interior: `caja` para el piso y las paredes (sin la de la cámara ni el techo), y los muebles con las mismas formas.

## Estilos
- Caricatura: formas redondas, colores vivos, `linea=0.004` o `contorno(pieza)`.
- Plastilina: `deformar(pieza, 0.01, 0.1)` y `rugosidad=0.8`.
- Low poly: `detalle` bajo (6 a 10) y `pieza.data.shade_flat()`.
- Realista: `cabeza=0.13`, `metal`, `rugosidad` y `transparente` en `material(...)`.
- Solo sale bien lo que hace `material(...)`: los nodos complicados de Blender se pierden al pasar a .glb. En un video hecho
  aquí (`hacer: "video"`) sí sirve todo.

## Desde Three.js
Con `threejs` le das un módulo que exporta `crear(THREE)`; llega ya convertido a la escena y tu script le pone los huesos, las
animaciones o los materiales. Con `importa` partes de un archivo (.glb, .fbx, .obj, .blend…).

## Un video hecho aquí
`hacer: "video"` renderiza con Blender (cámara, luces y movimiento tuyos). Úsalo para lo que `escena_3d` no hace; con personajes
de la biblioteca es más fácil `escena_3d`. `hacer: "previa"` enseña cuatro cuadros antes.

    duracion(4)
    esq, p = muneco()
    actuar(esq, [(0, 'saludar'), (2.4, 'celebrar')])
    luces(cielo='#ffd9a0')
    mover_camara([(0, (0, -5, 1.2), (0, 0, 0.6)), (4, (1, -3, 0.9), (0, 0, 0.6))])
