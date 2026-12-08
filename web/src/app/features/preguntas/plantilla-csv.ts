/**
 * Plantilla para importar preguntas: el mismo encabezado que exporta el servidor y dos filas de ejemplo
 * (de 3 a 8 respuestas por pregunta, sin puntos repetidos). Se genera aquí porque no depende de ningún dato.
 */
export const ENCABEZADO_CSV = [
  'id',
  'categoria',
  'pregunta',
  ...Array.from({ length: 8 }, (_, i) => [`respuesta${i + 1}`, `puntos${i + 1}`]).flat(),
].join(',');

export const PLANTILLA_CSV = [
  ENCABEZADO_CSV,
  'EJ1,NAVIDAD,Nombra algo que se cuelga en el árbol,Esferas,40,Luces,30,Listones,20,Estrella,10,,,,,,,,',
  'EJ2,COCINA,Nombra un ingrediente del ponche,Guayaba,35,Tejocote,25,Caña,20,Canela,12,Ciruela pasa,8,,,,',
].join('\n') + '\n';
