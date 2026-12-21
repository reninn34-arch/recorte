"""Lo corre Obsicut dentro de Blender (sin ventana): ejecuta lo que escribió el agente y deja lo que pidió. Uso: … -- pedido.json"""
import inspect
import re
import json
import math
import os
import sys
import traceback

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import obsicut as O  # noqa: E402

with open(sys.argv[sys.argv.index('--') + 1], encoding='utf8') as f:
    P = json.load(f)
R = {'ok': False, 'vistas': [], 'avisos': []}


def mallas():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render]


def esqueletos():
    return [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']


def motor(video=False):
    s = bpy.context.scene
    motores = [e.identifier for e in s.render.bl_rna.properties['engine'].enum_items]
    if not (video and s.render.engine == 'CYCLES'):
        s.render.engine = next((m for m in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT') if m in motores), s.render.engine)
        s.eevee.taa_render_samples = 32 if video else 8
    # sin el tono de cine de Blender: los colores salen como se pidieron
    if s.view_settings.view_transform in ('AgX', 'Filmic'):
        s.view_settings.view_transform = 'Standard'
    if not any(o.type == 'LIGHT' for o in s.objects):
        O.luces()


def foto(nombre, medidas=(480, 480)):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = *medidas, 100
    s.render.image_settings.file_format = 'JPEG'
    s.render.image_settings.quality = 88
    s.render.filepath = os.path.join(P['carpeta'], nombre)
    bpy.ops.render.render(write_still=True)
    R['vistas'].append(s.render.filepath)


def medida():
    """La caja de lo que se ve, ya con su pose."""
    d = bpy.context.evaluated_depsgraph_get()
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in mallas():
        e = o.evaluated_get(d)
        m = e.to_mesh()
        for v in list(m.vertices)[::max(1, len(m.vertices) // 2000)]:
            p = e.matrix_world @ v.co
            for i in range(3):
                lo[i], hi[i] = min(lo[i], p[i]), max(hi[i], p[i])
        e.to_mesh_clear()
    return lo, hi


def usar_accion(esq, a, k):
    ad = esq.animation_data or esq.animation_data_create()
    ad.action = a
    if hasattr(ad, 'action_slot') and not ad.action_slot and a.slots:
        ad.action_slot = a.slots[0]
    f0, f1 = a.frame_range
    bpy.context.scene.frame_set(round(f0 + (f1 - f0) * k))


def ver():
    motor()
    s = bpy.context.scene
    # el agente pudo dejar su cámara puesta: para mirar se usa una aparte
    suya, s.camera = s.camera, None
    if P.get('tipo') == 'escenario':
        O.camara((0, -5.2, 1.35), (0, 0, 1.0), 40)
        foto('vista-1.jpg')
        O.camara((-4.5, -8, 5), (0, 2, 0.6), 40)
        foto('vista-2.jpg')
        R['en_vistas'] = ['como la ve la cámara', 'desde arriba']
    else:
        e = next(iter(esqueletos()), None)
        acciones = list(bpy.data.actions) if e else []
        if acciones:
            usar_accion(e, next((a for a in acciones if a.name in ('quieto', 'idle')), acciones[0]), 0)
        lo, hi = medida()
        c, r = (lo + hi) / 2, max(0.05, (hi - lo).length / 2)

        def desde(g, lejos=1.0):
            d = r * 4.1 * lejos
            O.camara(c + Vector((math.sin(math.radians(g)) * d, -math.cos(math.radians(g)) * d, r * 0.35)), c, 75)

        for i, g in enumerate((0, 35, 90, 180)):
            desde(g)
            foto(f'vista-{i + 1}.jpg')
        desde(28, 1.25)
        for i, a in enumerate(acciones[:12]):
            usar_accion(e, a, 0.42)
            foto(f'accion-{i + 1:02d}.jpg')
        R['en_vistas'] = ['frente', 'tres cuartos', 'de lado', 'atrás'] + [a.name for a in acciones[:12]]
    if s.camera:
        bpy.data.objects.remove(s.camera)
    s.camera = suya


def exportar():
    e = esqueletos()
    if len(e) > 1 and P.get('tipo') == 'personaje':
        R['avisos'].append(f'Hay {len(e)} esqueletos: un personaje lleva uno solo.')
    for a in bpy.data.actions:
        a.use_fake_user = True
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    ruta = os.path.join(P['carpeta'], 'salida.glb')
    bpy.ops.export_scene.gltf(
        filepath=ruta, export_format='GLB', export_yup=True, export_apply=True, export_skins=True, export_cameras=False, export_lights=False,
        export_animations=bool(bpy.data.actions) and P.get('tipo') != 'escenario', export_animation_mode='ACTIONS', export_force_sampling=True,
        export_optimize_animation_size=True)
    R['glb'] = ruta


def video():
    motor(True)
    s = bpy.context.scene
    if not s.camera:
        O.camara()
    s.camera.data.sensor_fit = 'AUTO'
    total = s.frame_end - s.frame_start + 1
    R['fps'], R['cuadros'] = s.render.fps, total
    if total > s.render.fps * 180:
        raise ValueError('Un video de Blender dura como mucho 3 minutos: hazlo por tomas.')
    if P.get('prueba'):
        for i in range(4):
            s.frame_set(round(s.frame_start + (total - 1) * (i + 0.5) / 4))
            foto(f'vista-{i + 1}.jpg', [x // 3 for x in P['medidas']])
        R['en_vistas'] = [f'{(total - 1) * (i + 0.5) / 4 / s.render.fps:.1f} s' for i in range(4)]
        return
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = *P['medidas'], 100
    s.render.image_settings.file_format = 'JPEG'
    s.render.image_settings.quality = 95
    s.render.filepath = os.path.join(P['carpeta'], 'cuadros', 'c')
    hechos = [0]

    def va(*_):
        hechos[0] += 1
        print(f'@@cuadro {hechos[0]}/{total}', flush=True)

    bpy.app.handlers.render_write.append(va)
    bpy.ops.render.render(animation=True)


try:
    blend = os.path.join(P['carpeta'], 'escena.blend')
    sigue = bool(P.get('continuar') and os.path.exists(blend))
    if sigue:
        bpy.ops.wm.open_mainfile(filepath=blend, load_ui=False, use_scripts=False)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = O.FPS
    if P.get('importa') and not sigue:  # al seguir, ya está en la escena
        O.importar(P['importa'])
    with open(P['codigo'], encoding='utf8') as f:
        codigo = f.read()
    entorno = {k: v for k, v in vars(O).items() if not k.startswith('__')}
    entorno.update({'bpy': bpy, 'math': math, 'Vector': Vector, '__name__': '__main__', 'CARPETA': P['carpeta']})
    try:
        exec(compile(codigo, 'tu código', 'exec'), entorno)
    except BaseException as e:
        # solo lo que el agente puede arreglar: su línea, y en qué función del taller reventó
        lineas = codigo.splitlines()
        if isinstance(e, SyntaxError):
            filas = [f'línea {e.lineno}: {(e.text or "").strip()}']
        else:
            filas = [f'línea {x.lineno} de {os.path.basename(x.filename)}: {(x.line or (lineas[x.lineno - 1] if x.filename == "tu código" and x.lineno <= len(lineas) else "")).strip()}' for x in traceback.extract_tb(e.__traceback__)[1:]][-4:]
        # mal llamada una función del taller: cómo se llama bien, para no tener que releer la guía
        m = re.match(r'(\w+)\(\)', str(e)) if isinstance(e, TypeError) else None
        f = getattr(O, m[1], None) if m else None
        if inspect.isfunction(f):
            filas.append(f'Es así: {m[1]}{inspect.signature(f)}')
        R['error'] = f'{type(e).__name__}: {e}\n' + '\n'.join(filas)
        raise SystemExit
    bpy.context.view_layer.update()
    if not mallas():
        R['error'] = 'La escena quedó vacía: no hay nada que dibujar.'
        raise SystemExit
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    if P['que'] == 'video':
        video()
    else:
        if P.get('guardar'):
            exportar()
        if P.get('ver', True):
            ver()
    lo, hi = medida()
    R['medidas'] = [round(x, 3) for x in hi - lo]
    R['suelo'] = round(lo.z, 3)
    R['caras'] = sum(len(o.data.polygons) for o in mallas())
    R['acciones'] = [a.name for a in bpy.data.actions]
    f = next((n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'BACKGROUND'), None) if bpy.context.scene.world else None
    if f:
        R['cielo'] = '#' + ''.join(f'{round(255 * max(0, min(1, 1.055 * c ** (1 / 2.4) - 0.055 if c > 0.0031308 else c * 12.92))):02x}' for c in f.inputs[0].default_value[:3])
    R['huesos'] = sum(len(e.data.bones) for e in esqueletos())
    if bpy.context.scene.get('obsicut_gestos'):
        R['gestos'] = json.loads(bpy.context.scene['obsicut_gestos'])
    R['repite'] = {a.name: bool(a['repite']) for a in bpy.data.actions if 'repite' in a}
    if P.get('importa') and esqueletos():
        R['nombres_huesos'] = [b.name for b in max(esqueletos(), key=lambda e: len(e.data.bones)).data.bones][:120]
    R['ok'] = True
except SystemExit:
    pass
except BaseException as e:
    R['error'] = f'{type(e).__name__}: {e}\n' + traceback.format_exc()[-1500:]
with open(os.path.join(P['carpeta'], 'resultado.json'), 'w', encoding='utf8') as f:
    json.dump(R, f, ensure_ascii=False)
