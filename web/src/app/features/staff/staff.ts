import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Sesion } from '../../core/api-juego';
import { ConexionJuego, DURACION_AVISO_MS } from '../../core/conexion-juego';
import { PROVEEDORES_CONEXION } from '../../core/proveedores';
import { SeguidorDePartida } from '../../core/seguidor-de-partida';
import { TEXTOS } from '../../core/textos';
import { vigilarPermiso } from '../../core/vigilar-permiso';
import { Aviso } from '../../shared/ui/aviso';
import { BotonStaff } from '../../shared/ui/boton-staff';
import { Dialogo } from '../../shared/ui/dialogo';
import { PildoraRonda } from '../../shared/ui/pildora-ronda';
import { Salir } from '../../shared/ui/salir';
import { EntradaDeCelular } from '../../shared/ui/entrada-de-celular';
import { AccionesStaff } from './acciones-staff';
import { CaraStaff } from './cara-staff';
import { CrearPartida } from './crear-partida';
import { EstadoPantalla } from './estado-pantalla';
import { FinRondaStaff } from './fin-ronda-staff';
import { FinalStaff } from './final-staff';
import { HojaAcciones } from './hoja-acciones';
import { Invitar } from './invitar';
import { CuentaNoMolestar } from '../../shared/ui/cuenta-no-molestar';
import { MenuAdmin } from './menu-admin';
import { PieStaff } from './pie-staff';
import { RondaStaff } from './ronda-staff';

export type PantallaStaffId = 'cargando' | 'crear' | 'lista' | 'cara' | 'ronda' | 'fin' | 'agotadas' | 'final';

