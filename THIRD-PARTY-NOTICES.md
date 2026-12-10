# Avisos de terceros

Software y recursos de terceros que se distribuyen con la app web (`web/`).

## Tipografías (SIL Open Font License 1.1)

Archivos en `web/public/fonts/` (subconjunto latino en woff2). Licencia completa en `web/public/fonts/OFL.txt`.

| Fuente | Copyright | Origen |
|---|---|---|
| Anton | Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont) | Google Fonts |
| Nunito Sans | Copyright 2016 The Nunito Sans Project Authors (https://github.com/Fonthausen/NunitoSans) | Google Fonts |

## Bibliotecas de JavaScript (se empaquetan en el build)

| Paquete | Licencia |
|---|---|
| @angular/* (core, common, router, forms, platform-browser) | MIT, Copyright (c) Google LLC |
| @microsoft/signalr | MIT, Copyright (c) .NET Foundation and Contributors |
| rxjs | Apache-2.0, Copyright (c) Google Inc., Netflix Inc., Microsoft Corp. and contributors |
| tslib | 0BSD, Copyright (c) Microsoft Corporation |

Las herramientas de desarrollo (Angular CLI, Vitest, ESLint, Playwright, etc.) no se distribuyen con la app.

## Ilustraciones

Mascota, trofeo, foquitos e íconos de `web/public/assets/` salen del archivo de Figma del proyecto (diseño propio).

## Música

Pista que viaja en el repo, `web/public/musica/deck-the-halls.opus`:

| Pista | Autor | Licencia | Origen |
|---|---|---|---|
| Deck the Halls - Christmas Song | Dizzy Crow (Daniel Michel) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://opengameart.org/content/deck-the-halls-christmas-song-203 |

Modificada: convertida a Opus (el original es `.ogg`).

Catálogo de terceros (`src/Infrastructure/Musica/catalogo.json`): 32 canciones más, de Kevin MacLeod (incompetech.com, CC BY 4.0) y de OpenGameArt.org, **no se distribuyen con el repo**: el servidor las descarga a pedido del staff desde su fuente original. El catálogo registra de cada una su autor, licencia, enlace de la licencia, texto de atribución y fuente. Quien redistribuya el juego debe conservar esos créditos.
