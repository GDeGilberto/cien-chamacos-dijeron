/**
 * Términos de uso y aviso de privacidad que se aceptan al crear la cuenta.
 * BORRADOR: sale de la nota del vault «Cien Chamacos Dijeron - terminos y aviso de privacidad (para leer)».
 * Lo que está entre [corchetes] lo decide el dueño; antes de abrir el juego al público lo revisa una persona abogada.
 * Si el texto cambia, se sube `VERSION_DE_TERMINOS` aquí y en el servidor (`ServicioDeCuentas.VersionDeTerminos`).
 */
export const VERSION_DE_TERMINOS = '2026-12-17';

export interface SeccionLegal {
  readonly titulo: string;
  readonly texto: string;
}

export const TERMINOS: readonly SeccionLegal[] = [
  { titulo: 'Qué es', texto: 'Un juego de preguntas y respuestas para jugar en grupo. Se ofrece gratis y tal como está, sin garantía de que esté siempre disponible.' },
  { titulo: 'Quién puede organizar', texto: 'Para crear una cuenta y organizar una partida debes ser mayor de edad. Quien solo juega, entrando con un código, no necesita cuenta.' },
  { titulo: 'Tu cuenta', texto: 'Es personal. Guarda tu contraseña y no la compartas. Eres responsable de lo que se haga con tu cuenta. Si crees que alguien más entró, cambia tu contraseña desde «Olvidé mi contraseña».' },
  { titulo: 'Tu sala y los códigos', texto: 'Cada cuenta tiene una sala. Quien tenga un código puede entrar a tu juego con el rol de ese código; compártelos solo con quien quieras que participe. Tú puedes cambiarlos cuando quieras.' },
  { titulo: 'Un solo árbitro, presentador y pantalla', texto: 'En cada sala hay un árbitro, un presentador y una pantalla grande a la vez. Si alguien más intenta entrar a un rol ocupado, quien lo tiene recibe un aviso y decide.' },
  { titulo: 'Lo que escribes', texto: 'Eres responsable de los nombres, preguntas y respuestas que captures. No se permite contenido ofensivo, discriminatorio, sexual ni que identifique a otras personas sin su permiso, ni material que infrinja derechos de autor o marcas.' },
  { titulo: 'Uso correcto', texto: 'No intentes romper, saturar ni automatizar el servicio, ni entrar a salas ajenas.' },
  { titulo: 'Cerrar o bloquear', texto: 'Podemos cerrar partidas o cuentas, o bloquear el acceso, a quien abuse del servicio.' },
  { titulo: 'Código y música', texto: 'El código del juego es abierto, con licencia MIT. La música y los recursos de terceros pertenecen a sus autores y conservan su licencia; los créditos están en la pantalla «Créditos».' },
  { titulo: 'Borrado', texto: 'Las partidas pueden borrarse pasados [30 días] sin actividad. No uses el juego para guardar información importante.' },
  { titulo: 'Cambios', texto: 'Podemos cambiar estos términos. Si el cambio es importante, te lo diremos al entrar y te pediremos aceptarlo otra vez.' },
  { titulo: 'Contacto', texto: '[correo de contacto]' },
];

export const PRIVACIDAD: readonly SeccionLegal[] = [
  { titulo: 'Responsable', texto: '[nombre y domicilio]. Contacto para dudas y derechos: [correo de contacto].' },
  { titulo: 'Qué datos guardamos', texto: 'Si creas una cuenta: tu nombre (puede ser un apodo), tu correo, tu contraseña guardada de forma protegida (no la podemos leer), la fecha y la versión de estos textos que aceptaste, y un código de 6 números temporal para confirmar tu correo. Cuando organizas y juegas: los nombres de equipos e integrantes, las preguntas que cargues, el avance de la partida y tu sala con sus códigos. Para proteger el servicio: tu dirección IP, solo para limitar intentos abusivos. En tu navegador: una cookie de sesión y preferencias como el sonido. No usamos cookies de publicidad ni analítica de terceros. No pedimos datos sensibles; usa apodos.' },
  { titulo: 'Para qué los usamos', texto: 'Para crear y proteger tu cuenta, mostrar la partida en las pantallas, guardarla si algo falla, mandarte los correos del servicio (código de confirmación y de recuperar tu contraseña) y proteger el servicio contra abusos. No mandamos publicidad. No vendemos tus datos.' },
  { titulo: 'Con quién los compartimos', texto: 'Con Brevo, que envía los correos del juego, y con Cloudflare, que conecta y protege el acceso al servidor. Con autoridades, solo si una ley o una orden lo exige.' },
  { titulo: 'Cuánto tiempo', texto: 'Partidas: [30 días] después de su última actividad. Cuenta: mientras la uses; si pasan [12 meses] sin entrar, la borramos después de avisarte. Los códigos de confirmación duran pocos minutos. Puedes pedir que borremos tu cuenta cuando quieras.' },
  { titulo: 'Tus derechos', texto: 'Puedes acceder a tus datos, corregirlos, cancelarlos y oponerte a su uso. Escribe a [correo de contacto] desde el correo de tu cuenta, diciendo qué quieres.' },
  { titulo: 'Menores de edad', texto: 'El juego está pensado para que una persona adulta organice. No creamos cuentas a propósito a menores de edad.' },
  { titulo: 'Cambios', texto: 'Los publicamos en esta misma página, con la fecha. Si el cambio es importante, te avisaremos al entrar.' },
];
