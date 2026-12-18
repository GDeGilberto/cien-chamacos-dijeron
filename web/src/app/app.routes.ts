import { inject } from '@angular/core';
import { CanMatchFn, Routes } from '@angular/router';
import { Sesion } from './core/api-juego';

/** La ruta del rol solo aplica si ya pasó el PIN; si no, cae a la siguiente (la del PIN). */
export const conSesion =
  (rol: 'Staff' | 'Presentador'): CanMatchFn =>
  () =>
    inject(Sesion).tiene(rol);

const pin = () => import('./features/pin/pin').then((m) => m.PantallaPin);

const inicio = () => import('./features/inicio/inicio').then((m) => m.Inicio);

export const routes: Routes = [
  { path: '', loadComponent: inicio, title: 'Cien Chamacos Dijeron' },
  // Enlace de invitación (ADR 0018): la portada canjea el código y manda a la pantalla del rol.
  { path: 'c/:codigo', loadComponent: inicio, title: 'Cien Chamacos Dijeron' },
  {
    path: 'pantalla',
    loadComponent: () => import('./features/pantalla/pantalla').then((m) => m.PantallaVincular),
    title: 'Pantalla grande · Cien Chamacos',
  },
  {
    path: 'conectar',
    loadComponent: () => import('./features/conectar/conectar').then((m) => m.PantallaConectar),
    title: 'Conectar pantalla · Cien Chamacos',
  },
  {
    path: 'tablero',
    loadComponent: () => import('./features/tablero/tablero').then((m) => m.PantallaTablero),
    title: 'Tablero · Cien Chamacos',
  },
  {
    path: 'staff',
    canMatch: [conSesion('Staff')],
    loadComponent: () => import('./features/staff/staff').then((m) => m.PantallaStaff),
    title: 'Árbitro · Cien Chamacos',
  },
  { path: 'staff', loadComponent: pin, data: { rol: 'Staff' }, title: 'PIN · Árbitro' },
  {
    path: 'staff/preguntas',
    canMatch: [conSesion('Staff')],
    loadComponent: () => import('./features/preguntas/preguntas').then((m) => m.PantallaPreguntas),
    title: 'Preguntas · Cien Chamacos',
  },
  { path: 'staff/preguntas', loadComponent: pin, data: { rol: 'Staff' }, title: 'PIN · Árbitro' },
  {
    path: 'presentador',
    canMatch: [conSesion('Presentador')],
    loadComponent: () => import('./features/presentador/presentador').then((m) => m.PantallaPresentador),
    title: 'Presentador · Cien Chamacos',
  },
  { path: 'presentador', loadComponent: pin, data: { rol: 'Presentador' }, title: 'PIN · Presentador' },
  {
    path: 'creditos',
    loadComponent: () => import('./features/creditos/creditos').then((m) => m.PantallaCreditos),
    title: 'Créditos · Cien Chamacos',
  },
  { path: '**', redirectTo: '' },
];
