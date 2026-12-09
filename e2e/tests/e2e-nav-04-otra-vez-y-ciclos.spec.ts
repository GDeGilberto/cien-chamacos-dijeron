import { expect, test } from '../support/fixtures';
import { fallanLosDos, muerteSubitaSinAcierto } from '../support/rondas';

test.describe('E2E-NAV-04 "Otra vez" y muerte súbita (R-CAC-02, R-CAC-11, R-CAC-13, R-CAC-14)', () => {
  test('E2E_NAV_04_otra_vez_y_si_fallan_los_dos_entra_la_muerte_subita_con_la_misma_pregunta', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero, presentador } = juego;
    const p = juego.pregunta;

    // "Otra vez · no se vio quién": misma pregunta, misma pareja, sin banco ni reloj (R-CAC-02).
    expect(staff.comun.a.jugadorEnTurno).toBe('Luis');
    expect(staff.comun.b.jugadorEnTurno).toBe('Carmen');
    await staff.tocar('OTRA VEZ · NO SE VIO QUIÉN');
    await juego.verificar();
    expect(staff.comun.fase).toBe('CaraACara');
    expect(staff.comun.banco).toBe(0);
    expect(staff.comun.reloj).toBeNull();
    expect(staff.comun.a.jugadorEnTurno).toBe('Luis');
    expect(juego.pregunta.id).toBe(p.id);
    // El tablero lo anuncia como "¡Otra vez!".
    await expect.poll(() => tablero.vigia.estado.aviso ?? '').toMatch(/otra vez/i);
    expect(await tablero.contiene(p.texto)).toBe(false); // la pregunta sigue oculta

    // Reiniciar botones (mantén pulsado) tras marcar a A por error (R-CAC-11): vuelve a esperar el botón.
    await juego.marcarPrimero('A');
    expect(staff.comun.reloj?.tipo).toBe('CaraACara');
    await staff.mantener('MANTÉN PULSADO: REINICIAR');
    await juego.verificar();
    expect(staff.comun.primeroEnCara).toBeNull();
    expect(staff.comun.reloj).toBeNull();

    // Fallan los dos: A "No está" y B "No está" -> muerte súbita, misma pregunta y misma pareja (R-CAC-13).
    await juego.marcarPrimero('A');
    await staff.tocar('NO ESTÁ');
    await juego.verificar();
    expect(staff.comun.fase).toBe('CaraACara');
    expect(staff.comun.xs).toBe(0);
    expect(staff.comun.muerteSubita).toBeNull();
    await staff.tocar('NO ESTÁ');
    await expect.poll(() => staff.comun.muerteSubita?.habla).toBe('A'); // vuelve a hablar quien ganó el botón
    await juego.verificar();
    expect(staff.comun.fase).toBe('CaraACara');
    expect(staff.comun.banco).toBe(0);
    expect(staff.comun.xs).toBe(0);
    expect(staff.comun.muerteSubita?.deCiclos).toBeNull(); // sin cambio de pregunta no hay límite que contar
    expect(staff.comun.a.jugadorEnTurno).toBe('Luis'); // la pareja no rota hasta que alguien acierte
    expect(staff.comun.b.jugadorEnTurno).toBe('Carmen');
    expect(juego.pregunta.id).toBe(p.id);
    expect(staff.comandos).toContain('ResponderCara');
    expect(staff.comandos).not.toContain('OtraVez');
    expect(staff.comandos).not.toContain('RepetidaCara');

    // Las pantallas lo dicen: el tablero «MUERTE SÚBITA» y quién responde; ninguna cuenta ciclos.
    await expect(staff.page.getByRole('heading', { name: 'MUERTE SÚBITA' })).toBeVisible();
    await expect(tablero.page.getByText('MUERTE SÚBITA', { exact: false }).first()).toBeVisible();
    await expect(tablero.page.getByText(/RESPONDE LUIS/)).toBeVisible();
    for (const pantalla of [staff, tablero, presentador!]) await expect(pantalla.page.getByText(/CICLO \d/)).toHaveCount(0);
  });

  test('E2E_NAV_04_la_muerte_subita_alterna_y_el_primero_en_acertar_se_lleva_el_control', async ({ juego }) => {
    await juego.prepararPartida();
    await juego.empezar();
    const { staff, tablero } = juego;
    const p = juego.pregunta;
    await fallanLosDos(juego); // A fue primero: entra la muerte súbita y habla A otra vez
    expect(staff.comun.muerteSubita?.habla).toBe('A');

    await staff.tocar('NO ESTÁ');
    await expect.poll(() => staff.comun.muerteSubita?.habla).toBe('B');
    await expect(tablero.page.getByText(/RESPONDE CARMEN/)).toBeVisible();
    await staff.tocar('NO ESTÁ');
    await expect.poll(() => staff.comun.muerteSubita?.habla).toBe('A');
    await staff.tocar('NO ESTÁ');
    await expect.poll(() => staff.comun.muerteSubita?.habla).toBe('B');
    expect(staff.comun.xs).toBe(0); // fallar aquí no marca X
    expect(juego.pregunta.id).toBe(p.id); // sigue la misma pregunta, sin límite

    await staff.responder(2); // B acierta
    await staff.esperarFase('Control');
    await juego.verificar();
    expect(staff.comun.b.enControl).toBe(true);
    expect(staff.comun.muerteSubita).toBeNull();
    expect(staff.comun.banco).toBe(p.respuestas.find((r) => r.numero === 2)!.puntos);
    expect(tablero.vigia.fugas).toEqual([]);
  });

  test('E2E_NAV_04_con_ciclos_configurados_la_muerte_subita_cambia_la_pregunta_por_el_reemplazo', async ({ juego }) => {
    await juego.prepararPartida({ ciclosMuerteSubita: 1 });
    await juego.empezar();
    const { staff } = juego;
    const primera = juego.pregunta;
    await fallanLosDos(juego);
    expect(staff.comun.muerteSubita).toMatchObject({ habla: 'A', ciclo: 1, deCiclos: 1 });
    await expect(staff.page.getByText('CICLO 1 DE 1', { exact: true })).toBeVisible();
    expect(juego.pregunta.id).toBe(primera.id);

    await staff.tocar('NO ESTÁ');
    await staff.tocar('NO ESTÁ'); // completa el ciclo 1: toca cambiar
    await expect.poll(() => staff.estado.casillas.map((c) => c.texto).join('|')).not.toBe(primera.respuestas.map((r) => r.texto).join('|'));
    await juego.verificar();
    expect(juego.pregunta.id).toBe('P05'); // la primera de reemplazo (D-14)
    expect(staff.comun.fase).toBe('CaraACara');
    expect(staff.comun.muerteSubita).toBeNull();
    expect(staff.comun.banco).toBe(0);
    expect(staff.comandos).toContain('MarcarPrimero'); // botones nuevos
    expect(staff.comun.a.jugadorEnTurno).toBe('Ana'); // la pareja rotó (se jugó un ciclo completo)
    expect(staff.comun.b.jugadorEnTurno).toBe('Diana');
  });
});
