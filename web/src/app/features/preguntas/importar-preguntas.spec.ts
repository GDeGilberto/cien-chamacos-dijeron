import { TestBed } from '@angular/core/testing';
import { API_JUEGO } from '../../core/api-juego';
import { ResultadoImportacion } from '../../core/preguntas';
import { ApiSimulada } from '../../core/simulador/api-simulada';
import { SimuladorJuego } from '../../core/simulador/simulador';
import { TEXTOS } from '../../core/textos';
import { ImportarPreguntas } from './importar-preguntas';

const t = TEXTOS.preguntas;
const CSV = [
  'id,categoria,pregunta,respuesta1,puntos1,respuesta2,puntos2,respuesta3,puntos3',
  'N1,Cat,Buena,A,3,B,2,C,1',
  'N2,Cat,Mala con puntos iguales,A,3,B,3,C,1',
  'N3,Cat,"Con coma, y comillas ""dobles""",A,3,B,2,C,1',
].join('\n');

async function montar() {
  const sim = new SimuladorJuego();
  const api = new ApiSimulada(sim);
  TestBed.configureTestingModule({ imports: [ImportarPreguntas], providers: [{ provide: API_JUEGO, useValue: api }] });
  const f = TestBed.createComponent(ImportarPreguntas);
  const importadas: ResultadoImportacion[] = [];
  f.componentInstance.importada.subscribe((r) => importadas.push(r));
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const elegir = async (contenido: string, nombre = 'preguntas.csv') => {
    const entrada = el.querySelector<HTMLInputElement>('#imp-archivo')!;
    const archivo = new File([contenido], nombre, { type: 'text/csv' });
    Object.defineProperty(entrada, 'files', { value: [archivo], configurable: true });
    entrada.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('[data-testid="previa"]')).not.toBeNull();
    });
  };
  const confirmar = () =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === t.confirmarImportar)!;
  return { f, el, api, sim, elegir, confirmar, importadas };
}

describe('ImportarPreguntas', () => {
  it('muestra la vista previa con válidas, inválidas y el motivo por línea sin cambiar nada', async () => {
    const { el, elegir, api } = await montar();
    await elegir(CSV);
    expect(el.querySelector('[data-testid="validas"]')!.textContent).toContain('2 preguntas válidas');
    expect(el.querySelector('[data-testid="invalidas"]')!.textContent).toContain('1 línea inválida');
    expect(el.querySelector('.errores')!.textContent).toContain('Línea 3');
    expect(el.querySelector('.errores')!.textContent).toContain('no pueden repetirse');
    expect((await api.preguntas()).total).toBe(8); // solo vista previa
  });

  it('al confirmar importa las válidas y avisa', async () => {
    const { f, elegir, confirmar, importadas, api } = await montar();
    await elegir(CSV);
    confirmar().dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
    await vi.waitFor(() => expect(importadas).toHaveLength(1));
    expect(importadas[0].aplicado).toBe(true);
    const lista = await api.preguntas();
    expect(lista.total).toBe(10);
    expect(lista.preguntas.find((p) => p.id === 'N3')!.pregunta).toBe('Con coma, y comillas "dobles"');
    f.detectChanges();
  });

  it('el modo reemplazar cambia el resultado previsto y avisa de que quedan menos de 8', async () => {
    const { f, el, elegir } = await montar();
    await elegir(CSV);
    el.querySelector<HTMLInputElement>('input[value="reemplazar"]')!.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('[data-testid="previa"]')!.textContent).toContain('el banco quedaría con 2');
    });
    expect(el.querySelector('[role="status"]')!.textContent).toContain('al menos 8');
  });

  it('un archivo sin ninguna pregunta válida no se puede confirmar', async () => {
    const { elegir, confirmar } = await montar();
    await elegir('basura\nmás basura');
    expect(confirmar().disabled).toBe(true);
  });
});
