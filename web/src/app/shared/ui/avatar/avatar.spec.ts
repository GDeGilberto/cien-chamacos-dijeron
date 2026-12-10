import { TestBed } from '@angular/core/testing';
import { Mascota } from '../mascota';
import { Avatar } from './avatar';
import { AVATAR_ESTADOS, AVATAR_IDS, AvatarEstado, AvatarId, COLOR_CUERPO_DEFECTO } from './avatar-datos';

function pintar(entradas: { avatar?: AvatarId; color?: string; estado?: AvatarEstado; tamano?: number } = {}) {
  const f = TestBed.createComponent(Avatar);
  for (const [k, v] of Object.entries(entradas)) f.componentRef.setInput(k, v);
  f.detectChanges();
  return { f, el: f.nativeElement as HTMLElement };
}

describe('Avatar', () => {
  it('por defecto: chamaco, oro, espera, 320 px y oculto a lectores de pantalla', () => {
    const { el } = pintar();
    const svg = el.querySelector('svg')!;
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('viewBox')).toBe('0 0 320 320');
    expect(svg.getAttribute('width')).toBe('320');
    expect(el.querySelector<SVGPathElement>('.cuerpo')!.style.fill).toBe('rgb(255, 198, 43)');
    expect(COLOR_CUERPO_DEFECTO).toBe('#FFC62B');
    expect(el.querySelector('.adorno')).not.toBeNull(); // pompón del chamaco
  });

  it('dibuja las 8 siluetas en los 9 estados sin error', () => {
    for (const avatar of AVATAR_IDS) {
      for (const estado of AVATAR_ESTADOS) {
        const { el, f } = pintar({ avatar, estado });
        expect(el.querySelector('.cuerpo')!.getAttribute('d'), `${avatar}/${estado}`).toBeTruthy();
        expect(el.querySelectorAll('.ojos path').length).toBe(2);
        expect(el.querySelectorAll('.mejilla').length).toBe(2);
        f.destroy();
      }
    }
  });

  it('solo el chamaco y el arbolito llevan adorno', () => {
    const conAdorno = AVATAR_IDS.filter((avatar) => pintar({ avatar }).el.querySelector('.adorno'));
    expect(conAdorno).toEqual(['chamaco', 'arbolito']);
  });

  it('el color cambia solo el cuerpo', () => {
    const { el: a } = pintar({ color: '#FFC62B', estado: 'feliz' });
    const { el: b } = pintar({ color: '#0E857A', estado: 'feliz' });
    expect(b.querySelector<SVGPathElement>('.cuerpo')!.style.fill).toBe('rgb(14, 133, 122)');
    const resto = (el: HTMLElement) => {
      const c = el.cloneNode(true) as HTMLElement;
      c.querySelector('.cuerpo')!.removeAttribute('style');
      return c.innerHTML.replace(/<!--.*?-->/g, '').replace(/ng-reflect-\S+/g, '');
    };
    expect(resto(a)).toBe(resto(b));
  });

  it('cambiar de estado cambia la cara y la clase del contenedor', () => {
    const { f, el } = pintar({ estado: 'espera' });
    const ojos = () => el.querySelector('.ojos path')!.getAttribute('d');
    const antes = ojos();
    expect(el.classList.contains('e-espera')).toBe(true);
    expect(el.querySelector('.ojos.parpadea')).not.toBeNull();
    f.componentRef.setInput('estado', 'feliz');
    f.detectChanges();
    expect(el.classList.contains('e-feliz')).toBe(true);
    expect(el.classList.contains('e-espera')).toBe(false);
    expect(ojos()).not.toBe(antes);
    expect(el.querySelector('.ojos.parpadea')).toBeNull(); // arcos ^: no parpadean
    expect(el.querySelector('.destello')).not.toBeNull();
  });

  it('extras según el estado: confeti, burbujas, antifaz', () => {
    expect(pintar({ estado: 'celebra' }).el.querySelectorAll('.escena').length).toBe(8);
    expect(pintar({ estado: 'pensando' }).el.querySelectorAll('.escena').length).toBe(3);
    expect(pintar({ estado: 'ladron' }).el.querySelector('.antifaz')).not.toBeNull();
    expect(pintar({ estado: 'espera' }).el.querySelector('.antifaz')).toBeNull();
  });

  it('la cara se escala y coloca para que los ojos (160, 150) caigan en el punto de la silueta', () => {
    const t = pintar({ avatar: 'arbolito' }).el.querySelector('.cara')!.getAttribute('transform');
    expect(t).toBe('translate(35.2 91) scale(0.78)');
  });

  it('el tamaño escala el SVG', () => {
    const svg = pintar({ tamano: 120 }).el.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('120');
    expect(svg.getAttribute('height')).toBe('120');
  });

  it('respeta prefers-reduced-motion: la hoja de estilos apaga animaciones y pose', () => {
    pintar();
    const css = Array.from(document.querySelectorAll('style')).map((s) => s.textContent).join('\n');
    const bloque = css.slice(css.indexOf('prefers-reduced-motion'));
    expect(bloque).toContain('animation: none');
    expect(bloque).toContain('transition: none');
  });
});

describe('Mascota (usa el avatar nuevo)', () => {
  it('dibuja app-avatar «chamaco» en oro y mapea gesto -> estado', () => {
    for (const gesto of ['feliz', 'ay', 'ladron', 'celebra'] as const) {
      const f = TestBed.createComponent(Mascota);
      f.componentRef.setInput('gesto', gesto);
      f.componentRef.setInput('tamano', 150);
      f.detectChanges();
      const av = (f.nativeElement as HTMLElement).querySelector('app-avatar')!;
      expect(av.classList.contains(`e-${gesto}`)).toBe(true);
      expect(av.querySelector('svg')!.getAttribute('width')).toBe('150');
      expect(av.querySelector('.adorno')).not.toBeNull();
    }
  });
});
