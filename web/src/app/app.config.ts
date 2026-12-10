import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { PROVEEDOR_API, PROVEEDOR_MUSICA } from './core/proveedores';

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideRouter(routes, withComponentInputBinding()), PROVEEDOR_API, PROVEEDOR_MUSICA],
};
