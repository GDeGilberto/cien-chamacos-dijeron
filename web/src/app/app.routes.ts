import { inject } from '@angular/core';
import { CanMatchFn, Router, Routes } from '@angular/router';
import { API_CUENTAS } from './core/api-cuentas';
import { Sesion } from './core/api-juego';

/** La ruta del rol solo aplica si ya pasó el PIN; si no, cae a la siguiente (la del PIN). */
export const conSesion =
  (rol: 'Staff' | 'Presentador'): CanMatchFn =>
  () =>
    inject(Sesion).tiene(rol);

/** Solo cuentas admin o superadmin (R-ADM-01). Quien fuerce la URL sin serlo vuelve a la portada; el servidor igual contesta 403 a sus llamadas. */
export const conAdmin: CanMatchFn = async () => {
  const api = inject(API_CUENTAS);
  const router = inject(Router);
  return (await api.accesoAdmin()) || router.createUrlTree(['/']);
};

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
    canMatch: [conSesion('Staff'), conAdmin],
    loadComponent: () => import('./features/preguntas/preguntas').then((m) => m.PantallaPreguntas),
    title: 'Preguntas · Cien Chamacos',
  },
  // Sesiones activas (R-ADM-20): solo admin. El servidor vuelve a comprobar el rol en cada llamada; sin rol, a la portada.
  {
    path: 'admin/sesiones',
    canMatch: [conAdmin],
    loadComponent: () => import('./features/admin/sesiones/sesiones').then((m) => m.PantallaSesiones),
    title: 'Sesiones activas · Cien Chamacos',
  },
  {
    path: 'admin/sesiones/:salaId/ver',
    canMatch: [conAdmin],
    loadComponent: () => import('./features/admin/sesiones/espectador').then((m) => m.PantallaEspectador),
    title: 'Espectador · Cien Chamacos',
  },
  // Sin sesión de staff tampoco hay nada que ver aquí (R-ADM-03): a la portada, no al PIN.
  { path: 'staff/preguntas', redirectTo: '' },
  // Usuarios y Mi cuenta (R-ADM-10 a R-ADM-13): el servidor vuelve a comprobar el rol en cada llamada.
  {
    path: 'admin/usuarios',
    canMatch: [conAdmin],
    loadComponent: () => import('./features/usuarios/usuarios').then((m) => m.PantallaUsuarios),
    title: 'Usuarios · Cien Chamacos',
  },
  {
    path: 'admin/cuenta',
    canMatch: [conAdmin],
    data: { miCuenta: true },
    loadComponent: () => import('./features/usuarios/usuarios').then((m) => m.PantallaUsuarios),
    title: 'Mi cuenta · Cien Chamacos',
  },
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
    path: 'cuenta/mi-cuenta',
    loadComponent: () => import('./features/cuentas/mi-cuenta').then((m) => m.PantallaMiCuenta),
    title: 'Mi cuenta · Cien Chamacos Dijeron',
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
    path: 'cuenta/temporal',
    loadComponent: () => import('./features/cuentas/temporal').then((m) => m.PantallaCambiarTemporal),
    title: 'Cambia tu contraseña · Cien Chamacos Dijeron',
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
