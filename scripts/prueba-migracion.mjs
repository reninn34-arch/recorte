// El cambio de nombre de las carpetas (Recorte → Obsicut) sin perder nada: se renombra, queda un enlace con el nombre viejo.
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync, readlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { carpetaDeDatos, migrarCarpeta } from '../src/main/migracion.ts'

const ok = (nombre, f) => { f(); console.log('bien ', nombre) }
const raiz = mkdtempSync(join(tmpdir(), 'obsicut-migracion-'))
try {
  const nuevoMundo = () => {
    const d = mkdtempSync(join(raiz, 'caso-'))
    mkdirSync(join(d, 'recorte', 'proyectos', 'p1'), { recursive: true })
    writeFileSync(join(d, 'recorte', 'proyectos', 'p1', 'project.json'), '{"a":1}')
    writeFileSync(join(d, 'recorte', 'ajustes.json'), '{"x":2}')
    return d
  }
  ok('la carpeta vieja pasa a llamarse Obsicut con todo dentro', () => {
    const d = nuevoMundo()
    assert.equal(carpetaDeDatos(d), join(d, 'Obsicut'))
    assert.equal(readFileSync(join(d, 'Obsicut', 'proyectos', 'p1', 'project.json'), 'utf8'), '{"a":1}')
    assert.equal(readFileSync(join(d, 'Obsicut', 'ajustes.json'), 'utf8'), '{"x":2}')
  })
  ok('con el nombre viejo queda un enlace: las rutas guardadas siguen valiendo', () => {
    const d = nuevoMundo()
    carpetaDeDatos(d)
    assert.ok(lstatSync(join(d, 'recorte')).isSymbolicLink())
    assert.equal(readlinkSync(join(d, 'recorte')), join(d, 'Obsicut'))
    assert.equal(readFileSync(join(d, 'recorte', 'proyectos', 'p1', 'project.json'), 'utf8'), '{"a":1}')
    writeFileSync(join(d, 'recorte', 'nuevo.txt'), 'por el enlace')
    assert.equal(readFileSync(join(d, 'Obsicut', 'nuevo.txt'), 'utf8'), 'por el enlace')
  })
  ok('abrir otra vez no cambia nada', () => {
    const d = nuevoMundo()
    carpetaDeDatos(d)
    assert.equal(migrarCarpeta(join(d, 'recorte'), join(d, 'Obsicut')), 'nada')
    assert.equal(carpetaDeDatos(d), join(d, 'Obsicut'))
    assert.equal(readFileSync(join(d, 'Obsicut', 'ajustes.json'), 'utf8'), '{"x":2}')
  })
  ok('si Obsicut ya existe no se toca la vieja y se sigue con la vieja', () => {
    const d = nuevoMundo()
    mkdirSync(join(d, 'Obsicut'))
    assert.equal(migrarCarpeta(join(d, 'recorte'), join(d, 'Obsicut')), 'nada')
    assert.ok(existsSync(join(d, 'recorte', 'ajustes.json')))
    assert.equal(carpetaDeDatos(d), join(d, 'recorte'))
  })
  ok('una migración cortada tras renombrar se completa en el siguiente arranque', () => {
    const d = nuevoMundo()
    renameSync(join(d, 'recorte'), join(d, 'Obsicut'))
    writeFileSync(join(d, 'Obsicut.migrando'), 'migrando')
    assert.equal(carpetaDeDatos(d), join(d, 'Obsicut'))
    assert.ok(lstatSync(join(d, 'recorte')).isSymbolicLink())
    assert.ok(!existsSync(join(d, 'Obsicut.migrando')))
    assert.equal(readFileSync(join(d, 'recorte', 'ajustes.json'), 'utf8'), '{"x":2}')
  })
  ok('si la ruta vieja reaparece como carpeta real, la marca se conserva y no se pisa nada', () => {
    const d = nuevoMundo()
    mkdirSync(join(d, 'Obsicut'))
    writeFileSync(join(d, 'Obsicut.migrando'), 'migrando')
    assert.equal(migrarCarpeta(join(d, 'recorte'), join(d, 'Obsicut')), 'nada')
    assert.ok(existsSync(join(d, 'Obsicut.migrando')))
    assert.equal(readFileSync(join(d, 'recorte', 'ajustes.json'), 'utf8'), '{"x":2}')
  })
  ok('si el nombre viejo es un enlace a otro sitio y Obsicut existe aparte, se sigue con el viejo', () => {
    const d = mkdtempSync(join(raiz, 'caso-'))
    mkdirSync(join(d, 'otro'))
    mkdirSync(join(d, 'Obsicut'))
    symlinkSync(join(d, 'otro'), join(d, 'recorte'), 'junction')
    assert.equal(carpetaDeDatos(d), join(d, 'recorte'))
  })
  ok('instalación nueva: se usa Obsicut', () => {
    const d = mkdtempSync(join(raiz, 'caso-'))
    assert.equal(carpetaDeDatos(d), join(d, 'Obsicut'))
  })
  ok('si no se puede enlazar, la carpeta vuelve a su nombre y se sigue con la vieja', () => {
    const d = nuevoMundo()
    // Un destino dentro de una carpeta que no existe: el renombrado falla y no se toca nada.
    assert.equal(migrarCarpeta(join(d, 'recorte'), join(d, 'no-existe', 'Obsicut')), 'fallo')
    assert.ok(existsSync(join(d, 'recorte', 'ajustes.json')))
    assert.equal(readFileSync(join(d, 'recorte', 'proyectos', 'p1', 'project.json'), 'utf8'), '{"a":1}')
  })
  console.log('prueba-migracion: todo bien')
} finally {
  rmSync(raiz, { recursive: true, force: true })
}
