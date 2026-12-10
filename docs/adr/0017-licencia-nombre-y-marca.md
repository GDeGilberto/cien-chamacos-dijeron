# 0017. Licencia, nombre y marca

- **Estado:** Borrador
- **Fecha:** 2026-12-05
- **Decisores:** dueño del proyecto (D2)

## Contexto

"Cien Chamacos Dijeron" es una parodia casera de un programa de concursos de encuestas, para una posada familiar. El repo será público en GitHub para aprender y para que otros lo usen. El nombre recuerda al programa original, cuya marca pertenece a terceros.

## Opciones consideradas

1. **Repo público, licencia MIT, nombre `cien-chamacos-dijeron` con aviso de "sin afiliación"**, sin ningún recurso del programa original.
2. Repo público con un nombre totalmente neutro.
3. Repo privado.

## Decisión

Opción 1 (D2).

- Licencia **MIT** en `LICENSE`.
- El `README.md` dice que es una parodia casera **sin afiliación** con el programa original ni sus dueños.
- **Nada del programa original:** ni logos, ni música, ni efectos de sonido, ni tipografías o gráficos propios del programa.
- **Datos de ejemplo siempre ficticios.**
- Fuentes con licencia **OFL**: van `OFL.txt` y `THIRD-PARTY-NOTICES.md` cuando entren.
- **Riesgo de marca aceptado** y registrado aquí.

## Música de terceros (D-49)

- **Se prohíbe la música del programa original** (la del tema y los efectos): ni en el repo, ni en el catálogo, ni descargada.
- El repo incluye **una sola pista**, con licencia que permite redistribuirla: *Deck the Halls*, de Dizzy Crow (Daniel Michel), **CC BY 4.0**, fuente https://opengameart.org/content/deck-the-halls-christmas-song-203. Está modificada (convertida a Opus) en `web/public/musica/deck-the-halls.opus`; su crédito va en `THIRD-PARTY-NOTICES.md` y en el catálogo.
- El resto de canciones (`src/Infrastructure/Musica/catalogo.json`, con autor, licencia, URL de la licencia, texto de atribución y fuente de cada una) **no se redistribuye con el repo**: el servidor las descarga a pedido del staff desde su fuente original, y el sha256 del catálogo garantiza que sea ese archivo.
- Quien redistribuya el juego o muestre una canción **debe conservar los créditos** (autor, licencia y enlace) que trae el catálogo, también en pantalla cuando la licencia lo exija (`requiereAtribucion`).

## Consecuencias

- **+** Cualquiera puede usar, estudiar y modificar el código.
- **+** El nombre comunica la idea al instante.
- **−** Riesgo (Media/Medio) de un reclamo de marca. Si llega, se renombra el repo y la app; el código no cambia.
- **−** Hay que revisar que ningún recurso agregado venga del original.

## Confirmación

- Check: `LICENSE` contiene el texto MIT y el `README.md` contiene el aviso "sin afiliación".
- Check en el PR (casilla en la plantilla): todo recurso nuevo (imagen, audio, fuente) indica su origen y licencia.
- Check: todo audio del repo o del catálogo trae autor, licencia y fuente en `catalogo.json` o `THIRD-PARTY-NOTICES.md`.
- Check: si hay fuentes en el repo, existen `OFL.txt` y `THIRD-PARTY-NOTICES.md`.

## Preguntas abiertas

- Titular del copyright en `LICENSE` (nombre o alias) y año.
- ¿Se renombra si llega un reclamo, o se hace privado? El plan solo dice "riesgo aceptado".
