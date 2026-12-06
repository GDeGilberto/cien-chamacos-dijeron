import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';
import { PIN_STAFF } from '../support/rutas';

test.describe('E2E-NAV-01 preparación (R-PRE-03, R-PRG-01, R-PRG-02)', () => {
  test('E2E_NAV_01_el_staff_entra_con_su_pin_crea_la_partida_y_el_tablero_la_presenta', async ({ juego }) => {
    // El tablero abre sin PIN y, sin partida, da la bienvenida.
    const tablero = await juego.abrirTablero();
    await expect(tablero.page.getByText('ESPERANDO AL STAFF')).toBeVisible();

    // Un PIN incorrecto se rechaza y el teclado se limpia; el correcto entra.
    const staff = await juego.abrirStaff(false);
    await staff.page.goto('/staff');
    await staff.teclearPin('0000');
    await expect(staff.page.getByText('PIN INCORRECTO')).toBeVisible();
    await expect(staff.page.getByRole('heading', { name: 'ENTRA CON TU PIN' })).toBeVisible();
    await staff.iniciarSesion(PIN_STAFF);
    await expect(staff.page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();

    // El tablero sigue esperando hasta que haya partida.
    await expect(tablero.page.getByText('ESPERANDO AL STAFF')).toBeVisible();

    // Crear la partida: el tablero la presenta sin que nadie recargue.
    await staff.crearPartida();
    await expect(tablero.page.getByText('¡BIENVENIDOS!')).toBeVisible();
    await expect(tablero.page.getByText('Los Tamaleros', { exact: true })).toBeVisible();
    await expect(tablero.page.getByText('Las Pozoleras', { exact: true })).toBeVisible();
    // El staff ve "lista para empezar" con los equipos.
    await expect(staff.page.getByRole('heading', { name: 'PARTIDA LISTA' })).toBeVisible();
    await expect(staff.boton('EMPEZAR PARTIDA')).toBeEnabled();
    await juego.sincronizar();

    // Sin cookie de staff no se puede crear una partida (REST).
    const r = await tablero.page.request.post('/api/partidas', {
      data: { equipoA: { nombre: 'X', integrantes: ['x'] }, equipoB: { nombre: 'Y', integrantes: ['y'] } },
    });
    expect(r.status()).toBe(401);
  });

  // HALLAZGO H-01: tras el PIN correcto la pantalla se queda en el PIN hasta recargar (navigateByUrl a la misma URL).
  test.fixme('E2E_NAV_01_al_poner_el_pin_correcto_la_pantalla_pasa_sola_a_la_del_staff', async ({ juego }) => {
    const staff = await juego.abrirStaff(false);
    await staff.page.goto('/staff');
    await staff.teclearPin(PIN_STAFF);
    await expect(staff.page.getByRole('heading', { name: 'NUEVA PARTIDA' })).toBeVisible();
  });

  test('E2E_NAV_01_el_presentador_entra_con_su_pin_y_ve_la_partida', async ({ juego }) => {
    const pre = await juego.abrirPresentador();
    await expect(pre.page.getByText('ESPERANDO AL STAFF…')).toBeVisible();
    await juego.abrirStaff();
    await juego.staff.crearPartida();
    await expect.poll(() => pre.vigia.comun?.fase).toBe('Preparando');
  });

  test.describe('con solo 6 preguntas', () => {
    test.use({
      opcionesServidor: {
        csvTexto: [
          'id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,respuesta3,puntos3',
          ...Array.from({ length: 6 }, (_, i) => `Q${i + 1},Cat,Pregunta ${i + 1},Uno ${i + 1},30,Dos ${i + 1},20,Tres ${i + 1},10`),
        ].join('\n'),
      },
    });

    test('E2E_NAV_01_con_6_preguntas_empezar_se_rechaza', async ({ juego }) => {
      await juego.prepararPartida({ presentador: false });
      // El servidor no permite EMPEZAR: el botón ni siquiera aparece en el celular del staff...
      await expect(juego.staff.page.getByRole('heading', { name: 'PARTIDA LISTA' })).toBeVisible();
      expect(juego.staff.comandos).not.toContain('EmpezarPartida');
      await expect(juego.staff.boton('EMPEZAR PARTIDA')).toHaveCount(0);
      // ...y si el comando llega igual, el servidor lo rechaza con PreguntasInsuficientes (R-PRE-03).
      const hub = await HubEnPagina.abrir(juego.staff.page);
      await hub.unirse(juego.staff.comun.partidaId, 'Staff');
      const r = await hub.enviar({ tipo: 'EmpezarPartida', commandId: nuevoCommandId(), turnoId: juego.staff.comun.turnoId, payload: {} });
      expect(r.aceptado).toBe(false);
      expect(r.rechazo?.codigo).toBe('PreguntasInsuficientes');
      // La partida sigue sin empezar en las dos pantallas.
      expect(juego.staff.comun.fase).toBe('Preparando');
      expect(juego.staff.comun.ronda).toBeNull();
      await expect(juego.tablero.page.getByText('¡BIENVENIDOS!')).toBeVisible();
    });
  });
});
