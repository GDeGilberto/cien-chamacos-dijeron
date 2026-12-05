# Cien Chamacos Dijeron

Juego de encuestas en vivo para fiestas y eventos: un tablero en el proyector, el staff controla desde su celular y el presentador lee su guion en otro celular. Todo corre en la red local, sin internet.

> **Sin afiliación.** Es una parodia casera hecha por fans. No tiene relación con ningún programa de televisión, cadena o marca. No usa sus logos, música ni efectos.

## Estado

En construcción. Primer evento: posada del 24 de diciembre de 2026. Ver el [roadmap](docs/01-roadmap.md).

## Cómo se juega (resumen)

1. Dos equipos. En cada ronda hay un **cara a cara**: el capitán que gana el botón contesta primero y el staff marca quién fue.
2. El equipo con el control va diciendo respuestas. Cada respuesta revelada suma al **banco**; cada error es una **X**.
3. Con 3 X, el otro equipo puede **robar** el banco con una sola respuesta.
4. Gana el equipo con más puntos al final de las rondas.

Las reglas completas, con IDs (`R-CAC-05`…), están en [docs/03-reglas-del-juego.md](docs/03-reglas-del-juego.md).

## Pantallas

| Rol | Dispositivo | Ruta |
|---|---|---|
| Tablero | PC con Chrome en modo kiosco, al proyector | `/tablero` |
| Staff | Celular | `/staff` |
| Presentador | Celular | `/presentador` |
| Admin | PC (después de Navidad) | `/admin` |

## Tecnología

- **Backend:** .NET 10, ASP.NET Core, SignalR, EF Core con SQLite.
- **Frontend:** Angular (una sola app con rutas por rol), signals.
- **Despliegue:** Docker en un servidor Linux de la casa.

## Desarrollo

Requisitos: .NET SDK 10 (ver `global.json`) y Node.js (ver `.nvmrc`).

```bash
# Backend
dotnet test                       # todas las pruebas
dotnet run --project src/Api      # servidor en http://localhost:5080

# Frontend
cd web
npm ci
npm start                         # http://localhost:4200 (proxy al backend)
npm test
```

Cómo contribuir: [CONTRIBUTING.md](CONTRIBUTING.md). Instrucciones para agentes de IA: [AGENTS.md](AGENTS.md).

## Documentación

| Documento | Para qué |
|---|---|
| [Visión](docs/00-vision.md) | Qué problema resuelve y qué no haremos |
| [Roadmap](docs/01-roadmap.md) | Fases y fechas |
| [Reglas del juego](docs/03-reglas-del-juego.md) | La fuente de verdad del comportamiento |
| [Arquitectura](docs/05-arquitectura.md) | Cómo está armado |
| [Contratos](docs/06-contratos.md) | Mensajes entre servidor y pantallas |
| [Pruebas](docs/10-pruebas.md) | Qué se prueba y cuándo una tarea está terminada |
| [ADR](docs/adr/README.md) | Decisiones de arquitectura |

## Licencia

[MIT](LICENSE).
