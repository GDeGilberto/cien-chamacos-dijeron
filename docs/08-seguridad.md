# Seguridad: modelo de amenazas de la versión Navidad

- **Estado:** Borrador (2026-12-05). Se completa antes del primer evento real.
- **Nivel objetivo:** OWASP ASVS 5.0 nivel 1 desde la F0. Nivel 2 en sesiones, autorización y WebSocket antes del primer evento real.

## Alcance y supuestos

- Evento el 24 dic 2026 en una casa. Servidor fijo: homelab Linux con Docker, detrás de Caddy.
- Red: el router de pruebas, dedicado al juego, con contraseña y solo gente del evento. Sin internet.
- **HTTP**, no HTTPS (D13). Ver [qué cambia con HTTPS](#antes-de-exponer-a-internet).
- Dispositivos: tablero (PC Windows, Chrome en kiosco, solo pantalla), celular del staff (controla) y celular del presentador (solo lectura del guion).
- No hay datos personales sensibles: nombres de equipos e integrantes y preguntas de una posada.

## Activos

| Activo | Por qué importa |
|---|---|
| Respuestas sin revelar | Si se ven antes de tiempo, la partida se arruina |
| Control de la partida (sesión del staff) | Quien la tenga cambia el marcador |
| PIN de staff y presentador | Llave para obtener una sesión |
| Log de la partida (SQLite) | Marcador y recuperación tras reinicio |
| Repo público | Cualquier secreto subido queda expuesto para siempre |
| Imagen publicada en GHCR | Es lo que corre el homelab; quien la reemplace ejecuta código en él |

## Amenazas y controles

| # | Amenaza | Control | Cómo se verifica |
|---|---|---|---|
| A1 | **Fuga de respuestas al proyector**: el tablero recibe una respuesta sin revelar y alguien la ve en las herramientas del navegador, en un error o en el estado al reconectar | Una vista por rol proyectada en el servidor; el tablero nunca recibe respuestas sin revelar ([ADR 0009](adr/0009-vistas-por-rol.md)). El rol sale de la sesión, no del cliente | Prueba anti fuga en el CI con textos centinela |
| A2 | **El tablero manda comandos** (alguien con teclado en la PC del proyector) | El tablero es solo pantalla; su sesión no tiene permiso de comandos de juego ([ADR 0012](adr/0012-fuente-del-cara-a-cara.md)) | Prueba de autorización: todo comando con sesión de tablero se rechaza |
| A3 | **Un invitado adivina o ve el PIN** y toma el control | El PIN lo **genera el servidor** (aleatorio criptográfico, 4 dígitos por rol, R-PRE-02) y **nunca se muestra en el proyector** ni viaja a la vista del tablero. **Rate limit** de intentos de PIN por IP (5 fallos/minuto) y global por rol (30 fallos/10 minutos entre todas las IP, M2; quien agote el global bloquea también al staff legítimo hasta que venza la ventana). **Cambiar el PIN cierra las sesiones abiertas**: la cookie lleva una huella del PIN y se rechaza si ya no coincide (M8) | Prueba: la vista del tablero no contiene el PIN; prueba: el intento N+1 dentro de la ventana devuelve 429 |
| A4 | **Robo de la sesión** desde JavaScript o un sitio ajeno | Cookie de sesión **HttpOnly** y **SameSite=Strict**. Sin `Secure` ni prefijo `__Host-` porque es HTTP; la configuración permite activarlos sin tocar código | Prueba de integración sobre la cabecera `Set-Cookie` |
| A5 | **CSRF o WebSocket entre sitios** (CSWSH): una página ajena abre el hub con la cookie del staff | **Validación de `Origin`** en el hub y en los POST contra una lista permitida; CORS desactivado por defecto | Prueba: conexión al hub con `Origin` ajeno se rechaza |
| A6 | **Cabeceras falsificadas** (`X-Forwarded-For`) para saltar el rate limit | `ForwardedHeaders` solo se acepta desde la IP de Caddy | Prueba de configuración: sin proxy conocido, se ignora `X-Forwarded-For` |
| A7 | **XSS** con textos de preguntas, equipos o integrantes | Interpolación de Angular siempre. **Prohibidos `innerHTML` y `bypassSecurityTrust*`** | Regla de lint en el CI que falla si aparecen |
| A8 | **Comandos duplicados o tardíos** que alteran el marcador | `commandId` idempotente, época del dueño y `turnoId`/`faseId` ([ADR 0010](adr/0010-concurrencia-dueno-epoca-turnoid.md)) | Pruebas de doble envío y de comando obsoleto |
| A9 | **Secretos en el repo** público | `.env.example` sin valores reales; `.env` y la base de datos en `.gitignore`. Desde la F1, secret scanning con push protection | Revisión del PR; check de `.gitignore` |
| A10 | **Cadena de suministro del CI** | Actions fijadas por SHA, `permissions: contents: read`, sin `pull_request_target`, `self-hosted` solo en `publicar.yml` (verificado en CI, ver A13) | Revisión de los workflows |
| A11 | **Escucha del tráfico** en el Wi-Fi (va sin cifrar) | Riesgo aceptado: red con contraseña, solo gente del evento, sin internet | — |
| A12 | **Acceso a `/ops/estado` y `/ops/respaldo`** desde la red del evento | Endpoints protegidos | Prueba: sin credencial devuelven 401/403 |
| A13 | **Pipeline de despliegue comprometido** (PR malicioso, token filtrado, imagen manipulada, ejecución de código en el homelab desde un PR) | **Runner self-hosted endurecido** (decisión del dueño; revoca la regla previa de "nunca runner propio"; repo público). El runner solo hace conexiones salientes, corre como usuario sin privilegios (grupo `docker`), está registrado solo en este repo y **solo `publicar.yml` puede usar `self-hosted`**: el job `Sin runner propio fuera de publicar` de `ci.yml` falla si otro workflow lo menciona. El job `desplegar` corre únicamente tras CI verde en un push a `main` del mismo repo (`workflow_run`) o a mano desde `main`; nunca en `pull_request` ni forks, sin `pull_request_target`, con `permissions: contents: read` y `environment: produccion` **sin secretos**. Se aprueban los workflows de forks (*Require approval for all outside collaborators*). El job lleva el clon al **SHA exacto** que pasó CI, no ejecuta scripts de otra ref y respeta `deploy/.no-actualizar`. **Sin secretos** en el repo ni en Actions: la publicación usa solo `GITHUB_TOKEN` y el paquete es público. `packages: write` solo en el job `publicar`. Actions fijadas por SHA. Antes de cada actualización el homelab respalda y se niega con partidas activas (el job falla visiblemente). Riesgos residuales: quien logre fusionar a `main` despliega a producción (por eso `main` exige PR y CI); el grupo `docker` equivale a root en el host, así que un runner comprometido compromete el homelab (mitigado con los puntos anteriores y actualizando el runner). Pasos en [Operación, Endurecer el runner](11-operacion.md#endurecer-el-runner). Alternativa sin runner: timer de systemd (modelo pull) | Revisión de los workflows; `main` protegida; check `Sin runner propio fuera de publicar`; ajuste de forks en Settings, Actions; runner *Idle* y solo en este repo; probar `docker pull` sin sesión |
| A14 | **Ver o alterar las preguntas** (D-40): el tablero o el presentador leen respuestas por `/api/preguntas`; alguien con la cookie del staff sube un CSV enorme, con fórmulas o inválido; se pierde un banco bueno por un cambio | `/api/preguntas/*` exige el rol **Staff** (`401` sin sesión, `403` con la del presentador) y responde `no-store`. Los POST/PUT/DELETE pasan por la validación de `Origin` (A5). La validación es la del lector del CSV más límites (id 20, categoría 40, pregunta 200, respuesta 80, 500 preguntas, 1 MiB por importación, `413` si pasa). Se escribe con cerrojo, a un temporal que se renombra encima, y **antes de cada cambio se guarda una copia** en `Juego__CarpetaRespaldos` (las últimas 20). Importar ofrece vista previa y no aplica un archivo sin preguntas válidas. Exportar antepone una comilla a las celdas que empiezan con `=`, `+`, `-` o `@` (inyección de fórmulas en Excel). El front muestra los textos con interpolación de Angular (A7) | Pruebas `PreguntasApiTests` (permisos por rol, importación con líneas inválidas) y `BancoDePreguntasTests` (validación, atomicidad, concurrencia, respaldo); e2e-nav-23 |
| A15 | **SSRF y descarga maliciosa por la música a pedido** (D-49): el staff, o alguien con su cookie, hace que el servidor pida una URL interna o baje un archivo enorme o distinto | El servidor solo baja la `url` del `catalogo.json` embebido: el cliente manda un id, nunca una URL, y el id se valida contra el catálogo (tampoco arma rutas de archivo). Solo `https` y solo los hosts `incompetech.com` y `opengameart.org` (constante en código; el catálogo se valida al arrancar y el servidor no arranca si no cumple). Sin redirecciones automáticas: máximo 3, a mano, revalidando https y host en cada salto. La conexión (`ConnectCallback`) resuelve el nombre y **rechaza IPs no públicas** (loopback, redes privadas, link-local, CGNAT, multicast), así que un DNS manipulado no llega a la red interna. Tope de bytes (tamaño del catálogo + 1 %, corta la lectura), plazo total de 3 min, sha256 contra el catálogo (si no coincide se borra el temporal y responde 502), escritura atómica (`.part` + mover) y un cerrojo por pista. Escribe solo en `CarpetaMusica`. Descargar y borrar exigen sesión de Staff; listar y servir el archivo son públicos y no traen nada secreto | Pruebas: host o esquema no permitido en el catálogo o en una redirección, hash distinto, tope de bytes, id desconocido y tabla de IPs privadas (`MusicaTests`); endpoints (`MusicaApiTests`) |

## Riesgos aceptados para Navidad

- Tráfico sin cifrar en la LAN del evento (A11).
- La sesión depende solo de la cookie y el PIN: sin WebCrypto en HTTP (entra en la F1 si hay HTTPS).
- Sin Wake Lock en HTTP: el runbook sube el bloqueo de pantalla de los celulares a 10 min o "nunca".

## Antes del primer evento real (pendiente)

Del plan técnico, sección 10:

- Si fallan 5 PIN, se quema el QR.
- Reemplazar dispositivo solo desde el admin.
- Admin restringido por red, con bloqueo progresivo.
- Botón de pánico.
- STRIDE completo.

## Antes de exponer a internet

> **Evento por internet (posada 24 dic 2026):** se expone con Cloudflare Tunnel, que pone el HTTPS. Pasos, configuración y lista de ensayo en [13-internet-cloudflare.md](13-internet-cloudflare.md). Lo de abajo describe el caso general.

**HTTPS es obligatorio** antes de exponer cualquier servicio a internet (por ejemplo, la encuesta previa). Al activarlo:

- Cookies con `Secure` y prefijo `__Host-`.
- Se habilita WebCrypto (sesión ligada a una clave ECDSA P-256 del dispositivo) y Wake Lock.
- Opción recomendada: dominio real con Let's Encrypt por DNS-01 (DuckDNS o dominio propio), con el DNS local apuntando a la IP de la LAN y la excepción de DNS rebinding. Alternativa: CA interna de Caddy instalada en cada celular.
- Se decide en el ADR 0014 (HTTPS y red del evento).

## Preguntas abiertas

- **¿Dónde ve el staff su PIN?** El plan dice "PIN generado por el admin", pero el admin web queda para después de Navidad. Opciones: registro del contenedor, endpoint `/ops`, o una pantalla de preparación en el celular del staff. Falta decidir.
- **¿Cómo se protegen `/ops/*`?** El plan dice "endpoints protegidos" sin decir con qué (token en `.env`, restricción por red, o ambos).
- **Valores del rate limit del PIN** (intentos y ventana). R-PRE-02 fija 5 fallos para quemar el QR, pero el QR y el emparejamiento son de la F1 (ADR 0013).
- **¿El presentador necesita PIN en Navidad?** La revisión de la especificación lo hacía opcional para el presentador; el plan habla de "PIN por rol".
- Privacidad (cookie anónima, sin guardar la IP, aviso y retención) aplica a la encuesta; confirmar si algo de eso entra en Navidad.
