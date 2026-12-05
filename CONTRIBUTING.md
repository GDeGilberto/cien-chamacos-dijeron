# Cómo contribuir

Gracias por ayudar. Este proyecto se trabaja con ramas cortas sobre `main` (trunk-based).

## Flujo

1. Toma un issue (o abre uno). Debe cumplir la **Definition of Ready**.
2. Crea una rama: `feat/…`, `fix/…`, `test/…`, `docs/…`, `chore/…`.
3. Haz cambios pequeños, con pruebas.
4. Abre un PR con título en formato [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/): `feat(motor): robo de 10 s`.
5. El CI corre build, pruebas, lint y formato. La revisión busca bugs y reglas mal aplicadas.
6. Se fusiona con **squash**. Historial lineal.

## Definition of Ready (antes de empezar)

- Describe el comportamiento con Given/When/Then o enlaza a la regla (`R-CTL-03`).
- Dice qué pantallas toca (`P-STF-08`).
- Tamaño XS, S o M (si es más grande, se parte).
- Sus dependencias ya están en `main`.

## Definition of Done (para fusionar)

- CI en verde, sin advertencias nuevas.
- Pruebas nuevas; las de reglas llevan el ID en el nombre.
- Docs actualizados en el mismo PR si cambió comportamiento, contrato o arquitectura.
- Captura si toca la UI.
- PR de unas 400 líneas como máximo (sin contar archivos generados).

## Etiquetas

`tipo/feat`, `tipo/fix`, `tipo/docs`, `tipo/chore`, `area/motor`, `area/backend`, `area/web`, `desync` (docs, Figma y código no coinciden), `good first issue`.

## Decisiones de arquitectura

Se registran como ADR en [docs/adr](docs/adr/README.md), formato MADR. Un ADR aceptado no se edita: se reemplaza.

## Código de conducta

Trato respetuoso. Sin contenido ofensivo en preguntas ni ejemplos: el juego es para familias.
