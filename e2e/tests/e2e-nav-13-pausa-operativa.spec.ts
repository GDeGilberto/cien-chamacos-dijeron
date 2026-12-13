import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';

test.describe('E2E-NAV-13 pausa operativa (R-PAU-01 a 03)', () => {
  test('E2E_NAV_13_pausar_en_un_turno_con_reloj_y_reanudar_vuelve_a_esperar_ya_repeti', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero, presentador } = juego;

    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await staff.tocar('YA REPITIÓ LA PREGUNTA · INICIAR 5 s');
    expect(staff.comun.reloj?.venceEpochMs).not.toBeNull();

    // Pausar con el reloj corriendo: el reloj se congela y el tablero muestra "Pausa".
    await staff.pausar();
    await juego.verificar();
    expect(staff.comun.pausa).toBe('Operativa');
    expect(staff.comun.reloj?.venceEpochMs).toBeNull();
    for (const v of [staff.vigia, tablero.vigia, presentador!.vigia]) expect(v.comun?.pausa).toBe('Operativa');
    await expect(tablero.page.getByText('PAUSA', { exact: true })).toBeVisible();
    await expect(tablero.page.getByText('El árbitro reanudará la partida')).toBeVisible();
    await expect(presentador!.page.getByText('PARTIDA EN PAUSA')).toBeVisible();
    await expect(staff.page.getByRole('dialog', { name: 'PARTIDA EN PAUSA' })).toBeVisible();
    // En pausa no hay botones de juego: solo Reanudar y Terminar (R-PAU-03).
    expect(staff.comandos.filter((c) => !['Reanudar', 'TerminarPartida'].includes(c))).toEqual([]);
    for (const nombre of ['MARCAR X', 'DESHACER', 'YA REPITIÓ LA PREGUNTA · INICIAR 5 s']) {
      await expect(staff.page.getByRole('button', { name: nombre, exact: true })).toHaveCount(0);
    }

    // El reloj no avanza mientras dura la pausa: se vigila que no llegue ningún aviso.
    const hasta = Date.now() + 6_500;
    while (Date.now() < hasta) {
      expect(staff.comun.reloj?.restanteMs).not.toBe(0);
      expect(staff.comun.pausa).toBe('Operativa');
      await staff.page.waitForTimeout(250); // vigilancia de un "no pasa nada"
    }

    // Reanudar: el turno vuelve a esperar "Ya repetí" y no hay reloj (R-PAU-02).
    await staff.reanudar();
    await juego.verificar();
    expect(staff.comun.reloj).toBeNull();
    expect(staff.comun.fase).toBe('Control');
    expect(staff.comandos).toContain('YaRepeti');
    await expect(staff.boton('YA REPITIÓ LA PREGUNTA · INICIAR 5 s')).toBeEnabled();
    await expect(tablero.page.getByText('PAUSA', { exact: true })).toBeHidden();
    expect(staff.comun.banco).toBe(30);
  });

  test('E2E_NAV_13_pausar_en_un_robo_y_reanudar_sigue_con_lo_que_quedaba_con_minimo_5_s', async ({ juego }) => {
    await juego.prepararPartida({ presentador: false });
    await juego.empezar();
    const { staff, tablero } = juego;

    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.marcarX(2);
    await staff.tocar('MARCAR X');
    await staff.esperarFase('Robo');
    await staff.pausar();
    expect(staff.comun.fase).toBe('Robo');
    expect(staff.comun.reloj?.venceEpochMs).toBeNull();
    const congelado = staff.comun.reloj?.restanteMs ?? 0;
    expect(congelado).toBeGreaterThan(0);
    expect(congelado).toBeLessThanOrEqual(10_000);
    await expect(tablero.page.getByText('PAUSA', { exact: true })).toBeVisible();
    expect(staff.comandos.filter((c) => !['Reanudar', 'TerminarPartida'].includes(c))).toEqual([]);

    await staff.reanudar();
    await juego.verificar();
    expect(staff.comun.fase).toBe('Robo');
    const r = staff.comun.reloj!;
    expect(r.tipo).toBe('Robo');
    expect(r.venceEpochMs).not.toBeNull();
    const queda = r.venceEpochMs! - staff.comun.ahoraEpochMs;
    expect(queda).toBeGreaterThanOrEqual(Math.max(5_000, congelado) - 1_500); // mínimo 5 s; no más de lo que quedaba (con holgura de red)
    expect(queda).toBeLessThanOrEqual(Math.max(5_000, congelado) + 500);
    await expect(tablero.page.getByText('PAUSA', { exact: true })).toBeHidden();

    // El robo sigue siendo de una sola respuesta: se resuelve normal.
    await staff.tocar('FALLO');
    await staff.esperarFase('FinRonda');
  });

  test('E2E_NAV_13_el_presentador_y_el_tablero_no_pueden_reanudar', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero, presentador } = juego;
    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await staff.pausar();

    // R-PAU-01: solo el staff quita la pausa. Se prueba con el hub real desde cada contexto.
    const id = staff.comun.partidaId;
    const hubPre = await HubEnPagina.abrir(presentador!.page);
    await hubPre.unirse(id, 'Presentador');
    const r1 = await hubPre.enviar({ tipo: 'Reanudar', commandId: nuevoCommandId(), turnoId: null, payload: {} });
    expect(r1.aceptado).toBe(false);
    expect(r1.rechazo?.codigo).toBe('NoPermitido');
    const hubTab = await HubEnPagina.abrir(tablero.page);
    await hubTab.unirse(id, 'Tablero');
    const r2 = await hubTab.enviar({ tipo: 'Reanudar', commandId: nuevoCommandId(), turnoId: null, payload: {} });
    expect(r2.rechazo?.codigo).toBe('NoPermitido');
    expect(staff.comun.pausa).toBe('Operativa');
    await expect.poll(() => tablero.comun.pausa).toBe('Operativa');
    await hubPre.cerrar();
    await hubTab.cerrar();
  });
});
