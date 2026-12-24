import { ipcMain } from "electron";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COSTO_CLIP } from "../../shared/creacion";
import {
  EFECTOS_LISTOS,
  ID_EFECTO,
  MOVIMIENTOS_CAMARA,
  promptVistaEfecto,
  VELOCIDADES_CAMARA,
} from "../../shared/efectos";
import { modelosVideoVigentes } from "../../shared/flow";
import {
  borrarEfectoPropio,
  firmaDe,
  guardarEfectoPropio,
  guardarVista,
  listarEfectosPropios,
  vistasHechas,
} from "../efectospropios";
import { estadoFlow, pedirFlow } from "../flow";
import type { HerramientaMcp } from "../mcp";

/**
 * Los efectos y el movimiento de cámara en la ventana de Obsicut. El trabajo es el de las herramientas del agente
 * (animar_con_camara, editar_video_con_flow); aquí solo se validan los datos de la interfaz y se llaman «por dentro»,
 * sin el código de confirmación: el usuario ya vio el costo y apretó el botón.
 */

const quitarPrefijo = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    "",
  );
const texto = (v: unknown, max = 600): string =>
  typeof v === "string" ? v.slice(0, max) : "";

/** Cuántos videos de vista previa se generan de una vez como mucho (cada uno gasta créditos). */
const MAX_VISTAS = EFECTOS_LISTOS.length;

