# 0012. Fuente del cara a cara: el staff marca quién fue primero

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto (D17, D19)

## Contexto

En el cara a cara los dos capitanes compiten por contestar primero. D17 había puesto los botones en el teclado de la PC del tablero, lo que obligaba al tablero a mandar comandos, a una ventana de empate de 150 ms y a una pantalla de empate. Faltan 19 días para el evento y el tablero es más simple y seguro si solo muestra.

## Opciones consideradas

1. **El staff toca en su celular qué equipo fue primero** (los capitanes "ganan el botón" en físico: golpe en la mesa, mano arriba o un timbre).
2. Teclado de la PC del tablero (D17, reemplazado).
3. Botones USB o un buzzer con firmware.

## Decisión

Opción 1 (D19), para la versión Navidad.

- El staff manda `MarcarPrimero(equipo)` desde su celular (pantalla P-STF-03).
- **El tablero es solo pantalla y no manda comandos.** Su sesión no tiene permiso para ningún comando de juego.
- Desaparecen la ventana de 150 ms y la pantalla de empate. Si el staff no está seguro, toca **"Otra vez"** y se repite el duelo con la misma pregunta (R-CAC-02).
- Se deja la interfaz **`IFuenteBuzzer`** en Application para conectar después teclado o botones USB. Si se usa el teclado del tablero, este necesitará un permiso de "presionar" y volverá la ventana de 150 ms; eso requerirá un ADR nuevo que reemplace a este.

## Consecuencias

- **+** El tablero no tiene superficie de comandos: menos riesgo y menos código.
- **+** Funciona sin hardware extra.
- **−** La decisión depende del juicio del staff; en un empate real decide a ojo o con "Otra vez".
- **−** Agrega un toque más al staff en cada cara a cara.
- **−** El roadmap (F0) y el requisito "Ventana del cara a cara 150 ms" del plan quedan desactualizados respecto a D19.

## Confirmación

- Prueba de autorización: cualquier comando de juego enviado con una sesión de tablero se rechaza.
- Prueba de escenario: `MarcarPrimero(A)` abre el turno de respuesta de A con reloj de 5 s (R-CAC-03); "Otra vez" vuelve a botones abiertos con la misma pregunta.
- Prueba: `MarcarPrimero` del staff con `turnoId` viejo se rechaza ([0010](0010-concurrencia-dueno-epoca-turnoid.md)).
- Check: `IFuenteBuzzer` tiene una sola implementación en v1 (la del staff).

## Preguntas abiertas

- El plan agenda este ADR en la F1, pero D19 lo vuelve necesario para la versión Navidad; se escribe ya como borrador.
- Corregir en el plan la fila F0 del roadmap ("cara a cara con el teclado del tablero") y el requisito de la ventana de 150 ms, que contradicen D19.
- ¿"Otra vez" cuenta como un ciclo para el tope de 3 de R-CAC-09? No está definido.
