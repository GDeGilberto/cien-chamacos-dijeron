# Requisitos no funcionales

Copia de la tabla del plan técnico. Crece en cada fase del [roadmap](01-roadmap.md).

| Requisito | Meta | Nota |
|---|---|---|
| Latencia | p95 menor a 150 ms en la LAN | Criterio de salida de la F0 |
| Ventana del cara a cara | 150 ms configurables | **Sin uso en Navidad** (D19): el staff marca quién fue primero y no hay pantalla de empate. Vuelve si se conectan teclado o botones USB ([ADR 0012](adr/0012-fuente-del-cara-a-cara.md)) |
| Reconexión | Menos de 3 s | Prueba: staff sin Wi-Fi 20 s |
| Recuperación tras reinicio | Menos de 10 s | Vuelve en pausa recuperada (R-PAU-05) |
| RAM | Menos de 512 MB | Homelab Intel i5 de 8.ª gen, imágenes amd64 |
| Animaciones del tablero | 60 fps | Solo `transform` y `opacity`; respetar `prefers-reduced-motion` |
| Dispositivos | iOS 17 o más, Android 10 o más, Chromium en el tablero | Tablero: PC Windows con Chrome o Edge en kiosco |
| Legibilidad | Contraste AA. Mínimos: 28 px en el tablero, 16 px en el celular, 48 px en los botones | — |
| Conexión | Funciona sin internet | Red del router de pruebas, servidor en el homelab, HTTP |

Ver también: [seguridad](08-seguridad.md) y [pruebas](10-pruebas.md).
