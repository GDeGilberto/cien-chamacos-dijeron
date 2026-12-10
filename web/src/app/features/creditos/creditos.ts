import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PistaMusica } from '../../core/contratos';
import { API_MUSICA, ordenarPistas } from '../../core/musica';
import { TEXTOS } from '../../core/textos';

/** Créditos de la música (D-49): las pistas que pueden sonar (las del servidor, con la de por defecto). Pública, sin PIN. */
@Component({
  selector: 'app-creditos',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './creditos.html',
  styleUrl: './creditos.scss',
})
export class PantallaCreditos implements OnInit {
  private readonly api = inject(API_MUSICA);
  protected readonly t = TEXTOS.musica;
  protected readonly pistas = signal<PistaMusica[]>([]);
  protected readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');

  ngOnInit() {
    void this.cargar();
  }

  protected async cargar() {
    this.estado.set('cargando');
    try {
      this.pistas.set(ordenarPistas((await this.api.listar()).filter((p) => p.descargada)));
      this.estado.set('listo');
    } catch {
      this.estado.set('error');
    }
  }
}
