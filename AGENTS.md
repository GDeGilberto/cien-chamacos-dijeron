# Instrucciones para agentes de IA

Lee este archivo completo antes de tocar el repo.

## Qué es

Juego de encuestas en vivo. Servidor autoritativo en .NET 10 con SignalR; una app Angular con rutas por rol (tablero, staff, presentador). Detalle en [docs/05-arquitectura.md](docs/05-arquitectura.md).

## Fuente de verdad

- **Comportamiento:** [docs/03-reglas-del-juego.md](docs/03-reglas-del-juego.md) > pruebas de escenario > código > Figma.
- **Mensajes en tiempo real:** [docs/06-contratos.md](docs/06-contratos.md).
- **Aspecto visual:** Figma (IDs de pantalla `P-TAB-NN`, `P-STF-NN`, `P-PRE-NN`).
- Si encuentras una contradicción, no la resuelvas por tu cuenta: abre o anota un issue con la etiqueta `desync`.

## Estructura

```
src/
  Domain/          motor del juego: puro, sin E/S, sin DateTime.Now
  Application/     comandos, permisos, dueño del control, actor por partida
  Infrastructure/  SQLite (EF Core), relojes, CSV de preguntas
  Api/             host ASP.NET Core, hub SignalR, endpoints REST
tests/
  Domain.Tests/        una prueba por regla, nombrada con su ID
  Application.Tests/
  Api.Tests/           integración con SQLite real en archivo temporal
web/               Angular (core/, shared/ui, features/{tablero,staff,presentador})
docs/              documentación y ADR
deploy/            Docker y scripts del homelab
```

## Reglas de trabajo

1. **Una tarea = un issue = una rama = un PR**, de unas 400 líneas como máximo. Rama: `tipo/descripcion-corta` (`feat/motor-cara-a-cara`).
2. **Pruebas primero o en el mismo PR.** Cada regla `R-XXX-NN` que implementes lleva una prueba cuyo nombre empieza con su ID: `R_CAC_05_si_el_primero_no_dio_la_1_contesta_el_rival`.
3. **El Domain es puro.** Recibe un comando y el estado, devuelve eventos y relojes a programar. Nada de `DateTime.Now`, red, disco ni logs: el tiempo entra como dato.
4. **El tablero nunca recibe respuestas sin revelar.** Hay una prueba que lo verifica; no la desactives.
5. **Sin UI optimista.** La pantalla cambia cuando el servidor confirma.
6. **Commits:** Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`). El título del PR sigue el mismo formato.
7. **No fusiones tu propio PR.** El integrador lo hace cuando el CI y la revisión están en verde.
8. **Docs en el mismo PR** si cambias comportamiento, contratos o arquitectura.
9. Un ADR aceptado no se edita: se reemplaza con otro.
10. Nada del programa original (logos, música, efectos). Datos de ejemplo siempre ficticios.

## Comandos

```bash
dotnet build -warnaserror
dotnet test
dotnet format --verify-no-changes
cd web && npm ci && npm run lint && npm test && npm run build
```

## Antes de abrir el PR

- [ ] `dotnet test` y `npm test` en verde.
- [ ] Sin advertencias nuevas.
- [ ] Pruebas nuevas con el ID de regla.
- [ ] Docs actualizados si aplica.
- [ ] Captura de pantalla si tocaste la UI.
