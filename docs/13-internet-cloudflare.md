# Jugar por internet con Cloudflare Tunnel

Modo para cuando el evento **no** está en la red del homelab (el caso de la posada del 24 dic 2026). El modo de red local (HTTP, sin internet) sigue igual y es el que describe [11-operacion.md](11-operacion.md). Aquí solo cambia **cómo llegan** los dispositivos al servidor; la arquitectura y el contrato no cambian ([05-arquitectura.md](05-arquitectura.md)).

```
Celulares y tablero ──HTTPS──▶ Cloudflare ──túnel──▶ cloudflared (contenedor) ──HTTP──▶ juego (:8080)
```

Cloudflare termina el HTTPS; el túnel es una conexión **saliente** desde el homelab, así que no se abre ningún puerto del router.

## 1. Túnel

En Cloudflare Zero Trust crea un túnel y un *Public hostname* (por ejemplo `juego.tudominio.com`) cuyo servicio sea el contenedor del juego, `http://juego:8080` si cloudflared comparte red de Docker con él, o `http://<ip-del-homelab>:<JUEGO_PUERTO>` si no. cloudflared se administra como cualquier otro contenedor de ZimaOS (token del túnel en su variable de entorno).

## 2. Configuración del juego (`deploy/.env`)

```
Juego__CookieSegura=true
```

El navegador ve HTTPS, así que la cookie de sesión debe llevar `Secure`. Sin esto el PIN de staff pierde la protección que da el HTTPS.

**IP real del cliente.** El límite de intentos del PIN usa la IP de origen. Detrás del túnel el juego solo ve a cloudflared y lee la real de `X-Forwarded-For`, pero solo si cloudflared viene de una red conocida (A6 en [08-seguridad.md](08-seguridad.md)):

- cloudflared en una red puente de Docker (lo normal): ya está cubierto por `Juego__RedesDeProxy` (por defecto `172.16.0.0/12`). Si entra por el puerto publicado del host también llega desde esa red.
- cloudflared en `network_mode: host` o conectado por la IP de la LAN (`192.168.x.x`): añade esa IP con `Juego__ProxiesConocidos__0=<ip>`.

Comprobación: tras jugar con el PIN mal una vez desde el celular, el límite debe contarse por dispositivo, no bloquear a todos.

## 3. Qué verificar en el ensayo (20 y 21 dic)

Esto **no está probado todavía**; es la lista del ensayo, desde una red distinta a la del homelab (datos móviles o el Wi-Fi de la casa del evento):

- [ ] `https://<tu-host>/salud` responde 200.
- [ ] Staff entra con su PIN y la cookie lleva `Secure` (herramientas del navegador).
- [ ] El tablero se actualiza al instante al tocar en el celular (WebSocket de SignalR a través del túnel). Anota la latencia percibida.
- [ ] Cortar el Wi-Fi del celular 20 s: reconecta y recupera el estado (criterio: menos de 3 s tras volver la red).
- [ ] Una partida completa de punta a punta, con el tablero en el proyector.
- [ ] Música y sonidos: cargan antes de empezar y no se cortan.

## 4. Riesgos y plan B

| Riesgo | Mitigación |
|---|---|
| Se cae internet o la conexión de la casa del homelab | **Plan B:** el mismo contenedor corre en una laptop en el evento, por red local (modo de [11-operacion.md](11-operacion.md)). Ensayarlo antes del 24 |
| Despliegue automático durante el evento | Congelar con `touch deploy/.no-actualizar` el 22 dic |
| Alguien adivina el PIN | Límite de intentos por IP (ya activo); PIN no trivial. Opcional: Cloudflare Access sobre `/staff` |
| Subida lenta de la casa | Los archivos del juego pesan poco; precargar las pistas de música antes de empezar |

## 5. Para quien instale el repo

Nada de esto es obligatorio: en un PC o una red local el juego funciona sin internet y por HTTP, como antes.
