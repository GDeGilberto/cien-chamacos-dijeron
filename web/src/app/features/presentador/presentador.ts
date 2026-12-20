import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ConexionJuego } from '../../core/conexion-juego';
import { VistaPresentador } from '../../core/contratos';
import { PROVEEDORES_CONEXION } from '../../core/proveedores';
import { SeguidorDePartida } from '../../core/seguidor-de-partida';
import { TEXTOS } from '../../core/textos';
import { vigilarPermiso } from '../../core/vigilar-permiso';
import { BotonNoMolestar } from './boton-no-molestar';
import { CuentaNoMolestar } from '../../shared/ui/cuenta-no-molestar';
import { Aviso } from '../../shared/ui/aviso';
import { Casilla } from '../../shared/ui/casilla';
import { etiquetaDeCiclo, Intentos } from '../../shared/ui/intentos';
import { ContadorX } from '../../shared/ui/contador-x';
import { Marcador } from '../../shared/ui/marcador';
import { PildoraRonda } from '../../shared/ui/pildora-ronda';
import { Reloj } from '../../shared/ui/reloj';
import { Salir } from '../../shared/ui/salir';
import { EntradaDeCelular } from '../../shared/ui/entrada-de-celular';

/**
 * `/presentador`: celular con el guion "Di esto" (P-PRE-01 a 18). Solo lectura en Navidad:
 * los botones del Figma (YA REPETÍ, INICIAR ROBO…) no se muestran porque el presentador no manda comandos.
 */
@Component({
  selector: 'app-presentador',
  imports: [EntradaDeCelular, Aviso, BotonNoMolestar, CuentaNoMolestar, Casilla, ContadorX, Intentos, Marcador, PildoraRonda, Reloj, Salir],
  providers: [PROVEEDORES_CONEXION, SeguidorDePartida],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'presentador' },
  templateUrl: './presentador.html',
  styleUrl: './presentador.scss',
})
export class PantallaPresentador implements OnInit {
  protected readonly conexion = inject(ConexionJuego);
  private readonly seguidor = inject(SeguidorDePartida);
  private readonly ruta = inject(ActivatedRoute);
  protected readonly t = TEXTOS.presentador;
  protected readonly tc = TEXTOS.conexion;
  protected readonly tg = TEXTOS;
  protected readonly pestana = signal<'pregunta' | 'lista'>('pregunta');

  protected readonly vista = computed(() => this.conexion.vista<'Presentador'>() as VistaPresentador | null);
  protected readonly comun = computed(() => this.vista()?.comun ?? null);
  protected readonly sinPartida = computed(() => this.seguidor.partidaId() === '');
  protected readonly reveladas = computed(() => this.vista()?.casillas.filter((c) => c.revelada).length ?? 0);
  protected readonly total = computed(() => this.vista()?.casillas.length ?? 0);
  protected readonly enJuego = computed(() => {
    const f = this.comun()?.fase;
    return f === 'CaraACara' || f === 'Control' || f === 'Robo' || f === 'FinRonda' || f === 'Desempate';
  });
  protected readonly responden = computed(() => {
    const c = this.comun();
    if (!c) return null;
    if (c.fase === 'Control') return this.t.responden((c.a.enControl ? c.a : c.b).nombre.toUpperCase());
    if (c.fase === 'Robo') return this.t.roban((c.a.enControl ? c.b : c.a).nombre.toUpperCase());
    return null;
  });
  protected readonly ciclo = computed(() => etiquetaDeCiclo(this.comun()));
  protected readonly enCara = computed(() => {
    const f = this.comun()?.fase;
    return f === 'CaraACara' || f === 'Desempate';
  });
  protected readonly bancoBase = computed(() => {
    const c = this.comun();
    return c ? Math.round(c.banco / (c.ronda?.multiplicador ?? 1)) : 0;
  });

  constructor() {
    vigilarPermiso('Presentador');
  }

  ngOnInit(): void {
    this.seguidor.iniciar('Presentador', this.ruta.snapshot.queryParamMap.get('partida'));
  }
}
