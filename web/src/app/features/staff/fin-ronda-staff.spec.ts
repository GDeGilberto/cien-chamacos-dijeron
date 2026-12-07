import { VistaStaff } from '../../core/contratos';
import { ESCENAS } from '../../core/simulador/simulador';
import { TEXTOS } from '../../core/textos';
import { montarPantalla, simuladorEn } from '../../pantallas.testing';
import { PantallaStaff } from './staff';

const t = TEXTOS.staff;
const botones = (el: HTMLElement) => [...el.querySelectorAll('app-fin-ronda-staff app-boton-staff')];
const textoDe = (b: Element) => b.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const tocar = (b: Element) => b.querySelector('button')!.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));

async function enFinDeRonda() {
  const sim = simuladorEn(ESCENAS['fin']); // robo fallado: Tamaleros se llevan 54 (R-ROB-05)
  const m = await montarPantalla(PantallaStaff, sim);
  return { ...m, sim, vista: () => m.conexion.vista<'Staff'>() as VistaStaff };
}

describe('FinRondaStaff (P-STF-12, R-BAN-02)', () => {
  it('muestra "REPARTO HECHO", el banco, el marcador y a quién se le dio, sin pedir confirmación', async () => {
    const { el, sim } = await enFinDeRonda();
    try {
      const texto = el.querySelector('app-fin-ronda-staff')!.textContent!.replace(/\s+/g, ' ');
      expect(texto).toContain(t.repartoHecho);
      expect(texto).toContain('54');
      expect(texto).toContain(t.repartoHechoA(54, 'Los Tamaleros'));
      expect(texto).toContain('Las Pozoleras');
      expect(el.querySelector('[role="alertdialog"]')).toBeNull();
      expect(botones(el).some((b) => textoDe(b).includes(t.siguiente))).toBe(true);
    } finally {
      sim.cerrar();
    }
  });

  it('el aviso "muestra lo que faltó" va en su propia línea, no dentro de la fila de botones (no se encima)', async () => {
    const { el, sim } = await enFinDeRonda();
    try {
      const aviso = el.querySelector('app-fin-ronda-staff .aviso-siguiente');
      expect(aviso).not.toBeNull();
      expect(aviso!.closest('app-pie-staff')).toBeNull();
    } finally {
      sim.cerrar();
    }
  });

  it('CORREGIR pide dos toques y pasa el banco al otro equipo', async () => {
    const { f, el, sim, vista } = await enFinDeRonda();
    try {
      expect(vista().comun.a.puntos).toBe(54);
      const corregir = () => botones(el).find((b) => textoDe(b).includes('CORREGIR') || textoDe(b).includes('TOCA OTRA VEZ'))!;
      expect(textoDe(corregir())).toBe(t.corregirA('POZOLERAS'));

      tocar(corregir());
      f.detectChanges();
      expect(textoDe(corregir())).toBe(t.corregirConfirmar(54, 'POZOLERAS'));
      expect(vista().comun.b.puntos).toBe(0); // sin UI optimista: nada cambió todavía

      tocar(corregir());
      await vi.waitFor(() => {
        f.detectChanges();
        expect(vista().comun.b.puntos).toBe(54);
      });
      expect(vista().comun.a.puntos).toBe(0);
      expect(textoDe(corregir())).toBe(t.corregirA('TAMALEROS')); // se puede volver a corregir
    } finally {
      sim.cerrar();
    }
  });

  it('solo muestra CORREGIR mientras ConfirmarReparto esté en comandosPermitidos', async () => {
    const { f, el, sim, vista } = await enFinDeRonda();
    try {
      expect(vista().comandosPermitidos).toContain('ConfirmarReparto');
      await sim.enviar({
        tipo: 'AjustarMarcador',
        commandId: 'aj1',
        turnoId: sim.estadoActual!.turnoId,
        payload: { equipo: 'B', puntos: 5, motivo: 'prueba' },
      });
      await vi.waitFor(() => {
        f.detectChanges();
        expect(vista().comun.b.puntos).toBe(5);
      });
      expect(botones(el).some((b) => textoDe(b).includes('CORREGIR'))).toBe(vista().comandosPermitidos.includes('ConfirmarReparto'));
    } finally {
      sim.cerrar();
    }
  });

  it('lista lo que faltó con MOSTRAR por casilla; SIGUIENTE espera a que estén todas (R-BAN-03, D-38)', async () => {
    const { f, el, sim, vista } = await enFinDeRonda();
    try {
      const siguiente = () => botones(el).find((b) => textoDe(b) === t.siguiente)!;
      const mostrar = () => botones(el).filter((b) => b.querySelector('button')?.getAttribute('aria-label')?.startsWith('MOSTRAR '));
      const faltantes = vista().restantesPorMostrar.length;
      expect(faltantes).toBeGreaterThan(1);
      expect(el.querySelector('app-fin-ronda-staff')!.textContent).toContain(t.loQueFalto);
      expect(mostrar().length).toBe(faltantes);
      expect(siguiente().querySelector('button')!.disabled).toBe(true);
      expect(el.querySelector('app-fin-ronda-staff')!.textContent).toContain(t.muestraParaSeguir);

      tocar(mostrar()[0]);
      await vi.waitFor(() => {
        f.detectChanges();
        expect(vista().restantesPorMostrar.length).toBe(faltantes - 1);
      });
      expect(mostrar().length).toBe(faltantes - 1);
      expect(el.querySelector('app-fin-ronda-staff')!.textContent).toContain(t.enElTablero);
      expect(siguiente().querySelector('button')!.disabled).toBe(true);

      tocar(botones(el).find((b) => textoDe(b) === t.mostrarTodas)!);
      await vi.waitFor(() => {
        f.detectChanges();
        expect(vista().restantesPorMostrar).toEqual([]);
      });
      expect(mostrar().length).toBe(0);
      expect(botones(el).some((b) => textoDe(b) === t.mostrarTodas)).toBe(false);
      expect(siguiente().querySelector('button')!.disabled).toBe(false);
    } finally {
      sim.cerrar();
    }
  });
});
