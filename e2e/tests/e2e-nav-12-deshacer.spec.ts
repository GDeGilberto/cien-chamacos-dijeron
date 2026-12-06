import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';

test.describe('E2E-NAV-12 deshacer (R-DSH-01 a 04)', () => {
  test('E2E_NAV_12_deshacer_una_respuesta_la_oculta_y_el_tablero_solo_dice_se_deshizo_la_ultima_accion', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero, presentador } = juego;
    const p = juego.pregunta;
    const ponche = p.respuestas[2]; // Ponche 12

    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.revelar(2, ponche.numero);
    expect(staff.comun.banco).toBe(30 + 16 + 12);
    await tablero.verificarReveladas(['Ponche']);

    // Deshacer: PONCHE vuelve a estar oculta, el banco baja y las tres pantallas avisan 3 s sin nombrar la respuesta.
    await staff.tocar('DESHACER');
    await juego.verificar();
    expect(staff.comun.banco).toBe(30 + 16);
    expect(staff.estado.casillas[ponche.numero - 1].revelada).toBe(false);
    expect(tablero.vigia.estado.casillas[ponche.numero - 1].texto).toBeNull();
    // La pantalla del tablero dice solo "Se deshizo la última acción" (R-DSH-04, ADR 0009).
    await expect(tablero.page.getByText('Se deshizo la última acción')).toBeVisible();
    expect(await tablero.contiene('Ponche')).toBe(false);
    for (const a of tablero.vigia.avisos) expect(a.texto).toBe('Se deshizo la última acción');
    expect(tablero.vigia.avisos.length).toBeGreaterThan(0);
    await expect(staff.page.getByText('Se deshizo').first()).toBeVisible();
    await expect(presentador!.page.getByText('Se deshizo').first()).toBeVisible();

    // No se encadena: tras deshacer no hay botón (hace falta una acción nueva) y el servidor lo rechaza (D-10).
    expect(staff.comandos).not.toContain('Deshacer');
    const hub = await HubEnPagina.abrir(staff.page);
    await hub.unirse(staff.comun.partidaId, 'Staff');
    const r = await hub.enviar({ tipo: 'Deshacer', commandId: nuevoCommandId(), turnoId: staff.comun.turnoId, payload: {} });
    expect(r.aceptado).toBe(false);
    expect(r.rechazo?.codigo).toBe('EstadoInvalido');
    await hub.cerrar();
  });

  // HALLAZGO H-03: el letrero "Se deshizo la última acción" no se quita a los 3 s en el tablero: la vista del servidor
  // conserva `aviso` (Anuncio) hasta la siguiente acción y el tablero lo pinta mientras exista.
  test.fixme('E2E_NAV_12_el_aviso_de_deshacer_desaparece_a_los_3_s_en_el_tablero', async ({ juego }) => {
    await juego.prepararPartida({ presentador: false });
    await juego.empezar();
    await juego.marcarPrimero('A');
    await juego.staff.responder(1);
    await juego.staff.esperarFase('Control');
    await juego.revelar(2);
    await juego.staff.tocar('DESHACER');
    await expect(juego.tablero.page.getByText('Se deshizo la última acción')).toBeVisible();
    await expect(juego.tablero.page.getByText('Se deshizo la última acción')).toBeHidden({ timeout: 6_000 });
  });

  test('E2E_NAV_12_deshacer_la_tercera_x_con_el_r10_corriendo_vuelve_a_2_x_sin_robo', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero } = juego;

    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.marcarX(2);
    await staff.tocar('MARCAR X');
    await staff.esperarFase('Robo');
    expect(staff.comun.reloj?.tipo).toBe('Robo');

    await staff.tocar('DESHACER');
    await juego.verificar();
    expect(staff.comun.fase).toBe('Control');
    expect(staff.comun.xs).toBe(2);
    expect(staff.comun.banco).toBe(30);
    expect(staff.comun.a.enControl).toBe(true);
    expect(staff.comun.reloj?.tipo).not.toBe('Robo');
    expect(tablero.comun.fase).toBe('Control');
    await expect(tablero.page.getByText('Se deshizo la última acción')).toBeVisible();

    // El R10 cancelado no hace nada al pasar sus 10 s (R-DSH-03): se vigila hasta que habría vencido.
    const hasta = Date.now() + 11_000;
    while (Date.now() < hasta) {
      expect(staff.comun.fase).toBe('Control');
      expect(staff.comun.xs).toBe(2);
      expect(staff.comun.reloj?.restanteMs ?? -1).not.toBe(0);
      await staff.page.waitForTimeout(250); // vigilancia de un "no pasa nada": no hay evento que esperar
    }
    await expect(staff.page.getByRole('alertdialog')).toHaveCount(0);
    expect(tablero.vigia.vistas.filter((v) => v.payload.comun.fase === 'Robo').length).toBe(1); // solo el robo que se deshizo
  });
});
