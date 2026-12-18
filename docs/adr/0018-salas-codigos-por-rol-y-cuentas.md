# 0018. Juegos propios: códigos por rol, cuentas de quien organiza y proyector vinculado

- **Estado:** Borrador
- **Fecha:** 2026-12-12
- **Decisores:** dueño del proyecto

## Contexto

Hoy hay una sola partida «actual» para todo el servidor y un PIN por rol en `.env`. Para que varias personas organicen a la vez, cada juego necesita su propio espacio, y entrar no puede costar más que hoy. Las pantallas aprobadas están en Figma, `04 Staff`, sección 17.

En el código y en los contratos ese espacio se llama **sala**; en pantalla, «juego».

## Opciones consideradas

1. Código de sala más PIN por rol: dos datos que dictar y un error que no dice cuál falló.
2. **Un código por rol**: el código identifica la sala y el rol.
3. Solo Google para quien organiza: deja fuera a quien no tiene esa cuenta.
4. **Google o correo con contraseña.**

## Decisión

Opciones 2 y 4.

### Salas y códigos

- Una sala abierta por cuenta. Se crea sola al entrar a organizar.
- Cada sala tiene un código de **control** (rol `Staff`) y uno de **presentador**: 6 caracteres aleatorios criptográficos, sin `0 O 1 I L`, distintos entre todas las salas abiertas.
- Se guarda un HMAC para buscarlos y el valor cifrado con Data Protection para volver a mostrarlos en «Invitar».
- El código deja de valer al cerrar la sala o al generar otro; generar otro cierra las sesiones de ese rol.
- El enlace `/c/<código>` canjea el código, redirige a la pantalla del rol y no se escribe en los registros.
- La sesión (cookie) dura mientras la sala siga abierta: bloquear o recargar el celular no pide nada.
- Límite de intentos por IP. No hay bloqueo global, para que un atacante no deje fuera a las demás salas.

### Cuentas

- ASP.NET Core Identity sobre EF Core, con Google como proveedor externo.
- Con correo: contraseña de 8 o más con una mayúscula y un número (la pantalla lo avisa al escribir; el servidor lo exige igual y lo revisa antes de tocar la cuenta), confirmación por código de 6 dígitos (vence en 15 minutos, 5 intentos) y bloqueo temporal tras 5 fallos. Las respuestas no revelan si un correo existe.
- Crear la cuenta exige aceptar los términos de uso y el aviso de privacidad: una casilla en la pantalla (no viene marcada) y el campo `terminos` en `POST /api/cuentas` con la versión vigente (`ServicioDeCuentas.VersionDeTerminos`, la fecha del texto). Sin ella el servidor responde 400. La versión y la fecha de la aceptación se guardan con la cuenta como un dato más (claim `terminos`, sin cambiar las tablas). Si el texto cambia, se sube la versión.
- Google y correo con la misma dirección son una sola cuenta. Si la cuenta de correo nunca se confirmó, se descarta su contraseña al entrar con Google.
- El envío de correos va detrás de una interfaz. Sin proveedor configurado, solo se ofrece Google.

### Proyector

- «Usar esta pantalla como proyector» pide un vínculo: un número de 4 dígitos y un QR con un token largo. Vence en 5 minutos, sirve una vez y vive en memoria.
- Solo lo confirma quien tiene sesión de control de una sala. El proyector recibe una sesión de tablero de esa sala.
- El proyector nunca muestra un código que dé control.

### Modo evento en casa

Por configuración no hay cuentas: «Organizar un juego» pide el PIN de staff de `.env`.

### Datos

Migraciones que solo agregan: tablas de Identity, tabla `Salas` y columna opcional `Partidas.SalaId`. Las llaves de Data Protection se guardan en el volumen de datos para que sobrevivan a una actualización.

## Consecuencias

- **+** Entrar con enlace no pide teclear nada, y con código dictado es un solo dato.
- **+** Cada sala queda aislada de las demás.
- **−** El código de control es la llave del juego: quien lo vea controla la partida hasta que se genere otro.
- **−** La cuenta con correo agrega un proveedor de correo, recuperación de contraseña y más superficie que proteger.
- **−** Se guardan datos personales (correo y nombre): hay que actualizar el aviso de privacidad antes de abrirlo.

## Confirmación

- Pruebas de aislamiento: la sesión de una sala no lee ni manda nada en otra.
- Pruebas: código rotado o sala cerrada rechaza la sesión; límite de intentos devuelve 429.
- Pruebas: la vista del tablero no contiene ningún código.
- e2e con dos salas a la vez.

## Preguntas abiertas

- Proveedor de correo (debe tener plan gratuito).
- Cuánto tiempo sin uso cierra una sala sola.
