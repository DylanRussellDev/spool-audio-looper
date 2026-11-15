import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import {
  RedirectCommand,
  Router,
  provideRouter,
  withComponentInputBinding,
  withNavigationErrorHandler,
} from '@angular/router';

import { AccentColor } from '@resources/services/accent-color';

import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    // Apply the saved accent colour before the first render, so it doesn't flash green.
    provideAppInitializer(() => {
      inject(AccentColor);
    }),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withNavigationErrorHandler(() => new RedirectCommand(inject(Router).parseUrl('/'))),
    ),
  ],
};