/** `/staff`: el celular que controla la partida. Solo muestra los botones de `comandosPermitidos`. */
@Component({
  selector: 'app-staff',
  imports: [EntradaDeCelular, 
    FormsModule,
    Aviso,
    BotonStaff,
    Dialogo,
    PildoraRonda,
    CrearPartida,
    CaraStaff,
    RondaStaff,
    FinRondaStaff,
    FinalStaff,
    HojaAcciones,
    PieStaff,
    Invitar,
    MenuAdmin,
    CuentaNoMolestar,
    Salir,
    RouterLink,
    EstadoPantalla,
  ],
  providers: [PROVEEDORES_CONEXION, SeguidorDePartida, AccionesStaff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-theme': 'staff' },
  templateUrl: './staff.html',
  styleUrl: './staff.scss',
})
export class PantallaStaff implements OnInit {
  protected readonly a = inject(AccionesStaff);
  protected readonly conexion = inject(ConexionJuego);
  private readonly seguidor = inject(SeguidorDePartida);
  private readonly ruta = inject(ActivatedRoute);
  private readonly destruccion = inject(DestroyRef);
  protected readonly t = TEXTOS.staff;
  protected readonly tc = TEXTOS.conexion;
  protected readonly ti = TEXTOS.invitar;
  protected readonly tco = TEXTOS.conectar;
  private readonly sesion = inject(Sesion);
  /** Solo quien entró con el PIN reparte códigos. */
  protected readonly puedeInvitar = !this.sesion.deSala();
  protected readonly antesDeEmpezar = computed(() => this.pantalla() === 'crear' || this.pantalla() === 'lista');

  /** El staff pidió otra partida desde el final (P-STF-15 → P-STF-02). */
  protected readonly creandoOtra = signal(false);
  protected readonly idPregunta = signal('');
  /** Escape esconde el aviso de tiempo hasta el siguiente turno (sigue decidiendo el staff con los botones). */
  private readonly modalOculto = signal<number | null>(null);

  protected readonly pantalla = computed<PantallaStaffId>(() => {
    const id = this.seguidor.partidaId();
    const c = this.a.comun();
    if (this.creandoOtra() || id === '') return 'crear';
    if (id === null || !c) return 'cargando';
    switch (c.fase) {
      case 'Preparando':
        return 'lista';
      case 'CaraACara':
      case 'Desempate':
        return 'cara';
      case 'Control':
      case 'Robo':
        return 'ronda';
      case 'FinRonda':
        return 'fin';
      case 'PreguntasAgotadas':
        return 'agotadas';
      case 'Terminada':
      case 'Abandonada':
        return 'final';
    }
  });

  /** R-SAL-11: antes de empezar solo se avisa si hay pantalla (si no, está el botón); en juego también si se perdió. */
  protected readonly estadoPantalla = computed<'viva' | 'perdida' | null>(() => {
    const tablero = this.a.tablero();
    // Antes de la primera partida no hay vista: vale lo que este celular conectó.
    if (this.pantalla() === 'crear') return tablero?.conectado || this.sesion.conectoPantalla() ? 'viva' : null;
    if (!tablero) return null;
    if (tablero.conectado) return 'viva';
    return this.pantalla() === 'lista' ? null : 'perdida';
  });

  /** «· EN LÍNEA» queda solo para el lector de pantalla cuando no cabe junto a la ronda o al indicador. */
  protected readonly sinSufijo = computed(() => {
    const c = this.a.comun();
    // Sin partida todavía no hay conexión abierta: «sin conectar» junto a «EN VIVO» confundiría.
    if (this.pantalla() === 'crear' && this.estadoPantalla()) return true;
    if (this.conexion.transporte() !== 'conectado') return false;
    return !!c?.ronda || (!!c?.modoManual && !!this.estadoPantalla());
  });

  /** Aviso de tiempo pendiente: el reloj llega sin fecha límite y con `restanteMs: 0`. */
  protected readonly tiempoVencido = computed(() => {
    const r = this.a.comun()?.reloj;
    return !!r && r.venceEpochMs === null && r.restanteMs === 0;
  });

  /** El aviso de la vista que no es de tiempo (anuncios, propuesta de reparto…) va como nota. */
  protected readonly nota = computed(() => {
    const v = this.a.vista();
    return v?.aviso && !this.modal() && !this.cambioPregunta() && !v.comun.pausa ? v.aviso : null;
  });

  /** P-STF-05 / P-STF-09: el reloj venció y el servidor pide decidir. */
  protected readonly modal = computed(() => {
    const v = this.a.vista();
    if (!v?.aviso || v.comun.pausa || !this.tiempoVencido() || this.modalOculto() === v.comun.turnoId) return null;
    const fase = v.comun.fase;
    if (this.a.puede('MarcarX')) return { titulo: v.aviso, pregunta: this.t.aplicarX(this.enControl().toUpperCase()), tipo: 'MarcarX' as const };
    if (fase === 'Robo' && this.a.puede('ResponderRobo')) return { titulo: v.aviso, pregunta: this.t.marcarNoEsta, tipo: 'ResponderRobo' as const };
    if (this.a.puede('ResponderCara')) return { titulo: v.aviso, pregunta: this.t.marcarNoEsta, tipo: 'ResponderCara' as const };
    return null;
  });

  /** R-CAC-15, D-52: tras 3 ciclos de muerte súbita sin acierto, el staff decide. No se cierra con Escape: hay que elegir. */
  protected readonly cambioPregunta = computed(() => {
    const v = this.a.vista();
    return !!v?.cambioPreguntaPendiente && !v.comun.pausa && this.a.puede('CambiarPreguntaMuerteSubita');
  });

  private enControl(): string {
    const c = this.a.comun();
    return c ? (c.a.enControl ? c.a.nombre : c.b.nombre) : '';
  }

  /** Toast al regresar de `/conectar` con la pantalla ya vinculada (R-SAL-10). */
  protected readonly avisoPantalla = signal(false);
  private temporizadorPantalla: ReturnType<typeof setTimeout> | undefined;
  /** Aviso temporal al encender el modo manual durante la sesión (no al cargar con él ya activo). */
  protected readonly avisoManual = signal(false);
  private manualAnterior: boolean | null = null;
  private temporizadorAviso: ReturnType<typeof setTimeout> | undefined;
  /** Toast al quedarse un equipo con el control al terminar el cara a cara (no al recargar con la ronda ya en juego). */
  protected readonly avisoControl = signal<string | null>(null);
  private faseAnterior: string | null = null;
  private temporizadorControl: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    vigilarPermiso('Staff');
    effect(() => {
      const c = this.a.comun();
      if (!c) return;
      const encendido = c.modoManual;
      if (this.manualAnterior === false && encendido) {
        this.avisoManual.set(true);
        clearTimeout(this.temporizadorAviso);
        this.temporizadorAviso = setTimeout(() => this.avisoManual.set(false), 6000);
      } else if (!encendido) {
        clearTimeout(this.temporizadorAviso);
        this.avisoManual.set(false);
      }
      this.manualAnterior = encendido;
    });
    effect(() => {
      const c = this.a.comun();
      if (!c) return;
      const fase = c.fase;
      if (fase === 'Control' && this.faseAnterior === 'CaraACara') {
        const equipo = c.a.enControl ? c.a : c.b.enControl ? c.b : null;
        if (equipo) {
          this.avisoControl.set(this.t.seQuedanConElControl(equipo.nombre));
          clearTimeout(this.temporizadorControl);
          this.temporizadorControl = setTimeout(() => this.avisoControl.set(null), DURACION_AVISO_MS);
        }
      } else if (fase !== 'Control') {
        clearTimeout(this.temporizadorControl);
        this.avisoControl.set(null);
      }
      this.faseAnterior = fase;
    });
    this.destruccion.onDestroy(() => {
      clearTimeout(this.temporizadorAviso);
      clearTimeout(this.temporizadorControl);
      clearTimeout(this.temporizadorPantalla);
    });
  }

  ngOnInit(): void {
    this.seguidor.iniciar('Staff', this.ruta.snapshot.queryParamMap.get('partida'));
    if (history.state?.pantallaConectada) {
      // Se borra del historial para que recargar no repita el aviso.
      history.replaceState({ ...history.state, pantallaConectada: false }, '');
      this.avisoPantalla.set(true);
      this.temporizadorPantalla = setTimeout(() => this.avisoPantalla.set(false), DURACION_AVISO_MS);
    }
  }

  protected ocultarModal() {
    this.modalOculto.set(this.a.comun()?.turnoId ?? null);
  }

  protected creada(id: string) {
    this.creandoOtra.set(false);
    this.seguidor.usar(id);
  }

  protected confirmarModal(tipo: 'MarcarX' | 'ResponderRobo' | 'ResponderCara') {
    if (tipo === 'MarcarX') void this.a.enviar('MarcarX', {});
    else void this.a.enviar(tipo, { numero: null });
  }

  protected elegirPregunta() {
    const id = this.idPregunta().trim();
    if (id) void this.a.enviar('ElegirPregunta', { preguntaId: id });
  }
}
