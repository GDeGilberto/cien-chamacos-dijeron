# Roadmap

Primer evento real: **posada del 24 dic 2026** (D16). El calendario hasta esa fecha es una propuesta por confirmar. Las fases después de Navidad no tienen fecha.

## Calendario a Navidad

| Fechas | Fase | Qué |
|---|---|---|
| 4–6 dic | **M0 Fundación** | Figma corregido; docs mínimos; repo con CI |
| 7–13 dic | **F0 Rebanada** | Una ronda completa con cara a cara |
| 14–19 dic | **Versión Navidad** | F0 + lo indispensable de la F1 + modo manual |
| 20–21 dic | **Ensayo** | Ensayo completo con el runbook y corrección de errores |
| 22–23 dic | **Congelamiento** | Solo arreglos críticos |
| 24 dic | **Evento** | Posada |

## M0 · Fundación (4–6 dic)

- Docs de M0: [visión](00-vision.md), este roadmap, [riesgos](riesgos.md), [reglas](03-reglas-del-juego.md) (índice completo + escenarios), [requisitos no funcionales](02-requisitos-no-funcionales.md), [pruebas](10-pruebas.md), [glosario](glosario.md), [seguridad](08-seguridad.md).
- ADR de M0 en borrador: ver [adr](adr/README.md).
- Repo con CI mínimo en verde.
- Figma corregido: demo del cara a cara sin TAMALES como primera respuesta, números de la ronda de dinero, desempate con pregunta nueva, pantalla "Retomar", IDs de pantalla en los frames.
- **Fuera:** código del juego.
- **Criterio de salida:** un agente puede tomar un issue de la F0 sin preguntar.

## F0 · Rebanada (7–13 dic)

- Una ronda con pregunta fija.
- Tablero (PC Windows) + staff con PIN.
- Cara a cara: **el staff marca qué equipo fue primero** (D19; reemplaza al teclado del tablero).
- Revelar, X, turno de 5 s y robo de 10 s, con reloj del servidor.
- Log, reconexión y pausa recuperada.
- Docker en el homelab Linux, por HTTP.
- **Fuera:** presentador, traspaso, admin, IA, varias rondas, sonido, animaciones finas, WebCrypto.
- **Criterio de salida:**
  - En el router de pruebas, con PC, iPhone y Android reales: una ronda completa.
  - El staff sin Wi-Fi 20 s se recupera en menos de 3 s.
  - Tras reiniciar el contenedor, la partida vuelve en pausa recuperada en menos de 10 s.
  - Prueba anti fuga en verde.
  - Latencia p95 menor a 150 ms.

## Versión Navidad (14–19 dic)

F0 más lo indispensable de la F1:

- 4 rondas con multiplicador (×1, ×1, ×2, ×3).
- Presentador: solo lectura del guion.
- Desempate y ganador.
- Deshacer.
- Preguntas por CSV (sin admin web).
- **Modo manual de respaldo:** el staff controla todo sin relojes automáticos. Es obligatorio.
- Runbook del evento (`12-runbook-evento.md`) y hoja impresa con preguntas y respuestas.
- **Fuera:** traspaso de control y "Retomar" (si el staff se cae, se reconecta y la partida espera en pausa), sonido fino, admin web, IA, ranking y ronda de dinero.
- **Criterio de salida** (propuesta, adaptada del criterio de la F1):
  - Escenarios E2E de la versión Navidad en verde ([10-pruebas.md](10-pruebas.md)).
  - Una partida de 4 rondas con desempate jugada en el hardware real.
  - Modo manual probado de principio a fin.

## Ensayo (20–21 dic)

- Ensayo completo con el runbook, en la red y el hardware del evento.
- Se corrigen los errores encontrados.
- **Criterio de salida:** la familia juega una partida sin ayuda técnica fuera del runbook. Las métricas de la [visión](00-vision.md) se cumplen en el ensayo (en especial: menos de 15 min hasta EMPEZAR).

## Congelamiento (22–23 dic)

- Solo arreglos críticos.
- **Criterio de salida:** imagen fijada por digest desplegada con `deploy/update.sh`, respaldo de la base hecho y hoja impresa lista. No se despliega nada durante el evento.

## Después de Navidad

| Fase | Objetivo | Fuera | Criterio de salida |
|---|---|---|---|
| **F1 Partida completa** (lo que falte) | Traspaso de control y "Retomar", sonido, medición del desfase de reloj, Release Please, GHCR, Dependabot, WebCrypto si hay HTTPS | Admin web, IA, torneos, dinero | Escenarios 1-9 y 11-14 del plan en verde. Ensayo con familia sin ayuda técnica fuera del runbook |
| **F2 Admin e IA** | Evento, CRUD de preguntas, generación con IA y revisión | Encuesta | 20 preguntas revisadas en menos de 30 min y por menos de 1 USD |
| **F3 Evento** | Ranking, formato rey, ronda de dinero | Eliminación directa | Evento con 4 o más equipos y ranking correcto. Escenario 10 del plan en verde |
| **F4 Extras** | Encuesta previa, bitácora, firmware de botones | — | Encuesta con 30 o más respuestas convertida en pregunta jugable |
