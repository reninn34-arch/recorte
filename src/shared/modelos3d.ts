/** Un personaje, un objeto o un escenario 3D propio, como lo ve la interfaz. */
export interface Modelo3dVista {
  id: string
  tipo: 'personaje' | 'escenario'
  nombre: string
  descripcion: string
  /** Lo que sabe hacer (los personajes). */
  acciones: string[]
  /** Su imagen (recorte-media://modelos3d/<id>.jpg), si la tiene. */
  vista?: string
}

export interface EstadoModelos3d {
  modelos: Modelo3dVista[]
  /** El Blender de este equipo, si está. */
  blender: { version: string } | null
  /** El usuario dejó que los agentes lo usen. */
  permitido: boolean
}

/** Los archivos que se pueden traer: .glb siempre; lo demás, con Blender instalado. */
export const FORMATOS_3D = ['.glb', '.blend', '.fbx', '.obj', '.gltf', '.stl', '.ply']
