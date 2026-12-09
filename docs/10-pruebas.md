# Pruebas

Cómo se prueba. Las reglas que se prueban están en [03-reglas-del-juego.md](03-reglas-del-juego.md). Crece en cada fase.

## Pirámide

| Nivel | Qué prueba | Dónde | Herramientas |
|---|---|---|---|
| **Unitarias del Domain** | Una regla por prueba, con el escenario Dado/Cuando/Entonces y sus números | `tests/Domain.Tests` | `FakeTimeProvider` (el tiempo entra como dato) |
| **Escenarios** | Secuencias de comandos de una partida: rondas, robo, desempate, deshacer, pausas | `tests/Application.Tests` | `FakeTimeProvider` |
| **Integración** | SQLite real en archivo temporal, hub SignalR, reconstrucción desde el log, vista por rol | `tests/Api.Tests` | Base temporal, cliente SignalR de prueba |
| **E2E** (pocas) | Las tres pantallas juntas | Playwright | Un contexto por rol, `page.routeWebSocket` para cortar la conexión, `page.clock` para los relojes |
| **Manual en hardware real** | PC del tablero, iPhone y Android en el router de pruebas | Ensayo | Runbook |

Desde la F0 son obligatorias:

- **Prueba anti fuga:** con textos centinela en las respuestas, la vista del tablero nunca los contiene antes de revelarlos.
- **Reconexión:** el staff sin conexión 20 s se recupera en menos de 3 s.
- **Reinicio del servidor:** vuelve en pausa recuperada en menos de 10 s y sin vencer relojes.
- **Relojes** con `FakeTimeProvider`.
- **Autorización:** todo comando de juego con sesión de tablero o presentador se rechaza.

Desde la F1: propiedades con FsCheck, pruebas de caos, Vitest, axe-core y pruebas visuales del tablero. Meta de cobertura del Domain: 90 % antes de abrir contribuciones.

## Nombres de las pruebas

- **Reglas:** el nombre empieza con el ID de la regla, con `_` en vez de `-`, y sigue con lo que se espera.
  - `R_CAC_05_si_el_primero_no_dio_la_1_contesta_el_rival`
  - `R_CAC_05_rival_con_mas_puntos_gana_el_control`
  - `R_CTL_07_tercera_x_abre_el_robo_con_reloj_de_10_s`
  - `R_DSH_03_deshacer_la_tercera_x_cancela_el_reloj_del_robo`
- Una regla puede tener varias pruebas; cada variante de su escenario es una prueba.
- **E2E:** `E2E_NAV_07_robo_acertado`. El archivo de Playwright lleva el mismo número: `e2e-nav-07-robo-acertado.spec.ts`.
- **Sin regla** (infraestructura): nombre descriptivo con el ADR si aplica: `ADR_0010_mismo_commandId_se_aplica_una_vez`.

## Definition of Ready

Un issue está listo para empezar cuando:

- Describe el comportamiento con Dado/Cuando/Entonces o enlaza a la regla (`R-CTL-03`).
- Tiene los IDs de regla y de pantalla (`P-STF-08`).
- Tiene tamaño XS, S o M. Si es más grande, se parte.
- Sus dependencias ya están en `main`.

## Definition of Done

Un PR se puede fusionar cuando:

- El CI está en verde, sin advertencias nuevas.
- Tiene pruebas nuevas; las de reglas llevan el ID en el nombre.
- Los docs se actualizaron en el mismo PR si cambió comportamiento, contrato o arquitectura.
- Tiene captura si toca la UI.
- Mide unas 400 líneas como máximo (sin contar archivos generados).

## Escenarios E2E de la versión Navidad

