import { expect, test } from '../support/fixtures';
import { HubEnPagina, nuevoCommandId } from '../support/hub';

test.describe('E2E-NAV-18 terminar partida (R-FIN-02)', () => {
  test('E2E_NAV_18_terminar_a_la_mitad_queda_abandonada_con_el_marcador_guardado_y_sin_ganador', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero, presentador } = juego;

    // Ronda 1 completa (A se lleva 80) y ronda 2 abierta con el cara a cara en juego.
    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await juego.revelar(2, 3, 4, 5, 6);
    await staff.esperarFase('FinRonda');
    await juego.confirmarReparto('A');
    await staff.tocar('SIGUIENTE');
    await staff.esperarFase('CaraACara');
    await juego.verificar();
    await juego.marcarPrimero('B'); // hay un R5 corriendo cuando se termina
    expect(staff.comun.reloj?.venceEpochMs).not.toBeNull();
    expect([staff.comun.a.puntos, staff.comun.b.puntos]).toEqual([80, 0]);

    // Terminar partida pide mantener pulsado (no se hace por un toque accidental).
    await staff.masAcciones();
    await staff.tocarLocal('Terminar partida');
    await expect(staff.page.getByRole('heading', { name: '¿TERMINAR LA PARTIDA?' })).toBeVisible();
    await expect(staff.page.getByText('Se guarda el marcador actual. No se puede deshacer.')).toBeVisible();
    await staff.mantener('MANTÉN PULSADO: TERMINAR');
    await staff.esperarFase('Abandonada');
    await juego.sincronizar();

    // Estado "Abandonada": marcador guardado, sin ganador, sin reloj, en las tres pantallas.
    for (const v of [staff.vigia, tablero.vigia, presentador!.vigia]) {
      expect(v.comun?.fase).toBe('Abandonada');
      expect(v.comun?.ganador).toBeNull();
      expect([v.comun?.a.puntos, v.comun?.b.puntos]).toEqual([80, 0]);
      expect(v.comun?.reloj).toBeNull();
    }
    await expect(staff.page.getByRole('heading', { name: 'PARTIDA TERMINADA' })).toBeVisible();
    await expect(staff.page.getByText('Se terminó a la mitad. Queda fuera del ranking.')).toBeVisible();
    await expect(tablero.page.getByText('PARTIDA TERMINADA', { exact: true })).toBeVisible();
    await expect(tablero.page.getByText('Gracias por jugar')).toBeVisible();
    await expect(tablero.page.getByText('¡TENEMOS GANADORES!')).toHaveCount(0);

    // Cualquier comando posterior es EstadoInvalido (una partida terminada ya no acepta comandos).
    const hub = await HubEnPagina.abrir(staff.page);
    await hub.unirse(staff.comun.partidaId, 'Staff');
    const r = await hub.enviar({ tipo: 'MarcarX', commandId: nuevoCommandId(), turnoId: staff.comun.turnoId, payload: {} });
    expect(r.aceptado).toBe(false);
    expect(r.rechazo?.codigo).toBe('EstadoInvalido');
    await hub.cerrar();

    // Ya no hay partida activa: un tablero nuevo no encuentra ninguna.
    expect((await tablero.page.request.get('/api/partida/actual')).status()).toBe(404);
    await expect(tablero.page.locator('.marcador .equipo.a .cifra')).toHaveText('80');
  });

  test('E2E_NAV_18_terminar_tambien_se_puede_desde_una_pausa', async ({ juego }) => {
    await juego.prepararPartida({ presentador: false });
    await juego.empezar();
    const { staff, tablero } = juego;
    await juego.marcarPrimero('A');
    await staff.responder(1);
    await staff.esperarFase('Control');
    await staff.pausar();
    expect(staff.comun.pausa).toBe('Operativa');

    // Desde el diálogo de pausa: Más acciones -> Terminar partida.
    await staff.tocarLocal('MÁS ACCIONES');
    await expect(staff.page.getByRole('dialog', { name: 'MÁS ACCIONES' })).toBeVisible();
    expect(staff.comandos).toContain('TerminarPartida');
    await staff.tocarLocal('Terminar partida');
    await staff.mantener('MANTÉN PULSADO: TERMINAR');
    await staff.esperarFase('Abandonada');
    await juego.sincronizar();
    expect(staff.comun.pausa).toBeNull();
    expect(staff.comun.ganador).toBeNull();
    expect(staff.comun.banco).toBe(30);
    await expect(tablero.page.getByText('PARTIDA TERMINADA', { exact: true })).toBeVisible();
    await expect(staff.page.getByRole('heading', { name: 'PARTIDA TERMINADA' })).toBeVisible();
  });
});
