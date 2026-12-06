import { readFileSync } from 'node:fs';

export interface RespuestaCsv {
  /** 1..N, ordenada por puntos de mayor a menor (así numera el servidor). */
  numero: number;
  texto: string;
  puntos: number;
}

export interface PreguntaCsv {
  id: string;
  categoria: string;
  texto: string;
  respuestas: RespuestaCsv[];
}

function filas(texto: string): string[][] {
  const salida: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') {
      fila.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo);
      campo = '';
      if (fila.some((x) => x !== '')) salida.push(fila);
      fila = [];
    } else campo += c;
  }
  if (campo !== '' || fila.length) {
    fila.push(campo);
    if (fila.some((x) => x !== '')) salida.push(fila);
  }
  return salida;
}

/** Lee el CSV de preguntas (formato de docs/11-operacion.md). */
export function leerPreguntas(ruta: string): PreguntaCsv[] {
  return leerPreguntasDeTexto(readFileSync(ruta, 'utf8'));
}

/** Igual que `leerPreguntas`, desde el texto del CSV. */
export function leerPreguntasDeTexto(texto: string): PreguntaCsv[] {
  const [, ...datos] = filas(texto.replace(/^﻿/, ''));
  return datos.map((f) => {
    const respuestas: Omit<RespuestaCsv, 'numero'>[] = [];
    for (let i = 3; i + 1 < f.length; i += 2) {
      if (f[i]?.trim()) respuestas.push({ texto: f[i].trim(), puntos: Number(f[i + 1]) });
    }
    respuestas.sort((a, b) => b.puntos - a.puntos);
    return {
      id: f[0],
      categoria: f[1],
      texto: f[2],
      respuestas: respuestas.map((r, i) => ({ ...r, numero: i + 1 })),
    };
  });
}

/** El CSV de ejemplo con las preguntas dadas primero (en ese orden) y el resto despues, para armar partidas con un orden conocido. */
export function csvConOrden(ruta: string, ids: string[]): string {
  const lineas = readFileSync(ruta, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const [encabezado, ...datos] = lineas;
  const id = (l: string) => l.split(',')[0];
  const primeras = ids.map((i) => datos.find((l) => id(l) === i)!);
  return [encabezado, ...primeras, ...datos.filter((l) => !ids.includes(id(l)))].join('\n') + '\n';
}

/** Escapa un texto para usarlo dentro de una RegExp. */
export const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
