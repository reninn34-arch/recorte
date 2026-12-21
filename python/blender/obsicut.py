"""
El taller de Obsicut dentro de Blender: lo que un agente necesita para crear personajes, escenarios y objetos sin pelear con
Blender. Todo se puede mezclar con bpy normal.

Medidas: un personaje mide 1 de alto (Obsicut lo pone después al tamaño de la escena); en un escenario, un personaje mide 1.4.
El frente mira a -Y, arriba es +Z y la izquierda del personaje (.L) es +X. La acción de un escenario pasa en el origen.
"""
import math
import os
import random

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector, noise

FPS = 24
_colores = {}


# ------------------------------------------------------------------------------------------------ colores y formas
def rgb(color):
    """'#rrggbb' (como en la web) o (r, g, b) de 0 a 1: el color lineal de Blender."""
    if isinstance(color, str):
        h = color.lstrip('#')
        color = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92 for c in color[:3]) + (1.0,)


def material(color='#cccccc', rugosidad=0.65, metal=0.0, brilla=0.0, transparente=0.0, nombre=None):
    """Un material que se ve igual en Blender y en las escenas 3D. `brilla`: emite luz de su color (0 a 5)."""
    if isinstance(color, bpy.types.Material):
        return color
    nombre = nombre or f'color {color} {rugosidad} {metal} {brilla} {transparente}'
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = rgb(color)
    b.inputs['Roughness'].default_value = rugosidad
    b.inputs['Metallic'].default_value = metal
    if brilla:
        b.inputs['Emission Color'].default_value = rgb(color)
        b.inputs['Emission Strength'].default_value = brilla
    if transparente:
        b.inputs['Alpha'].default_value = 1 - transparente
        m.surface_render_method = 'BLENDED'
    m.diffuse_color = rgb(color)
    return m


def plano(color):
    """Un color sin luces ni sombras: contornos y dibujos planos."""
    nombre = f'plano {color}'
    m = bpy.data.materials.get(nombre)
    if m:
        return m
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    f = nt.nodes.new('ShaderNodeBackground')
    f.inputs[0].default_value = rgb(color)
    nt.links.new(f.outputs[0], nt.nodes.new('ShaderNodeOutputMaterial').inputs[0])
    m.use_backface_culling = True
    m.diffuse_color = rgb(color)
    return m


def malla(nombre, vertices, caras, color='#cccccc', suave=True):
    """Una malla hecha a mano."""
    d = bpy.data.meshes.new(nombre)
    d.from_pydata([tuple(v) for v in vertices], [], caras)
    d.validate()
    d.update()
    o = bpy.data.objects.new(nombre, d)
    bpy.context.scene.collection.objects.link(o)
    d.materials.append(material(color))
    if suave:
        d.shade_smooth()
    return o


def _hecha(nombre, color, en, escala, giro, suave):
    o = bpy.context.object
    o.name = nombre
    o.location = en
    o.rotation_euler = [math.radians(g) for g in giro]
    o.scale = escala if hasattr(escala, '__len__') else (escala,) * 3
    aplicar(o)
    o.data.materials.append(material(color))
    if suave:
        o.data.shade_smooth()
    return o


def esfera(nombre='esfera', en=(0, 0, 0), radio=0.5, color='#cccccc', escala=1, giro=(0, 0, 0), detalle=32):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radio, segments=detalle, ring_count=detalle // 2)
    return _hecha(nombre, color, en, escala, giro, True)


