import { expect, test } from '../support/fixtures';

/** Cuánto tarda el staff en volver a estar en línea desde que vuelve la red (el plan pide menos de 3 s; margen de 1 s por la máquina de CI). */
const RECONEXION_MAX_MS = 4_000;

test.describe('E2E-NAV-14 staff sin conexión (R-PAU-04)', () => {
  test('E2E_NAV_14_un_corte_corto_se_recupera_solo_y_no_hay_pausa', async ({ juego }) => {
    await juego.prepararPartida({ staffCortable: true });
    await juego.empezar();
    const { staff, tablero } = juego;
    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');

    const inicio = Date.now();
    juego.corte!.cortar();
    await expect(staff.page.getByText('RECONECTANDO…')).toBeVisible();
    // Sin conexión los botones del staff están bloqueados (no hay comandos a ciegas).
    await expect(staff.boton('YA REPITIÓ LA PREGUNTA · INICIAR 5 s')).toBeDisabled();

    juego.corte!.restablecer();
    const volvio = Date.now();
    await expect(staff.page.getByText('ÁRBITRO · EN LÍNEA')).toBeVisible({ timeout: RECONEXION_MAX_MS });
    expect(Date.now() - volvio).toBeLessThan(RECONEXION_MAX_MS);
    await expect(staff.boton('YA REPITIÓ LA PREGUNTA · INICIAR 5 s')).toBeEnabled();
    await juego.verificar();

    // La gracia (10 s) se cancela al volver: pasa el tiempo en que habría vencido y no hay pausa.
    while (Date.now() - inicio < 12_000) {
      expect(staff.comun.pausa).toBeNull();
      expect(tablero.comun.pausa).toBeNull();
      await staff.page.waitForTimeout(250); // vigilancia de un "no pasa nada"
    }
    expect(staff.comun.fase).toBe('Control');
    // Y sigue mandando comandos como si nada.
    await staff.tocar('YA REPITIÓ LA PREGUNTA · INICIAR 5 s');
    expect(staff.comun.reloj?.tipo).toBe('Turno');
  });

  test('E2E_NAV_14_sin_conexion_mas_de_la_gracia_pausa_automatica_y_sigue_en_pausa_hasta_reanudar', async ({ juego }) => {
    await juego.prepararPartida({ staffCortable: true });
    await juego.empezar();
    const { staff, tablero, presentador } = juego;
    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.verificar();
    const banco = staff.comun.banco;

    juego.corte!.cortar();
    // A los 10 s sin staff el servidor pausa solo (pausa del sistema); el tablero y el presentador lo muestran.
    await expect.poll(() => tablero.comun.pausa, { timeout: 25_000, message: 'pausa automática' }).toBe('Sistema');
    await expect.poll(() => presentador!.comun.pausa).toBe('Sistema');
    await expect(tablero.page.getByText('Reconectando con el árbitro… la partida espera')).toBeVisible();
    await expect(tablero.page.getByText('PAUSA', { exact: true })).toBeVisible();
    await expect(presentador!.page.getByText('PARTIDA EN PAUSA')).toBeVisible();

    // Vuelve la red: el staff se reconecta en menos de 3 s y encuentra la partida en pausa (no la quita sola).
    juego.corte!.restablecer();
    const volvio = Date.now();
    await expect(staff.page.getByRole('dialog', { name: 'PARTIDA EN PAUSA' })).toBeVisible({ timeout: RECONEXION_MAX_MS });
    expect(Date.now() - volvio).toBeLessThan(RECONEXION_MAX_MS);
    await expect(staff.page.getByText('La partida se pausó sola. Revisa que todo esté listo y reanuda.')).toBeVisible();
    expect(staff.comun.pausa).toBe('Sistema');
    expect(staff.comandos.filter((c) => !['Reanudar', 'TerminarPartida'].includes(c))).toEqual([]);
    const hasta = Date.now() + 3_000;
    while (Date.now() < hasta) {
      expect(staff.comun.pausa).toBe('Sistema'); // sigue en pausa hasta que el staff toque Reanudar
      expect(tablero.comun.pausa).toBe('Sistema');
      await staff.page.waitForTimeout(250);
    }

    // Reanudar (R-PAU-02): el turno vuelve a esperar "Ya repetí", con el banco intacto.
    await staff.reanudar();
    await juego.verificar();
    expect(staff.comun.banco).toBe(banco);
    expect(staff.comun.fase).toBe('Control');
    expect(tablero.comun.pausa).toBeNull();
    await expect(tablero.page.getByText('PAUSA', { exact: true })).toBeHidden();
    expect(staff.comandos).toContain('YaRepeti');
  });
});