Usan la [partida de ejemplo](03-reglas-del-juego.md#3-partida-de-ejemplo): Los Tamaleros (A) contra Las Pozoleras (B), con P1 "Nombra algo que se come en una posada mexicana". La numeración `E2E-NAV` es propia de la versión Navidad; los "escenarios 1-14" del plan son otra lista.

| # | Escenario | Reglas | Se verifica |
|---|---|---|---|
| E2E-NAV-01 | **Preparación:** se carga el CSV, el staff entra con su PIN y toca EMPEZAR | R-PRE-03, R-PRG-01, R-PRG-02 | El tablero marca "Staff conectado" y presenta a los equipos; con 6 preguntas, EMPEZAR se rechaza |
| E2E-NAV-02 | **Cara a cara con atajo:** el staff marca A; Luis dice TAMALES | R-CAC-01, R-CAC-04 | Banco 30, control A, B no contesta; el tablero revela la pregunta al marcar |
| E2E-NAV-03 | **El rival supera:** Luis dice BUÑUELOS, Carmen dice PONCHE | R-CAC-05, R-CAC-10 | Banco 40, control B; las tres pantallas coinciden |
| E2E-NAV-04 | **"Otra vez" y muerte súbita:** el staff toca "Otra vez"; luego fallan los dos, alternan hasta que alguien acierte, y con ciclos configurados cambia la pregunta | R-CAC-02, R-CAC-13, R-CAC-14 | Misma pregunta y pareja; sin chip de ciclo salvo con el cambio de pregunta; el primero en acertar se lleva el control |
| E2E-NAV-05 | **Turno con reloj:** "Ya repetí", vence el R5, aviso, "Dar más tiempo", Repetida | R-CTL-03 a 06 | El aviso no marca X; "Dar más tiempo" solo una vez; Repetida no suma X |
| E2E-NAV-06 | **Todas reveladas:** A revela las 6 con 2 X | R-CTL-08, R-BAN-01, R-BAN-02 | Banco 100; el servidor reparte solo: marcador 100 – 0 sin confirmar; no hay robo |
| E2E-NAV-07 | **Robo acertado:** banco 70, 3.ª X, B dice POZOLE | R-CTL-07, R-ROB-01, R-ROB-04 | Tablero "¡ROBO!" con R10; banco 82 repartido solo a B |
| E2E-NAV-08 | **Robo fallado con reloj vencido:** vence el R10, el staff marca "Falló" | R-ROB-02, R-ROB-05 | Aviso al staff sin decisión automática; banco 70 repartido solo a A |
| E2E-NAV-09 | **Restantes, corregir y ajustar:** el staff muestra lo que faltó (una por una y todas), corregir el reparto (dos toques) y ajustar el marcador | R-BAN-02 a 04 | Las restantes no llegan solas y SIGUIENTE espera; al mostrarlas llegan con 0 y no suman; corregir mueve el banco al otro equipo; el ajuste exige motivo y queda en el log |
| E2E-NAV-10 | **Partida de 4 rondas:** multiplicadores ×1, ×1, ×2, ×3 y ganador | R-GEN-01, R-FIN-01 | Marcador final correcto en las tres pantallas; pantalla de ganador |
| E2E-NAV-11 | **Empate y desempate:** 200 – 200, desempate y, si llega al tope, sorteo | R-DES-01 a 03 | El desempate no cambia el marcador; gana quien gana el duelo o la moneda |
| E2E-NAV-12 | **Deshacer:** deshacer la 3.ª X con el R10 corriendo; intentar deshacer tras vencer un reloj | R-DSH-01 a 04 | Vuelve a 2 X sin robo; aviso de 3 s en las tres pantallas; tras un reloj vencido se rechaza |
| E2E-NAV-13 | **Pausa operativa:** pausar en un turno y en un robo, y reanudar | R-PAU-01 a 03 | El turno vuelve a esperar "Ya repetí"; el robo sigue con lo que quedaba (mínimo 5 s); en pausa no hay botones |
| E2E-NAV-14 | **Staff sin conexión:** se corta el WebSocket del staff 20 s | R-PAU-04 | Reconexión en menos de 3 s; pausa automática tras la gracia; sigue en pausa hasta "Reanudar" |
| E2E-NAV-15 | **Reinicio del servidor** con un R10 activo | R-PAU-05 | Pausa recuperada en menos de 10 s; ningún reloj vence solo |
| E2E-NAV-16 | **Anti fuga y permisos:** el tablero y el presentador intentan mandar comandos; se revisa la vista del tablero | R-GEN-03 | Rechazo `NoPermitido`; el tablero nunca recibe una respuesta sin revelar |
| E2E-NAV-17 | **Doble toque:** el staff manda dos veces `MarcarX` con el mismo `commandId` y uno con `turnoId` viejo | R-GEN-03 | Una sola X; el viejo se rechaza como `TurnoObsoleto` |
| E2E-NAV-18 | **Terminar partida** a la mitad, también desde una pausa | R-FIN-02 | Estado "Abandonada", marcador guardado, sin ganador |
| E2E-NAV-19 | **Preguntas agotadas:** la muerte súbita configurada con 1 ciclo gasta más reemplazos de los reservados | R-CAC-14, R-PRG-03 | Pausa y elección manual |
| E2E-NAV-20 | **Modo manual:** una ronda completa sin relojes automáticos | R-GEN-04 | No aparece ningún reloj ni aviso ni el botón "YA REPITIÓ"; Repetida y Revelar funcionan de inmediato; el resto funciona igual |
| E2E-NAV-26 | **Ojo de la pregunta y modo manual por defecto:** en el cara a cara la pregunta no está en el tablero hasta que el staff toca el ojo; la partida nueva nace sin relojes | D-44, D-45 | El tablero no recibe la pregunta por defecto, la recibe al tocar el ojo y la pierde al tocarlo otra vez; en el staff siempre se ve; sin relojes hasta activarlos en "Más acciones"; en 360×640 sigue habiendo lugar para responder |

Los E2E-NAV-14 y 15 también se repiten a mano en el hardware real durante el ensayo.

### Cómo correr los E2E-NAV en local

Las pruebas viven en `e2e/` (Playwright). Usan el servidor .NET real, SQLite temporal, SignalR, el motor real y las pantallas Angular reales, sin simulador. Cada prueba arranca su propio servidor en un puerto libre, con los PIN de prueba (staff 4242, presentador 2468) y `deploy/preguntas-ejemplo.csv`.

```powershell
# Windows: .NET instalado por usuario
$env:Path="$env:LOCALAPPDATA\Microsoft\dotnet;$env:Path"; $env:DOTNET_NOLOGO="1"
cd e2e
npm ci
npx playwright test            # compila web, publica la API y corre todo (usa el Chrome instalado)
npx playwright test e2e-nav-10 # un solo escenario
npm run report                 # abre el reporte HTML
```

- `E2E_REUSAR_WEB=1` reutiliza `web/dist` si ya existe (ahorra la compilación al desarrollar pruebas).
- `E2E_NAVEGADOR=chromium` usa el Chromium de Playwright (`npx playwright install chromium`) en vez del Chrome instalado; es lo que hace el CI.
- Los nombres de archivo son `e2e/tests/e2e-nav-NN-*.spec.ts` y los de prueba `E2E_NAV_NN_...`. Los escenarios 11 (empate) y 19 (preguntas agotadas) aún no tienen prueba.
- Los bugs de producto que las pruebas encontraron están en `e2e/HALLAZGOS.md`; sus pruebas están marcadas con `test.fixme`.
- El job `e2e` de `.github/workflows/ci.yml` corre lo mismo en `ubuntu-latest` y sube `playwright-report` y `test-results` (capturas, trazas y log del servidor de las pruebas que fallan) como artefacto.
- Escenarios extra: E2E-NAV-21 revisa que el tablero a 1280x720 y 1920x1080 no tenga recortes.
- E2E-NAV-24 (D-41): el staff silencia, quita la música y baja el volumen del tablero desde «Más acciones»; el tablero recibe `audio` en su vista y el turno de la partida no cambia.
- E2E-NAV-25 cubre el orden de las preguntas (D-42, D-43): subir/bajar y arrastrar con el CSV del servidor como prueba, revolver con confirmación, la partida con el aleatorio apagado y los permisos por rol. `Staff.crearPartida` de las pruebas apaga "Preguntas en orden aleatorio" por defecto, porque los escenarios dependen del orden del CSV.