def caja(nombre='caja', en=(0, 0, 0), medidas=(1, 1, 1), color='#cccccc', giro=(0, 0, 0), borde=0.03):
    """`borde`: lo redondeado de sus cantos."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = _hecha(nombre, color, en, medidas, giro, False)
    if borde:
        m = o.modifiers.new('borde', 'BEVEL')
        m.width, m.segments = min(borde, min(medidas) * 0.45), 3
        _aplicar_modificadores(o)
        o.data.shade_smooth()
        o.data.set_sharp_from_angle(angle=math.radians(50))
    return o


def cilindro(nombre='cilindro', en=(0, 0, 0), radio=0.5, alto=1, color='#cccccc', giro=(0, 0, 0), punta=None, detalle=32, borde=0.015):
    """`punta`: el radio de arriba si es distinto (0 = cono)."""
    bpy.ops.mesh.primitive_cone_add(radius1=radio, radius2=radio if punta is None else punta, depth=alto, vertices=detalle)
    o = _hecha(nombre, color, en, 1, giro, False)
    if borde:
        m = o.modifiers.new('borde', 'BEVEL')
        m.width, m.segments, m.limit_method = min(borde, radio * 0.4, alto * 0.4), 3, 'ANGLE'
        _aplicar_modificadores(o)
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=math.radians(50))
    return o


def dona(nombre='dona', en=(0, 0, 0), radio=0.5, grosor=0.15, color='#cccccc', giro=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=radio, minor_radius=grosor)
    return _hecha(nombre, color, en, 1, giro, True)


def tubo(nombre, puntos, radios, color='#cccccc', detalle=20, suaviza=6, ancho=1.0):
    """
    Un cuerpo que pasa por `puntos` con el radio de cada uno (brazos, torsos, colas, troncos, cables, sonrisas). `suaviza`:
    anillos entre punto y punto. `ancho`: lo ancho (en X) contra lo hondo.
    """
    P = [Vector(p) for p in puntos]
    R = list(radios) if hasattr(radios, '__len__') else [radios] * len(P)

    def curva(v, i, k):
        a, b, c, d = v[max(0, i - 1)], v[i], v[min(len(v) - 1, i + 1)], v[min(len(v) - 1, i + 2)]
        return (b * 2 + (c - a) * k + (a * 2 - b * 5 + c * 4 - d) * k * k + (b * 3 - a - c * 3 + d) * k * k * k) * 0.5

    camino, radio = [], []
    for i in range(len(P) - 1):
        for j in range(suaviza):
            camino.append(curva(P, i, j / suaviza))
            radio.append(max(1e-4, curva(R, i, j / suaviza)))
    camino.append(P[-1])
    radio.append(R[-1])
    # las puntas, redondas
    for al_final in (False, True):
        c, r = (camino[-1], radio[-1]) if al_final else (camino[0], radio[0])
        d = (camino[-1] - camino[-2] if al_final else camino[0] - camino[1]).normalized()
        for g in (30, 55, 75, 88):
            q, s = c + d * r * math.sin(math.radians(g)), r * math.cos(math.radians(g))
            camino.insert(len(camino) if al_final else 0, q)
            radio.insert(len(radio) if al_final else 0, s)
    V, C, lado = [], [], None
    for i, c in enumerate(camino):
        t = (camino[min(i + 1, len(camino) - 1)] - camino[max(i - 1, 0)]).normalized()
        if lado is None:
            lado = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        lado = (lado - t * lado.dot(t)).normalized()
        otro = t.cross(lado)
        for j in range(detalle):
            a = j / detalle * math.tau
            V.append(c + lado * math.cos(a) * radio[i] * ancho + otro * math.sin(a) * radio[i])
    for i in range(len(camino) - 1):
        for j in range(detalle):
            a, b = i * detalle + j, i * detalle + (j + 1) % detalle
            C.append((a, b, b + detalle, a + detalle))
    C.append(tuple(reversed(range(detalle))))
    C.append(tuple(range(len(V) - detalle, len(V))))
    return malla(nombre, V, C, color)


def masa(nombre, bolas, color='#cccccc', detalle=0.04):
    """
    Un cuerpo de una sola pieza fundiendo `bolas` [(x, y, z, radio), …]: criaturas, nubes, hocicos, zapatos. Pon las bolas
    encimadas. `detalle`: lo fino de la malla (más chico, más fino y más lento).
    """
    mb = bpy.data.metaballs.new(nombre)
    mb.resolution = mb.render_resolution = detalle
    mb.threshold = 0.35
    for b in bolas:
        e = mb.elements.new()
        e.co = b[:3]
        e.radius = b[3] * 1.45
    o = bpy.data.objects.new(nombre + ' masa', mb)
    bpy.context.scene.collection.objects.link(o)
    _solo(o)
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.object
    o.name = nombre
    o.data.materials.clear()
    o.data.materials.append(material(color))
    o.data.shade_smooth()
    return o


# ------------------------------------------------------------------------------------------------ herramientas
def _solo(*objetos):
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objetos:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objetos[0]


def aplicar(*objetos):
    """Fija la posición, el giro y la escala en la malla."""
    for o in objetos:
        _solo(o)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def _aplicar_modificadores(o):
    _solo(o)
    for m in list(o.modifiers):
        if m.type != 'ARMATURE':
            bpy.ops.object.modifier_apply(modifier=m.name)


def unir(nombre, *objetos):
    """Varias mallas en un solo objeto (cada parte conserva su color y sus huesos)."""
    objetos = [x for o in objetos for x in (o if isinstance(o, (list, tuple)) else [o])]
    for o in objetos:
        _aplicar_modificadores(o)
    _solo(*objetos)
    if len(objetos) > 1:
        bpy.ops.object.join()
    o = bpy.context.object
    o.name = nombre
    return o


def suavizar(o, veces=1):
    """Subdivide y redondea."""
    m = o.modifiers.new('suave', 'SUBSURF')
    m.levels = m.render_levels = veces
    _aplicar_modificadores(o)
    return o


def deformar(o, fuerza=0.05, tamano=0.6, semilla=1):
    """Irregular, como hecho a mano: rocas, troncos, montañas."""
    normales = [v.normal.copy() for v in o.data.vertices]
    for v, n in zip(o.data.vertices, normales):
        v.co += n * noise.noise(v.co / tamano + Vector((semilla * 7.3, 0, 0))) * fuerza
    o.data.update()
    return o


def copiar(o, en=(0, 0, 0), giro=0, escala=1):
    """Una copia que comparte la malla (no pesa más)."""
    c = o.copy()
    bpy.context.scene.collection.objects.link(c)
    c.location = en
    c.rotation_euler = (0, 0, math.radians(giro))
    c.scale = escala if hasattr(escala, '__len__') else (escala,) * 3
    return c


def contorno(o, grosor=0.006, color='#141416'):
    """La línea de dibujo alrededor (caricatura, anime). Llámalo después de vestir: copia también los huesos."""
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    c.name = o.name + ' contorno'
    c.visible_shadow = False
    normales = [v.normal.copy() for v in c.data.vertices]
    for v, n in zip(c.data.vertices, normales):
        v.co += n * grosor
    c.data.flip_normals()
    c.data.materials.clear()
    c.data.materials.append(plano(color))
    for p in c.data.polygons:
        p.material_index = 0
    return c


def importar(ruta):
    """Trae un .glb, .gltf, .fbx, .obj, .stl, .ply o .blend. Devuelve lo que trajo."""
    antes = set(bpy.data.objects)
    tipo = os.path.splitext(ruta)[1].lower()
    if tipo in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=ruta)
    elif tipo == '.fbx':
        (bpy.ops.wm.fbx_import if hasattr(bpy.types, 'WM_OT_fbx_import') else bpy.ops.import_scene.fbx)(filepath=ruta)
    elif tipo == '.obj':
        bpy.ops.wm.obj_import(filepath=ruta)
    elif tipo == '.stl':
        bpy.ops.wm.stl_import(filepath=ruta)
    elif tipo == '.ply':
        bpy.ops.wm.ply_import(filepath=ruta)
    elif tipo == '.blend':
        with bpy.data.libraries.load(ruta) as (de, a):
            a.objects = list(de.objects)
            a.actions = list(de.actions)
        for o in a.objects:
            if o and o.type in ('MESH', 'ARMATURE', 'EMPTY', 'CURVE', 'SURFACE', 'FONT', 'META'):
                bpy.context.scene.collection.objects.link(o)
        for x in a.actions:
            if x:
                x.use_fake_user = True
    else:
        raise ValueError(f'No sé abrir «{tipo}»: usa .glb, .fbx, .obj, .stl, .ply o .blend')
    return [o for o in bpy.data.objects if o not in antes]


# ------------------------------------------------------------------------------------------------ el esqueleto
LADOS = (('L', 1), ('R', -1))


def esqueleto(alto=1.0, cabeza=0.26, piernas=0.4, hombros=0.11, caderas=0.06, brazos=0.36, pie=0.1):
    """
    Un esqueleto de persona, con medidas en partes del alto: `cabeza` (0.13 realista, 0.26 caricatura, 0.42 chibi), `piernas`
    (de la cadera al suelo), `hombros` y `caderas` (del centro a la articulación), `brazos` (del hombro a la mano), `pie`.
    Huesos: raiz, cadera, columna, pecho, cuello, cabeza y, con .L y .R, brazo, antebrazo, mano, muslo, pierna, pie, punta.
    """
    H = alto
    zc, zh = piernas * H, (1 - cabeza) * H
    tronco = zh - zc
    zs = zc + tronco * 0.75
    d = bpy.data.armatures.new('esqueleto')
    e = bpy.data.objects.new('esqueleto', d)
    bpy.context.scene.collection.objects.link(e)
    _solo(e)
    bpy.ops.object.mode_set(mode='EDIT')

    def hueso(nombre, a, b, padre=None, deforma=True):
        x = d.edit_bones.new(nombre)
        x.head, x.tail = a, b
        x.use_deform = deforma
        if padre:
            x.parent = d.edit_bones[padre]

    hueso('raiz', (0, 0, 0), (0, 0.15 * H, 0), None, False)
    hueso('cadera', (0, 0, zc), (0, 0, zc + tronco * 0.28), 'raiz')
    hueso('columna', (0, 0, zc + tronco * 0.28), (0, 0, zc + tronco * 0.58), 'cadera')
    hueso('pecho', (0, 0, zc + tronco * 0.58), (0, 0, zc + tronco * 0.92), 'columna')
    hueso('cuello', (0, 0, zc + tronco * 0.92), (0, 0, zh), 'pecho')
    hueso('cabeza', (0, 0, zh), (0, 0, H), 'cuello')
    tob = pie * H * 0.45
    for l, s in LADOS:
        # los brazos, separados del cuerpo: así la piel no se pega al torso
        baja = Vector((s * 0.75, 0, -0.66)).normalized()
        a = Vector((s * hombros * H, 0, zs))
        b, c = a + baja * brazos * H * 0.45, a + baja * brazos * H * 0.86
        hueso(f'brazo.{l}', a, b, 'pecho')
        hueso(f'antebrazo.{l}', b, c, f'brazo.{l}')
        hueso(f'mano.{l}', c, a + baja * brazos * H, f'antebrazo.{l}')
        x = s * caderas * H
        rod = tob + (zc - tob) * 0.48
        hueso(f'muslo.{l}', (x, 0, zc), (x, 0, rod), 'cadera')
        hueso(f'pierna.{l}', (x, 0, rod), (x, 0, tob), f'muslo.{l}')
        hueso(f'pie.{l}', (x, 0, tob), (x, -pie * H * 0.62, tob * 0.3), f'pierna.{l}')
        hueso(f'punta.{l}', (x, -pie * H * 0.62, tob * 0.3), (x, -pie * H, tob * 0.3), f'pie.{l}')
    bpy.ops.object.mode_set(mode='OBJECT')
    for p in e.pose.bones:
        p.rotation_mode = 'QUATERNION'
    return e


def punto(esq, hueso, k=0.0):
    """Dónde está un hueso en reposo (k: 0 su comienzo, 1 su final)."""
    b = esq.data.bones[hueso]
    return b.head_local.lerp(b.tail_local, k)


def vestir(o, esq, huesos=None):
    """
    Pega una malla al esqueleto. `huesos`: el nombre de uno (pieza rígida: cabeza, ojos, casco), una lista (un brazo:
    ['brazo.L', 'antebrazo.L', 'mano.L']) o nada (un cuerpo de una pieza: lo reparte solo).
    """
    aplicar(o)
    o.vertex_groups.clear()
    if isinstance(huesos, str):
        huesos = [huesos]
    if huesos is None:
        _solo(esq, o)
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        if all(sum(g.weight for g in v.groups) > 0.01 for v in o.data.vertices):
            return o
        # Blender no pudo con esta malla: se reparte por cercanía
        o.modifiers.clear()
        o.parent = None
        o.matrix_world = Matrix()
        o.vertex_groups.clear()
        huesos = [b.name for b in esq.data.bones if b.use_deform]
    for h in huesos:
        if h not in esq.data.bones:
            raise ValueError(f'No hay hueso «{h}». Están: {", ".join(b.name for b in esq.data.bones)}')
    grupos = {h: o.vertex_groups.new(name=h) for h in huesos}
    seg = {h: (esq.data.bones[h].head_local.copy(), esq.data.bones[h].tail_local.copy()) for h in huesos}
    fino = max(b.tail_local.z for b in esq.data.bones) * 0.004
    for v in o.data.vertices:
        w = []
        for h, (a, b) in seg.items():
            ab = b - a
            k = max(0, min(1, (v.co - a).dot(ab) / max(1e-9, ab.length_squared)))
            w.append((1 / ((v.co - (a + ab * k)).length + fino) ** 4, h))
        w = sorted(w, reverse=True)[:4]
        total = sum(x for x, _ in w)
        for x, h in w:
            if x / total > 0.01:
                grupos[h].add([v.index], x / total, 'REPLACE')
    m = o.modifiers.new('esqueleto', 'ARMATURE')
    m.object = esq
    o.parent = esq
    return o


# ------------------------------------------------------------------------------------------------ las poses
def _giro(inclina=0, gira=0, ladea=0):
    """Grados: inclina hacia adelante, gira hacia su izquierda, ladea hacia su izquierda."""
    return Matrix.Rotation(math.radians(gira), 3, 'Z') @ Matrix.Rotation(math.radians(inclina), 3, 'X') @ Matrix.Rotation(math.radians(ladea), 3, 'Y')


def _apunta(desde, hacia):
    return desde.normalized().rotation_difference(hacia.normalized()).to_matrix()


_DE_PIE = {'cuerpo': (0, 0, 0), 'cadera': (0, 0, 0), 'pecho': (0, 0, 0), 'cabeza': (0, 0, 0), 'brazo': (3, 9), 'codo': 12, 'mano': (0, 0), 'pie': (0, 0, 0, 0)}


def _completa(pose):
    """Con todo lo que no dice puesto de pie, y «brazos», «codos»… repartidos a cada lado."""
    r = {}
    for k, v in _DE_PIE.items():
        for c in ([k] if k in ('cuerpo', 'cadera', 'pecho', 'cabeza') else [f'{k}.L', f'{k}.R']):
            x = pose.get(c, pose.get(k + 's', v) if '.' in c else v)
            if hasattr(v, '__len__'):
                x = tuple(x) + tuple(v)[len(x):]
            r[c] = x
    mal = [k for k in pose if k not in r and k not in ('brazos', 'codos', 'manos', 'pies')]
    if mal:
        raise ValueError(f'La pose no entiende «{mal[0]}». Se puede: {", ".join(r)}, brazos, codos, manos, pies')
    return r


def poner_pose(esq, pose, cuadro=None):
    """
    Pone el esqueleto en una pose. Lo que no se dice queda de pie y relajado. Con `cuadro`, la fija ahí.
      'cuerpo': (x, y, z)          cuánto se corre la cadera, en partes del alto (z -0.1: se agacha; y -0.1: adelante)
      'cadera', 'pecho', 'cabeza': (inclina, gira, ladea)   en grados, cada una sobre la anterior
      'brazo.L': (adelante, afuera)   grados desde colgando: (90, 0) al frente, (0, 90) en cruz, (170, 10) arriba
      'codo.L': doblado            0 estirado, 90 en ángulo
      'mano.L': (dobla, ladea)
      'pie.L': (x, y, z, talon)    cuánto se mueve el pie en partes del alto, y los grados que levanta el talón (negativo: la punta)
    Con .L y .R; 'brazos', 'codos', 'manos' o 'pies' ponen los dos a la vez.
    """
    pose = _completa(pose)
    B = esq.data.bones
    H = B['cabeza'].tail_local.z
    reposo = {b.name: b.matrix_local for b in B}
    hecho = {}

    def fijar(nombre, giro, origen=None):
        """`giro`: cuánto gira desde su reposo, en el espacio del personaje."""
        b = B[nombre]
        base = hecho[b.parent.name] @ reposo[b.parent.name].inverted() @ reposo[nombre] if b.parent else reposo[nombre]
        m = (giro @ reposo[nombre].to_3x3()).to_4x4()
        m.translation = origen if origen is not None else base.translation
        hecho[nombre] = m
        esq.pose.bones[nombre].matrix_basis = base.inverted() @ m

    fijar('raiz', Matrix.Identity(3))
    rc = _giro(*pose['cadera'])
    fijar('cadera', rc, B['cadera'].head_local + Vector(pose['cuerpo']) * H)
    rp = rc @ _giro(*pose['pecho'])
    fijar('columna', rc @ _giro(*[x * 0.5 for x in pose['pecho']]))
    fijar('pecho', rp)
    fijar('cuello', rp @ _giro(*[x * 0.35 for x in pose['cabeza']]))
    fijar('cabeza', rp @ _giro(*pose['cabeza']))
    for l, s in LADOS:
        f, a = [math.radians(x) for x in pose[f'brazo.{l}']]
        d = Vector((s * math.sin(a), -math.cos(a) * math.sin(f), -math.cos(a) * math.cos(f)))
        flex = math.cos(a) * Vector((0, -math.cos(f), math.sin(f))) + abs(math.sin(a)) * Vector((0, 0, 1))
        flex = (flex - d * flex.dot(d)).normalized()
        cod = math.radians(pose[f'codo.{l}'])
        d2 = d * math.cos(cod) + flex * math.sin(cod)
        rep = B[f'brazo.{l}'].tail_local - B[f'brazo.{l}'].head_local
        fijar(f'brazo.{l}', rp @ _apunta(rep, d))
        ra = rp @ _apunta(d, d2) @ _apunta(rep, d)
        fijar(f'antebrazo.{l}', ra)
        dob, lad = [math.radians(x) for x in pose[f'mano.{l}']]
        fijar(f'mano.{l}', Matrix.Rotation(dob, 3, rp @ d.cross(flex)) @ Matrix.Rotation(lad, 3, rp @ flex) @ ra)
        # la pierna: el pie manda y la rodilla se dobla sola
        x, y, z, talon = pose[f'pie.{l}']
        mueve, talon = Vector((x, y, z)) * H, math.radians(talon)
        tob, bola = B[f'pie.{l}'].head_local, B[f'pie.{l}'].tail_local
        apoyo = Vector((bola.x, bola.y, 0)) if talon >= 0 else Vector((tob.x, tob.y + abs(bola.y - tob.y) * 0.35, 0))
        rpie = Matrix.Rotation(talon, 3, 'X')
        meta = apoyo + rpie @ (tob - apoyo) + mueve
        ingle = (hecho['cadera'] @ reposo['cadera'].inverted() @ reposo[f'muslo.{l}']).translation
        l1, l2 = B[f'muslo.{l}'].length, B[f'pierna.{l}'].length
        v = meta - ingle
        dist = max(abs(l1 - l2) + 1e-4, min((l1 + l2) * 0.9995, v.length))
        v = v.normalized()
        polo = rc @ Vector((s * 0.08, -1, 0))
        polo = (polo - v * polo.dot(v)).normalized()
        cosr = max(-1, min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
        rod = ingle + v * l1 * cosr + polo * l1 * math.sqrt(max(0, 1 - cosr * cosr))
        abajo = Vector((0, 0, -1))
        fijar(f'muslo.{l}', _apunta(abajo, rod - ingle))
        fijar(f'pierna.{l}', _apunta(abajo, ingle + v * dist - rod))
        fijar(f'pie.{l}', rpie)
        fijar(f'punta.{l}', Matrix.Identity(3) if talon > 0 else rpie)
    if cuadro is not None:
        for b in esq.pose.bones:
            b.keyframe_insert('rotation_quaternion', frame=cuadro)
            if b.name == 'cadera':
                b.keyframe_insert('location', frame=cuadro)


def _curvas(a):
    if hasattr(a, 'fcurves'):
        return list(a.fcurves)
    return [f for capa in a.layers for tira in capa.strips for hueco in a.slots for bolsa in [tira.channelbag(hueco)] if bolsa for f in bolsa.fcurves]


def accion(esq, nombre, claves, dura=None, repite=True):
    """
    Una animación. `claves`: [(segundo, pose), …] (pasa suave de una a otra) o una función que da la pose para u de 0 a 1 (con
    `dura`). Con `repite`, termina como empieza. El nombre es el que se usa en la escena: «saludar», «volar», «teclear»…
    """
    if esq.animation_data is None:
        esq.animation_data_create()
    vieja = bpy.data.actions.get(nombre)
    if vieja:
        bpy.data.actions.remove(vieja)
    a = bpy.data.actions.new(nombre)
    a.use_fake_user = True
    esq.animation_data.action = a
    if callable(claves):
        n = max(2, round((dura or 1) * FPS))
        for i in range(n + 1):
            poner_pose(esq, claves((i % n if repite else i) / n), i)
    else:
        claves = sorted(claves, key=lambda c: c[0])
        if repite and claves[-1][1] != claves[0][1]:
            claves.append((claves[-1][0] + 0.5, claves[0][1]))
        for t, p in claves:
            poner_pose(esq, p, round(t * FPS))
    # un giro se puede escribir con dos signos: se deja el que va por el lado corto
    grupos = {}
    for f in _curvas(a):
        if f.data_path.endswith('rotation_quaternion'):
            grupos.setdefault(f.data_path, {})[f.array_index] = f
    for cs in grupos.values():
        cs = list(cs.values())
        for i in range(1, len(cs[0].keyframe_points)):
            if sum(f.keyframe_points[i - 1].co.y * f.keyframe_points[i].co.y for f in cs) < 0:
                for f in cs:
                    f.keyframe_points[i].co.y *= -1
        for f in cs:
            f.update()
    return a


def _paso(x):
    x = max(0, min(1, x))
    return x * x * (3 - 2 * x)


def _andar(zancada, apoyo, alza, agacha, salta, tronco, brazo, codo, talon):
    def pose(u):
        p = {}
        for l, s in LADOS:
            f = (u + (0 if s > 0 else 0.5)) % 1
            if f < apoyo:  # pisa: el pie va hacia atrás, parejo
                k = f / apoyo
                y, z = -zancada / 2 + zancada * k, 0
                t = -14 * (1 - _paso(k / 0.2)) + talon * _paso((k - 0.62) / 0.38)
            else:  # en el aire: vuelve adelante
                k = (f - apoyo) / (1 - apoyo)
                y, z = zancada / 2 - zancada * _paso(k), alza * math.sin(math.pi * k)
                t = talon * (1 - _paso(k / 0.55)) - 14 * _paso((k - 0.6) / 0.4)
            p[f'pie.{l}'] = (0, y, z, t)
            m = math.cos(math.tau * f)
            p[f'brazo.{l}'] = (-brazo * m + tronco * 0.6, 9)
            p[f'codo.{l}'] = codo - codo * 0.25 * m
        g = math.cos(math.tau * u)
        p['cuerpo'] = (0.008 * math.sin(math.tau * u), 0, -agacha - salta * math.cos(2 * math.tau * (u - 0.05)))
        p['cadera'] = (tronco * 0.4, -6 * g, 0)
        p['pecho'] = (tronco * 0.6, 13 * g, 0)
        p['cabeza'] = (-tronco * 0.8, -7 * g, 0)
        return p
    return pose


def _por_claves(*claves):
    """Claves [(u, pose)]: una función que da la pose de cada u."""
    claves = [(u, _completa(p)) for u, p in claves]

    def pose(u):
        for (a, pa), (b, pb) in zip(claves, claves[1:]):
            if u <= b:
                k = _paso((u - a) / max(1e-6, b - a))
                return {c: tuple(i + (j - i) * k for i, j in zip(pa[c], pb[c])) if isinstance(pa[c], tuple) else pa[c] + (pb[c] - pa[c]) * k for c in pa}
        return claves[-1][1]
    return pose


ANIMACIONES = ['quieto', 'caminar', 'correr', 'saludar', 'celebrar', 'hablar', 'saltar', 'pensar', 'asustarse', 'llorar', 'bailar', 'sentarse', 'senalar']


def animaciones(esq, cuales=None):
    """Las animaciones de siempre, ya hechas para el esqueleto de `esqueleto()`. Todas si no dices cuáles (están en ANIMACIONES)."""
    largo = esq.data.bones['muslo.L'].head_local.z / esq.data.bones['cabeza'].tail_local.z
    paso = largo * 0.62

    def S(u, n=1, d=0):
        return math.sin(math.tau * (u * n + d))

    def quieto(u):
        return {'cuerpo': (0.004 * S(u), 0, -0.004 + 0.003 * S(u, 2)), 'pecho': (1.5 * S(u, 2), 1.5 * S(u), 0), 'cabeza': (-1 * S(u, 2, -0.1), 4 * S(u, 1, 0.1), 1.5 * S(u)),
                'brazo.L': (3 + 2 * S(u, 2), 9 + 1.5 * S(u, 2)), 'brazo.R': (3 + 2 * S(u, 2, 0.1), 9 + 1.5 * S(u, 2)), 'codos': 14 + 2 * S(u, 2)}

    def saludar(u):
        k = _paso(u / 0.16) * (1 - _paso((u - 0.84) / 0.16))
        return {'brazo.R': (3, 9 + 91 * k), 'codo.R': 12 + (76 + 24 * S(u, 4)) * k, 'cabeza': (0, 0, -7 * k), 'pecho': (0, 0, 3 * k), 'cuerpo': (0.01 * k, 0, 0)}

    def celebrar(u):
        v = (u * 2) % 1
        aire = math.sin(math.pi * (v - 0.3) / 0.5) if 0.3 < v < 0.8 else 0
        baja = _paso(v / 0.15) * (1 - _paso((v - 0.2) / 0.1)) + _paso((v - 0.8) / 0.08) * (1 - _paso((v - 0.9) / 0.1))
        return {'cuerpo': (0, 0, 0.16 * aire - 0.06 * baja), 'pies': (0, 0.02 * aire, 0.15 * aire, 22 * aire), 'brazos': (150 - 60 * baja, 25 + 12 * aire), 'codos': 35 - 25 * aire + 40 * baja, 'cabeza': (-12 * aire + 6 * baja, 0, 0)}

    def hablar(u):
        return {'brazo.L': (28 + 14 * S(u, 2), 16 + 6 * S(u)), 'brazo.R': (30 + 14 * S(u, 2, 0.4), 16 + 6 * S(u, 1, 0.3)), 'codo.L': 62 + 20 * S(u, 2, 0.1), 'codo.R': 66 + 20 * S(u, 3, 0.5),
                'cabeza': (4 * S(u, 3), 8 * S(u), 4 * S(u, 2)), 'pecho': (2 * S(u, 2), 5 * S(u), 0)}

    saltar = _por_claves(
        (0, {}), (0.28, {'cuerpo': (0, 0, -0.1), 'cadera': (14, 0, 0), 'brazos': (-35, 14), 'codos': 20}), (0.42, {'cuerpo': (0, 0, 0.1), 'pies': (0, 0, 0.07, 40), 'brazos': (150, 14)}),
        (0.55, {'cuerpo': (0, 0, 0.26), 'pies': (0, 0, 0.27, 25), 'brazos': (165, 18)}), (0.7, {'cuerpo': (0, 0, 0.02), 'pies': (0, 0, 0.02, 5), 'brazos': (70, 20)}),
        (0.8, {'cuerpo': (0, 0, -0.09), 'cadera': (12, 0, 0), 'brazos': (20, 14), 'codos': 30}), (1, {}))

    def pensar(u):
        return {'brazo.R': (38, 6), 'codo.R': 128, 'brazo.L': (22, 2), 'codo.L': 88, 'cabeza': (-7 + 2 * S(u), 10 + 4 * S(u), 9), 'pecho': (0, 4, 3), 'cuerpo': (0.012, 0, -0.004)}

    def asustarse(u):
        k = _paso(u / 0.07) * (1 - _paso((u - 0.85) / 0.15))
        t = k * S(u, 14)
        return {'cuerpo': (0.003 * t, 0.05 * k, -0.035 * k), 'cadera': (-6 * k, 0, 0), 'pecho': (-8 * k, 0, 0), 'cabeza': (-6 * k, 2 * t, 0), 'brazos': (3 + 62 * k, 9 + 24 * k), 'codos': 12 + 98 * k}

    def llorar(u):
        t = S(u, 8)
        return {'cuerpo': (0, 0, -0.012 + 0.004 * t), 'pecho': (16 + 2 * t, 0, 0), 'cabeza': (17 + 2 * t, 3 * S(u), 0), 'brazos': (68, 6), 'codos': 122 + 4 * t}

    def bailar(u):
        v = S(u, 2)
        return {'cuerpo': (0.035 * v, 0, -0.03 - 0.018 * S(u, 4, 0.25)), 'cadera': (0, 12 * v, 5 * v), 'pecho': (0, -20 * v, -7 * v), 'cabeza': (3 * S(u, 4), 10 * v, 7 * v), 'brazo.L': (55 + 45 * v, 28), 'brazo.R': (55 - 45 * v, 28), 'codos': 78,
                'pie.L': (0, 0, 0, max(0, -20 * v)), 'pie.R': (0, 0, 0, max(0, 20 * v))}

    def senalar(u):
        k = _paso(u / 0.2) * (1 - _paso((u - 0.82) / 0.18))
        return {'brazo.L': (3 + 12 * k, 9 + 76 * k), 'codo.L': 12 - 8 * k, 'cabeza': (0, 34 * k, 0), 'pecho': (0, 12 * k, 0)}

    sentado = {'cuerpo': (0, largo * 0.42, -largo * 0.48), 'cadera': (-4, 0, 0), 'pies': (0, -0.02, 0, 0), 'brazos': (42, 5), 'codos': 48}
    sentarse = _por_claves((0, {}), (0.35, {'cuerpo': (0, largo * 0.2, -largo * 0.2), 'cadera': (26, 0, 0), 'cabeza': (-12, 0, 0), 'brazos': (38, 10)}), (0.8, sentado), (1, sentado))
    lista = {
        'quieto': (quieto, 4, True), 'caminar': (_andar(paso, 0.6, 0.035, 0.028, 0.01, 4, 27, 22, 34), 1, True), 'correr': (_andar(paso * 1.15, 0.36, 0.13, 0.035, 0.022, 14, 48, 82, 45), 0.62, True),
        'saludar': (saludar, 2.4, True), 'celebrar': (celebrar, 1.8, True), 'hablar': (hablar, 3, True), 'saltar': (saltar, 1.3, True), 'pensar': (pensar, 3, True), 'asustarse': (asustarse, 2, True),
        'llorar': (llorar, 3, True), 'bailar': (bailar, 1.8, True), 'sentarse': (sentarse, 1.2, False), 'senalar': (senalar, 2.4, True)
    }
    for n in cuales or ANIMACIONES:
        if n not in lista:
            raise ValueError(f'No hay animación «{n}». Están: {", ".join(ANIMACIONES)}. Las demás, con accion()')
        f, t, r = lista[n]
        accion(esq, n, f, t, r)
    return esq


# ------------------------------------------------------------------------------------------------ animar un personaje que ya existe
def esqueleto_de(nombre=None):
    """El esqueleto de la escena (el del personaje que importaste, con `importa`)."""
    es = [o for o in bpy.data.objects if o.type == 'ARMATURE' and (nombre is None or o.name == nombre)]
    if not es:
        raise ValueError('No hay ningún esqueleto en la escena: importa el personaje primero (importa: "<id>").')
    return max(es, key=lambda o: len(o.data.bones))


def huesos(esq=None):
    """Los huesos del personaje: nombre, su padre y hacia dónde apunta en reposo (para saber qué gira cada eje)."""
    esq = esq or esqueleto_de()
    filas = []
    for b in esq.data.bones:
        d = (b.tail_local - b.head_local).normalized()
        eje = max(range(3), key=lambda i: abs(d[i]))
        filas.append(f"{b.name} <- {b.parent.name if b.parent else '-'}; apunta a {'-+'[d[eje] > 0]}{'XYZ'[eje]}")
    print('\n'.join(filas))
    return [b.name for b in esq.data.bones]


def _pose_de(esq, accion, t):
    """La pose de cada hueso de `accion` en el segundo t (en bucle si la acción repite)."""
    esq.animation_data.action = accion
    if hasattr(esq.animation_data, 'action_slot') and accion.slots and not esq.animation_data.action_slot:
        esq.animation_data.action_slot = accion.slots[0]
    ini, fin = accion.frame_range
    f = ini + (t * FPS) % max(1, fin - ini)
    bpy.context.scene.frame_set(int(f), subframe=f - int(f))
    return {pb.name: (pb.rotation_quaternion.copy(), pb.location.copy(), pb.scale.copy()) for pb in esq.pose.bones}


def _suave(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def animar(nombre, claves, dura=None, repite=True, desde=None, esq=None):
    """
    Una animación nueva para el personaje que importaste, con sus propios huesos (míralos con `huesos()`).
    `claves`: [(segundo, pose), …]; una pose es {'hueso': (x, y, z)} en grados, cuánto gira cada hueso sobre su reposo en sus
    propios ejes, y 'mueve': {'hueso': (x, y, z)} para correrlo (en sus unidades). Entre claves pasa suave.
    `desde`: el nombre de una animación que ya tiene (p. ej. 'caminar'): la nueva se hace ENCIMA de ella (camina y además
    voltea la cabeza). Sin `desde`, parte de su pose de reposo. Con `repite`, termina como empieza.
    """
    esq = esq or esqueleto_de()
    if esq.animation_data is None:
        esq.animation_data_create()
    import unicodedata
    llano = lambda x: unicodedata.normalize('NFD', x).encode('ascii', 'ignore').decode().lower().replace(' ', '_')
    base = (bpy.data.actions.get(desde) or next((x for x in bpy.data.actions if llano(x.name) == llano(desde)), None)) if desde else None
    if desde and not base:
        raise ValueError(f'No tiene la animación «{desde}». Tiene: {", ".join(a.name for a in bpy.data.actions)}')
    claves = sorted(claves, key=lambda c: c[0])
    if not claves:
        raise ValueError('Dale al menos una clave: [(0, {...})]')
    for _, pose in claves:
        mal = [h for h in list(pose) + list(pose.get('mueve', {})) if h != 'mueve' and h not in esq.pose.bones]
        if mal:
            raise ValueError(f'No tiene el hueso «{mal[0]}». Míralos con huesos().')
    if repite and claves[-1][1] != claves[0][1]:
        claves.append((claves[-1][0] + 0.5, claves[0][1]))
    total = dura or max(claves[-1][0], 1 / FPS)

    def en(t):
        """Giro y corrimiento de cada hueso en t, pasando suave entre claves."""
        ant = claves[0]
        sig = claves[-1]
        for c in claves:
            if c[0] <= t:
                ant = c
            if c[0] >= t:
                sig = c
                break
        k = 0 if sig[0] == ant[0] else _suave((t - ant[0]) / (sig[0] - ant[0]))
        giro, mov = {}, {}
        for h in set(ant[1]) | set(sig[1]):
            if h == 'mueve':
                continue
            a = Euler([math.radians(v) for v in ant[1].get(h, (0, 0, 0))]).to_quaternion()
            b = Euler([math.radians(v) for v in sig[1].get(h, (0, 0, 0))]).to_quaternion()
            giro[h] = a.slerp(b, k)
        ma, mb = ant[1].get('mueve', {}), sig[1].get('mueve', {})
        for h in set(ma) | set(mb):
            mov[h] = Vector(ma.get(h, (0, 0, 0))).lerp(Vector(mb.get(h, (0, 0, 0))), k)
        return giro, mov

    vieja = bpy.data.actions.get(nombre)
    if vieja and vieja is not base:
        bpy.data.actions.remove(vieja)
    a = bpy.data.actions.new(nombre)
    a.use_fake_user = True
    n = max(1, round(total * FPS))
    # sin `desde`, parte del reposo; pero lo que en sus animaciones está escondido (lágrimas, vapor, zetas…) sigue escondido
    escondidos = {}
    if not base:
        otra = next((x for x in bpy.data.actions if x is not a and x.name.lower() in ('quieto', 'idle', 'caminar', 'walk')), None) or next((x for x in bpy.data.actions if x is not a), None)
        if otra:
            ref = _pose_de(esq, otra, 0)
            escondidos = {h: v for h, v in ref.items() if max(abs(c) for c in v[2]) < 0.05}
    cuadros = []
    for i in range(n + 1):
        t = i / FPS
        b = _pose_de(esq, base, t) if base else None
        cuadros.append((i, b, *en(t)))
    esq.animation_data.action = a
    for pb in esq.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    for i, b, giro, mov in cuadros:
        for pb in esq.pose.bones:
            q, l, s = b[pb.name] if b else escondidos.get(pb.name, (Quaternion(), Vector(), Vector((1, 1, 1))))
            pb.rotation_quaternion = q @ giro.get(pb.name, Quaternion())
            pb.location = l + mov.get(pb.name, Vector())
            pb.scale = s
            pb.keyframe_insert('rotation_quaternion', frame=i, group=pb.name)
            pb.keyframe_insert('location', frame=i, group=pb.name)
            pb.keyframe_insert('scale', frame=i, group=pb.name)
    a['repite'] = bool(repite)
    return a


def cara(accion, claves):
    """Qué cara pone en una animación: [(segundo, 'Sorprendido'), …] con los nombres de sus caras (los dice la respuesta)."""
    import json
    escena = bpy.context.scene
    g = json.loads(escena.get('obsicut_gestos', '{}'))
    g[accion] = [[round(float(t), 3), str(n)] for t, n in sorted(claves, key=lambda c: c[0])]
    escena['obsicut_gestos'] = json.dumps(g, ensure_ascii=False)


# ------------------------------------------------------------------------------------------------ un personaje completo
def muneco(piel='#f2b48c', ropa='#3d7fd9', pantalon='#2e3a59', zapatos='#f4f1ea', pelo='#3a2418', ojos='#17171c', peinado='corto', cabeza=0.28, piernas=0.36,
           grosor=1.0, linea=0, boca='feliz', mangas='cortas', animar=None):
    """
    Un personaje completo, con esqueleto y animaciones, para empezar de algo que ya funciona: cámbiale medidas y colores y
    agrégale lo suyo (gorra, cola, mochila…) con `vestir(pieza, esq, 'cabeza')`. `peinado`: corto, largo, rulos, punk o None.
    `boca`: feliz, seria, sorpresa o None. `grosor`: 0.7 flaco, 1.3 gordito. `linea`: contorno de dibujo (0.004).
    Devuelve (esqueleto, partes por nombre).
    """
    ancho = 0.1 * grosor
    e = esqueleto(cabeza=cabeza, piernas=piernas, hombros=0.055 + ancho * 0.62, caderas=0.02 + ancho * 0.38, brazos=0.34, pie=0.115)
    P = {}
    zc, zh = punto(e, 'cadera').z, punto(e, 'cabeza').z
    T = zh - zc
    P['torso'] = vestir(tubo('torso', [(0, 0, zc + T * k) for k in (0, 0.3, 0.62, 0.86, 0.96)], [ancho * r for r in (0.8, 0.86, 0.86, 0.7, 0.36)], ropa, 32, ancho=1.18), e, ['cadera', 'columna', 'pecho'])
    P['cintura'] = vestir(tubo('cintura', [(0, 0, zc - 0.02), (0, 0, zc + T * 0.08)], [ancho * 0.8, ancho * 0.87], pantalon, 32, ancho=1.2), e, 'cadera')
    P['cuello'] = vestir(tubo('cuello', [(0, 0, zh - T * 0.14), (0, 0, zh + cabeza * 0.14)], ancho * 0.36, piel), e, ['pecho', 'cuello', 'cabeza'])
    c = Vector((0, 0, zh + cabeza * 0.5))
    rx, ry, rz = cabeza * 0.5, cabeza * 0.46, cabeza * 0.52

    def cara(x, z, fuera=0.0):
        """Un punto de la cara: x y z de -1 a 1."""
        y = math.sqrt(max(0.02, 1 - x * x - z * z))
        return c + Vector((x * rx, -y * ry, z * rz)) * (1 + fuera)

    P['cabeza'] = vestir(esfera('cabeza', c, 1, piel, (rx, ry, rz), detalle=40), e, 'cabeza')
    for l, s in LADOS:
        P[f'oreja.{l}'] = vestir(esfera(f'oreja.{l}', c + Vector((s * rx * 0.98, 0, -0.08 * rz)), cabeza * 0.085, piel, (0.6, 0.9, 1.1)), e, 'cabeza')
        P[f'ojo.{l}'] = vestir(esfera(f'ojo.{l}', cara(s * 0.36, 0.02, -0.02), cabeza * 0.075, ojos, (0.85, 0.5, 1.25)), e, 'cabeza')
        P[f'brillo.{l}'] = vestir(esfera(f'brillo.{l}', cara(s * 0.36 + 0.035, 0.1, 0.055), cabeza * 0.02, '#ffffff', detalle=12), e, 'cabeza')
        P[f'ceja.{l}'] = vestir(tubo(f'ceja.{l}', [cara(s * 0.22, 0.3, 0.015), cara(s * 0.37, 0.36, 0.015), cara(s * 0.5, 0.3, 0.015)], [cabeza * 0.012, cabeza * 0.02, cabeza * 0.01], pelo, 10), e, 'cabeza')
        b = [punto(e, f'brazo.{l}'), punto(e, f'antebrazo.{l}'), punto(e, f'mano.{l}')]
        r = ancho * 0.36
        P[f'brazo.{l}'] = vestir(tubo(f'brazo.{l}', [b[0], b[0].lerp(b[1], 0.5), b[1], b[1].lerp(b[2], 0.5), b[2]], [r * 1.08, r, r * 0.92, r * 0.85, r * 0.74], piel if mangas == 'cortas' else ropa), e, [f'brazo.{l}', f'antebrazo.{l}'])
        if mangas == 'cortas':
            P[f'manga.{l}'] = vestir(tubo(f'manga.{l}', [b[0], b[0].lerp(b[1], 0.35), b[0].lerp(b[1], 0.72)], [r * 1.25, r * 1.28, r * 1.36], ropa), e, [f'brazo.{l}', f'antebrazo.{l}'])
        m = b[2]
        d = (punto(e, f'mano.{l}', 1) - m).normalized()
        P[f'mano.{l}'] = vestir(unir(
            f'mano.{l}', esfera('palma', m + d * 0.02, r * 1.05, piel, (0.9, 1, 1.05)), tubo('dedos', [m + d * 0.02, m + d * 0.052], [r * 0.95, r * 0.7], piel),
            tubo('pulgar', [m + d * 0.012, m + d * 0.034 + Vector((0, -r * 1.15, 0))], [r * 0.42, r * 0.34], piel)), e, f'mano.{l}')
        j = [punto(e, f'muslo.{l}'), punto(e, f'pierna.{l}'), punto(e, f'pie.{l}')]
        g = ancho * 0.46
        P[f'pierna.{l}'] = vestir(tubo(f'pierna.{l}', [j[0], j[0].lerp(j[1], 0.5), j[1], j[1].lerp(j[2], 0.5), j[2]], [g * 1.06, g, g * 0.9, g * 0.84, g * 0.84], pantalon), e, [f'muslo.{l}', f'pierna.{l}'])
        t, bola, fin = punto(e, f'pie.{l}'), punto(e, f'punta.{l}'), punto(e, f'punta.{l}', 1)
        z = masa(f'zapato.{l}', [(t.x, t.y + 0.008, 0.035, 0.036), (t.x, t.y - 0.03, 0.032, 0.036), (bola.x, bola.y, 0.028, 0.036), (fin.x, fin.y + 0.02, 0.026, 0.032)], zapatos, 0.011)
        for v in z.data.vertices:
            v.co.z = max(0.0, v.co.z)
        P[f'zapato.{l}'] = vestir(z, e, [f'pie.{l}', f'punta.{l}'])
    P['nariz'] = vestir(esfera('nariz', cara(0, -0.12), cabeza * 0.045, piel, (1, 1, 0.9)), e, 'cabeza')
    if boca == 'sorpresa':
        P['boca'] = vestir(esfera('boca', cara(0, -0.42, -0.02), cabeza * 0.06, '#6b1f24', (0.9, 0.4, 1.2)), e, 'cabeza')
    elif boca:
        baja = 0.1 if boca == 'feliz' else 0
        P['boca'] = vestir(tubo('boca', [cara(x, -0.36 - baja * (1 - (x / 0.26) ** 2), 0.004) for x in (-0.26, -0.13, 0, 0.13, 0.26)], [cabeza * 0.008] + [cabeza * 0.016] * 3 + [cabeza * 0.008], '#6b1f24', 10), e, 'cabeza')
    if peinado:
        azar = random.Random(4)
        # el casco de pelo: la cabeza un poco más grande, sin la cara
        V, C, n, f = [], [], 36, 16
        for i in range(f + 1):
            for k in range(n):
                a = k / n * math.tau
                frente = max(0, -math.sin(a))
                tope = math.radians(70 - 25 * frente if peinado == 'punk' else 112 - 62 * frente ** 0.7)
                th = tope * i / f
                V.append(c + Vector((math.cos(a) * math.sin(th) * rx, math.sin(a) * math.sin(th) * ry, math.cos(th) * rz)) * (1.075 if i < f else 1.0))
        for i in range(f):
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                C.append((a, a + n, b + n, b))
        partes = [malla('casco', V, C, pelo)]
        if peinado == 'largo':
            for x in (-0.8, -0.45, 0, 0.45, 0.8):
                partes.append(tubo('mechon', [c + Vector((x * rx, ry * (0.75 if abs(x) < 0.6 else 0.35), rz * 0.2)), c + Vector((x * rx * 1.15, ry * 0.85, -rz * 0.6)), c + Vector((x * rx * 1.1, ry * 0.75, -rz * 1.35))], [cabeza * 0.16, cabeza * 0.17, cabeza * 0.05], pelo, 14))
        elif peinado == 'rulos':
            for _ in range(46):
                a, th = azar.uniform(0, math.tau), math.radians(azar.uniform(0, 88))
                if math.sin(a) < -0.35 and th > math.radians(52):
                    continue
                partes.append(esfera('rulo', c + Vector((math.cos(a) * math.sin(th) * rx, math.sin(a) * math.sin(th) * ry, math.cos(th) * rz)) * 1.1, cabeza * azar.uniform(0.1, 0.14), pelo, detalle=14))
        elif peinado == 'punk':
            for k in range(7):
                th = math.radians(-58 + k * 24)
                p0 = c + Vector((0, math.sin(th) * ry, math.cos(th) * rz))
                partes.append(tubo('pua', [p0, p0 + (p0 - c) * 0.65], [cabeza * 0.11, cabeza * 0.012], pelo, 12))
        else:
            for x, z, g in ((-0.5, 0.62, 0.11), (-0.18, 0.7, 0.13), (0.2, 0.68, 0.13), (0.52, 0.58, 0.1)):
                partes.append(tubo('flequillo', [cara(x * 0.8, min(0.93, z + 0.2), 0.04), cara(x + 0.08, z, 0.06), cara(x + 0.2, z - 0.2, 0.03)], [cabeza * g, cabeza * g * 0.85, cabeza * 0.02], pelo, 12))
        P['pelo'] = vestir(unir('pelo', partes), e, 'cabeza')
    if linea:
        for k in [k for k in P if not k.startswith(('brillo', 'boca', 'ceja', 'nariz'))]:
            P[k + ' contorno'] = contorno(P[k], linea)
    animaciones(e, animar)
    return e, P


# ------------------------------------------------------------------------------------------------ escenarios
def terreno(ancho=26, fondo=18, color='#79b85a', relieve=1.2, claro=3.2, semilla=1, detalle=70, nombre='terreno'):
    """El suelo, plano en el centro (donde pasa la acción) y con lomas alrededor. `claro`: el radio plano."""
    V, C = [], []
    for j in range(detalle + 1):
        for i in range(detalle + 1):
            x, y = (i / detalle - 0.5) * ancho, (j / detalle) * fondo - fondo * 0.3
            lejos = _paso((math.hypot(x * 0.8, max(0, y)) - claro) / 5)
            V.append((x, y, max(0, noise.noise(Vector((x * 0.16 + semilla * 5, y * 0.16, 0))) + 0.35) * relieve * lejos))
    for j in range(detalle):
        for i in range(detalle):
            a = j * (detalle + 1) + i
            C.append((a, a + 1, a + detalle + 2, a + detalle + 1))
    return malla(nombre, V, C, color)


def altura(suelo, x, y):
    """A qué alto está el terreno en (x, y)."""
    ok, p, _, _ = suelo.ray_cast(Vector((x, y, 100)), Vector((0, 0, -1)))
    return p.z if ok else 0


def dispersar(hechos, cuantos=20, ancho=20, desde=2.6, hasta=11, claro=2.4, tam=(0.8, 1.3), suelo=None, semilla=3):
    """Reparte copias de uno o varios objetos detrás y a los lados, sin pisar el centro. `desde`/`hasta`: qué tan atrás (en Y)."""
    hechos = hechos if isinstance(hechos, (list, tuple)) else [hechos]
    azar, puestos, r = random.Random(semilla), [], []
    for _ in range(cuantos * 30):
        if len(puestos) >= cuantos:
            break
        x, y = azar.uniform(-ancho / 2, ancho / 2), azar.uniform(desde, hasta)
        if math.hypot(x, y) < claro or any(math.hypot(x - a, y - b) < 0.75 for a, b in puestos):
            continue
        puestos.append((x, y))
        r.append(copiar(azar.choice(hechos), (x, y, altura(suelo, x, y) - 0.02 if suelo else 0), azar.uniform(0, 360), azar.uniform(*tam)))
    for h in hechos:
        bpy.data.objects.remove(h)
    return r


def arbol(hojas='#4f9a45', tronco='#7a5236', alto=2.6, semilla=1):
    azar = random.Random(semilla)
    t = tubo('tronco', [(0, 0, -0.05), (0.04, 0, alto * 0.3), (0, 0, alto * 0.62)], [alto * 0.07, alto * 0.045, alto * 0.03], tronco, 12)
    b = [(azar.uniform(-0.24, 0.24) * alto, azar.uniform(-0.2, 0.2) * alto, alto * azar.uniform(0.56, 0.86), alto * azar.uniform(0.17, 0.24)) for _ in range(7)]
    copa = deformar(masa('copa', b + [(0, 0, alto * 0.7, alto * 0.26)], hojas, alto * 0.05), alto * 0.03, alto * 0.13, semilla)
    return unir('arbol', t, copa)


def pino(hojas='#2f7d52', tronco='#6b4a32', alto=3.0, pisos=4, nieve=None):
    """`nieve`: un color para las puntas de las ramas."""
    partes = [cilindro('tronco', (0, 0, alto * 0.1), alto * 0.045, alto * 0.22, tronco, detalle=10)]
    for i in range(pisos):
        k = i / pisos
        z, r, h = alto * (0.32 + k * 0.6), alto * 0.24 * (1 - k * 0.72), alto * 0.36 * (1 - k * 0.35)
        partes.append(cilindro('piso', (0, 0, z), r, h, hojas, punta=alto * 0.01, detalle=14))
        if nieve:
            partes.append(cilindro('nieve', (0, 0, z + h * 0.21), r * 0.64, h * 0.62, nieve, punta=alto * 0.012, detalle=14))
    return unir('pino', partes)


def roca(color='#8d8f98', tam=0.6, semilla=1):
    o = deformar(esfera('roca', (0, 0, tam * 0.25), tam, color, (1, 0.8, 0.62), detalle=24), tam * 0.5, tam * 0.7, semilla)
    o.data.set_sharp_from_angle(angle=math.radians(28))
    return o


def nube(color='#ffffff', tam=1.4, semilla=1):
    azar = random.Random(semilla)
    return masa('nube', [(azar.uniform(-1, 1) * tam * 0.75, azar.uniform(-0.2, 0.2) * tam, azar.uniform(0, 0.3) * tam, tam * azar.uniform(0.26, 0.42)) for _ in range(7)] + [(0, 0, 0, tam * 0.4)], color, tam * 0.07)


def casa(pared='#f3dcb4', techo='#c8553d', puerta='#7a4a2e', ancho=2.2, fondo=1.8, alto=1.9):
    h = alto * 0.6
    p = [caja('paredes', (0, 0, h), (ancho, fondo, h * 2), pared), caja('puerta', (0, -fondo / 2, h * 0.62), (ancho * 0.22, 0.08, h * 1.24), puerta), esfera('pomo', (ancho * 0.07, -fondo / 2 - 0.06, h * 0.6), 0.03, '#e8c24a', detalle=12)]
    a, f, z = ancho / 2 + 0.2, fondo / 2 + 0.2, h * 2 - 0.02
    p.append(malla('techo', [(-a, -f, z), (a, -f, z), (a, f, z), (-a, f, z), (-a, 0, z + alto * 0.5), (a, 0, z + alto * 0.5)], [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)], techo, False))
    for s in (-1, 1):
        p.append(caja('marco', (s * ancho * 0.31, -fondo / 2, h * 1.12), (ancho * 0.22, 0.07, h * 0.55), '#ffffff'))
        p.append(caja('vidrio', (s * ancho * 0.31, -fondo / 2 - 0.02, h * 1.12), (ancho * 0.18, 0.06, h * 0.45), material('#8fd0ea', 0.2)))
    return unir('casa', p)


# ------------------------------------------------------------------------------------------------ cámara, luces y video
def camara(desde=(0, -6, 1.6), hacia=(0, 0, 0.9), lente=50):
    s = bpy.context.scene
    if not s.camera:
        s.camera = bpy.data.objects.new('camara', bpy.data.cameras.new('camara'))
        s.collection.objects.link(s.camera)
    c = s.camera
    c.data.lens = lente
    c.location = desde
    c.rotation_euler = (Vector(hacia) - Vector(desde)).to_track_quat('-Z', 'Y').to_euler()
    return c


def mover_camara(claves, lente=50):
    """Para un video: [(segundo, desde, hacia), …]."""
    fps = bpy.context.scene.render.fps
    for t, a, b in claves:
        c = camara(a, b, lente)
        c.keyframe_insert('location', frame=round(t * fps))
        c.keyframe_insert('rotation_euler', frame=round(t * fps))


def luces(sol=3.0, cielo='#cfe4f5', fuerza=0.9, desde=(-4, -6, 7), color='#fff3e0'):
    """Un sol y el color del cielo (que también es el fondo)."""
    s = bpy.context.scene
    for o in [o for o in s.objects if o.type == 'LIGHT']:
        bpy.data.objects.remove(o)
    d = bpy.data.lights.new('sol', 'SUN')
    d.energy, d.angle, d.color = sol, math.radians(6), rgb(color)[:3]
    o = bpy.data.objects.new('sol', d)
    s.collection.objects.link(o)
    o.rotation_euler = Vector(desde).to_track_quat('Z', 'Y').to_euler()
    if not s.world:
        s.world = bpy.data.worlds.new('mundo')
    s.world.use_nodes = True
    nt = s.world.node_tree
    f = next((n for n in nt.nodes if n.type == 'BACKGROUND'), None)
    if not f:
        f = nt.nodes.new('ShaderNodeBackground')
        nt.links.new(f.outputs[0], nt.nodes.new('ShaderNodeOutputWorld').inputs[0])
    f.inputs[0].default_value, f.inputs[1].default_value = rgb(cielo), fuerza


def duracion(segundos, fps=30):
    """Lo que dura el video. Llámalo antes de animar."""
    s = bpy.context.scene
    s.render.fps, s.frame_start, s.frame_end = fps, 0, round(segundos * fps) - 1


def actuar(esq, pasos):
    """Para un video: encadena animaciones de un personaje. [(segundo, 'saludar'), …]; cada una se repite hasta la siguiente."""
    s = bpy.context.scene
    ad = esq.animation_data
    ad.action = None
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)
    for i, (t, n) in enumerate(pasos):
        if n not in bpy.data.actions:
            raise ValueError(f'No hay animación «{n}». Están: {", ".join(a.name for a in bpy.data.actions)}')
        a = bpy.data.actions[n]
        tira = ad.nla_tracks.new().strips.new(n, round(t * s.render.fps), a)
        tira.scale = s.render.fps / FPS
        hasta = (round(pasos[i + 1][0] * s.render.fps) if i + 1 < len(pasos) else s.frame_end) + 6
        tira.repeat = max(0.1, (hasta - tira.frame_start) / ((a.frame_range[1] - a.frame_range[0]) * tira.scale))
        tira.blend_in = 6 if i else 0
        tira.extrapolation = 'HOLD_FORWARD'