export function registrarEfectos(herramientas: () => HerramientaMcp[]): void {
  const correr = async (
    nombre: string,
    args: Record<string, unknown>,
  ): Promise<string> => {
    const h = herramientas().find((x) => x.nombre === nombre);
    if (!h) throw new Error("Esa herramienta no está disponible.");
    const r = await h.correr(args, { id: "ventana", cliente: "ventana" });
    if (r.error) throw new Error(r.texto);
    return r.texto;
  };

  /** Los efectos listos, los propios y cuáles ya tienen su video de vista previa; y cuánto costaría hacer los que faltan. */
  ipcMain.handle("efectos:listar", () => {
    const hechas = new Set(vistasHechas());
    const modelo = modelosVideoVigentes()[0];
    const faltan = EFECTOS_LISTOS.filter((e) => !hechas.has(e.id)).length;
    return {
      listos: EFECTOS_LISTOS,
      propios: listarEfectosPropios(),
      vistas: [...hechas],
      vistasFaltan: faltan,
      costoVista: COSTO_CLIP[modelo] ?? 20,
      modeloVista: modelo,
    };
  });
  ipcMain.handle("efectos:guardar", (_e, efecto: unknown) =>
    guardarEfectoPropio(efecto),
  );
  ipcMain.handle("efectos:borrar", (_e, id: unknown) => {
    if (typeof id === "string" && ID_EFECTO.test(id)) borrarEfectoPropio(id);
  });
  ipcMain.handle(
    "efectos:aplicar",
    async (
      _e,
      proyecto: unknown,
      clip: unknown,
      efecto: unknown,
      extra: unknown,
    ) => {
      if (
        typeof proyecto !== "string" ||
        typeof clip !== "string" ||
        typeof efecto !== "string"
      )
        throw new Error("Pedido inválido.");
      const x = (extra ?? {}) as { desde?: unknown; hasta?: unknown; modelo?: unknown };
      try {
        return await correr("editar_video_con_flow", {
          proyecto,
          clip_id: clip,
          efecto,
          // la ventana espera aquí el resultado (un agente lo recibe de fondo)
          segundo_plano: false,
          ...(typeof x.desde === "number" ? { desde: x.desde } : {}),
          ...(typeof x.hasta === "number" ? { hasta: x.hasta } : {}),
          ...(texto(x.modelo, 40) ? { modelo: texto(x.modelo, 40) } : {}),
        });
      } catch (e) {
        throw new Error(quitarPrefijo(e));
      }
    },
  );
  ipcMain.handle(
    "efectos:editar-imagen",
    async (_e, proyecto: unknown, medio: unknown, ajustes: unknown) => {
      const a = (ajustes ?? {}) as Record<string, unknown>;
      if (typeof proyecto !== "string" || typeof medio !== "string")
        throw new Error("Pedido inválido.");
      const cambio = texto(a.cambio, 4000);
      if (!cambio) throw new Error("Escribe qué quieres cambiar en la imagen.");
      const zonas = Array.isArray(a.zonas) ? a.zonas.slice(0, 5) : [];
      const guias = Array.isArray(a.guias)
        ? a.guias.filter((x): x is string => typeof x === "string").slice(0, 13)
        : [];
      try {
        return await correr("editar_imagen_con_flow", {
          proyecto,
          medio,
          cambio,
          ...(texto(a.conservar) ? { conservar: texto(a.conservar) } : {}),
          ...(guias.length ? { referencias: guias } : {}),
          ...(a.sinFondo === true ? { fondo_transparente: true } : {}),
          ...(zonas.length ? { zonas, extraer: a.extraer === true } : {}),
          ...(texto(a.modelo, 80) ? { modelo: texto(a.modelo, 80) } : {}),
        });
      } catch (e) {
        throw new Error(quitarPrefijo(e));
      }
    },
  );
  /** «Quitar fondo» del estudio de imagen: se hace en el equipo. */
  ipcMain.handle(
    "efectos:quitar-fondo",
    async (_e, proyecto: unknown, medio: unknown) => {
      if (typeof proyecto !== "string" || typeof medio !== "string")
        throw new Error("Pedido inválido.");
      // Primero con Nano Banana 3 (cuenta de Flow): entiende letras y círculos. Si Flow no puede, el quitafondos del equipo.
      try {
        const r = await correr("editar_imagen_con_flow", {
          proyecto,
          medio,
          cambio:
            "Quita por completo el fondo y deja solo el sujeto. Incluye los huecos y espacios cerrados dentro de las letras (A, O, B, P, R, etc.), de los números y de los círculos o aros: también deben quedar transparentes",
          conservar:
            "el sujeto, los textos, las letras, los colores, las formas y las proporciones tal como están",
          fondo_transparente: true,
        });
        // Si Flow devolvió una imagen opaca y el recorte del equipo tampoco pudo, no se da por buena.
        if (!/No pude quitarle el fondo/.test(r)) return r;
      } catch {
        // Flow no está conectado o no pudo: se sigue con el quitafondos del equipo.
      }
      try {
        return await correr("quitar_fondo", { proyecto, medio });
      } catch (e) {
        throw new Error(quitarPrefijo(e));
      }
    },
  );
  /** «Recortar» y «Poner en la línea de tiempo» del estudio de imagen: sin Flow. */
  ipcMain.handle(
    "efectos:imagen-local",
    async (_e, proyecto: unknown, medio: unknown, accion: unknown, caja: unknown) => {
      if (typeof proyecto !== "string" || typeof medio !== "string" || (accion !== "recortar" && accion !== "poner"))
        throw new Error("Pedido inválido.");
      try {
        return await correr("editar_imagen_con_flow", { proyecto, medio, cambio: accion, local: accion, caja });
      } catch (e) {
        throw new Error(quitarPrefijo(e));
      }
    },
  );
  /** «Separar en capas» del estudio de imagen. */
  ipcMain.handle(
    "efectos:separar-capas",
    async (_e, proyecto: unknown, medio: unknown, ajustes: unknown) => {
      const a = (ajustes ?? {}) as Record<string, unknown>;
      if (typeof proyecto !== "string" || typeof medio !== "string")
        throw new Error("Pedido inválido.");
      const elementos = texto(a.elementos)
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      try {
        return await correr("separar_en_capas", {
          proyecto,
          medio,
          poner: a.poner === true,
          ...(elementos.length ? { elementos } : {}),
        });
      } catch (e) {
        throw new Error(quitarPrefijo(e));
      }
    },
  );
  /** «Tomas» del estudio de imagen: varios planos de cámara de la misma escena. */
  ipcMain.handle(
    "efectos:tomas",
    async (_e, proyecto: unknown, medio: unknown, ajustes: unknown) => {
      const a = (ajustes ?? {}) as Record<string, unknown>;
      if (typeof proyecto !== "string" || typeof medio !== "string")
        throw new Error("Pedido inválido.");
      const planos = texto(a.planos, 2500)
        .split(/[,;\n]/)
        .map((x) => x.trim())
        .filter(Boolean);
      try {
        return await correr("tomas_cinematograficas", {
          proyecto,
          medio,
          ...(planos.length ? { planos } : {}),
        });
      } catch (e) {
        throw new Error(quitarPrefijo(e));
      }
    },
  );
  ipcMain.handle(
    "efectos:camara",
    async (_e, proyecto: unknown, medio: unknown, ajustes: unknown) => {
      const a = (ajustes ?? {}) as Record<string, unknown>;
      if (typeof proyecto !== "string" || typeof medio !== "string")
        throw new Error("Pedido inválido.");
      const movimiento = texto(a.movimiento, 40);
      const velocidad = texto(a.velocidad, 40);
      if (movimiento && !MOVIMIENTOS_CAMARA.some((m) => m.id === movimiento))
        throw new Error("Movimiento de cámara desconocido.");
      if (velocidad && !VELOCIDADES_CAMARA.some((v) => v.id === velocidad))
        throw new Error("Velocidad desconocida.");
      try {
        return await correr("animar_con_camara", {
          proyecto,
          medio,
          segundo_plano: false,
          ...(movimiento ? { movimiento } : {}),
          ...(velocidad ? { velocidad } : {}),
          escena: texto(a.escena),
          ...(texto(a.modelo, 40) ? { modelo: texto(a.modelo, 40) } : {}),
        });
      } catch (e) {
        throw new Error(quitarPrefijo(e));
      }
    },
  );
  /** Hace el video de vista previa de los efectos listos que faltan (con Veo en Flow, sin gente real). Gasta créditos: la interfaz pide permiso antes. */
  let generandoVistas = false;
  ipcMain.handle("efectos:generar-vistas", async () => {
    if (generandoVistas)
      throw new Error(
        "Ya se están haciendo las vistas previas: espera a que terminen.",
      );
    if (estadoFlow().cuentas.length === 0)
      throw new Error(
        "No hay cuentas de Google Flow conectadas (Ajustes → Google Flow).",
      );
    const hechas = new Set(vistasHechas());
    const faltan = EFECTOS_LISTOS.filter((e) => !hechas.has(e.id)).slice(
      0,
      MAX_VISTAS,
    );
    const modelo = modelosVideoVigentes()[0];
    const costo = COSTO_CLIP[modelo] ?? 20;
    let listas = 0;
    let ultimoError = "";
    generandoVistas = true;
    try {
      for (const e of faltan) {
        const tmp = mkdtempSync(join(tmpdir(), "recorte-vista-"));
        const firma = firmaDe(e.id);
        try {
          const r = await pedirFlow(
            {
              tipo: "video",
              prompt: promptVistaEfecto(e),
              formato: "16:9",
              modelo,
              tope: costo,
            },
            tmp,
          );
          // Si no se puede guardar, se para el lote: seguir gastaría créditos de los demás sin dejar ninguna vista.
          if (!(await guardarVista(e.id, r.archivo, 0, firma)))
            throw new Error(
              "Flow generó la vista, pero no pude guardarla en tu equipo.",
            );
          listas++;
        } catch (err) {
          ultimoError = err instanceof Error ? err.message : String(err);
          break;
        } finally {
          rmSync(tmp, { recursive: true, force: true });
        }
      }
    } finally {
      generandoVistas = false;
    }
    return {
      listas,
      faltaban: faltan.length,
      ...(ultimoError ? { error: ultimoError } : {}),
    };
  });
}
