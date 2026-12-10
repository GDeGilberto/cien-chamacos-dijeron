import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_MUSICA } from '../../core/musica';
import { MusicaSimulada } from '../../core/simulador/musica-simulada';
import { TEXTOS } from '../../core/textos';
import { PantallaCreditos } from './creditos';

describe('PantallaCreditos', () => {
  it('lista solo las pistas del servidor, con licencia, página de la obra y atribución', async () => {
    TestBed.configureTestingModule({ imports: [PantallaCreditos], providers: [provideRouter([]), { provide: API_MUSICA, useValue: new MusicaSimulada({ listarMs: 0 }) }] });
    const f = TestBed.createComponent(PantallaCreditos);
    f.detectChanges();
    await f.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain(TEXTOS.musica.creditosIntro);
    const titulos = [...el.querySelectorAll('li h2')].map((h) => h.textContent);
    expect(titulos).toEqual(['Deck the Halls', 'Cumbia de oficina', 'Jingle Bells (piano)']);
    const primera = el.querySelector('li')!;
    expect(primera.textContent).toContain(TEXTOS.musica.versionOpus);
    const enlaces = [...el.querySelectorAll('li:nth-child(2) a')].map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['https://creativecommons.org/licenses/by/4.0/', 'https://incompetech.com/music/royalty-free/']);
    expect(el.querySelector('li:nth-child(2)')!.textContent).toContain('Kevin MacLeod, con licencia CC BY 4.0');
  });

  it('si el catálogo no carga lo dice', async () => {
    TestBed.configureTestingModule({
      imports: [PantallaCreditos],
      providers: [provideRouter([]), { provide: API_MUSICA, useValue: { listar: async () => Promise.reject(new Error('x')), descargar: async () => null, borrar: async () => undefined } }],
    });
    const f = TestBed.createComponent(PantallaCreditos);
    f.detectChanges();
    await f.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[role="alert"]')!.textContent).toContain(TEXTOS.musica.errorCatalogo);
  });
});
