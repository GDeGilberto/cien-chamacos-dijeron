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
  // Cuentas con correo (ADR 0018; Figma 17). Solo existen si el servidor tiene Brevo: sin él, /entrar vuelve a la portada.
  {
    path: 'entrar',
    loadComponent: () => import('./features/cuentas/entrar').then((m) => m.PantallaEntrarCuenta),
    title: 'Entrar · Cien Chamacos Dijeron',
  },
  {
    path: 'cuenta/crear',
    loadComponent: () => import('./features/cuentas/crear').then((m) => m.PantallaCrearCuenta),
    title: 'Crear cuenta · Cien Chamacos Dijeron',
  },
  {
    path: 'cuenta/confirmar',
    loadComponent: () => import('./features/cuentas/confirmar').then((m) => m.PantallaConfirmarCuenta),
    title: 'Confirma tu correo · Cien Chamacos Dijeron',
  },
  {
    path: 'cuenta/recuperar',
    loadComponent: () => import('./features/cuentas/recuperar').then((m) => m.PantallaRecuperarCuenta),
    title: 'Recupera tu cuenta · Cien Chamacos Dijeron',
  },
  {
    path: 'cuenta/nueva',
    loadComponent: () => import('./features/cuentas/nueva').then((m) => m.PantallaNuevaContrasena),
    title: 'Nueva contraseña · Cien Chamacos Dijeron',
  },
  {
    path: 'organizar',
    loadComponent: () => import('./features/cuentas/lista').then((m) => m.PantallaCuentaLista),
    title: 'Tu cuenta · Cien Chamacos Dijeron',
  },
  {
    path: 'creditos',
    loadComponent: () => import('./features/creditos/creditos').then((m) => m.PantallaCreditos),
    title: 'Créditos · Cien Chamacos',
  },
  { path: '**', redirectTo: '' },
];
