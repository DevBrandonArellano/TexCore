import type { Locator, Page } from '@playwright/test';

/**
 * Page Object de la pantalla de login (`src/components/Login.tsx`).
 * Usa selectores accesibles (label / role), los mismos que usa Testing Library en las pruebas unitarias.
 */
export class LoginPage {
  constructor(private readonly page: Page) {}

  async abrir(): Promise<void> {
    await this.page.goto('/');
  }

  async iniciarSesion(usuario: string, contrasena: string): Promise<void> {
    await this.campoUsuario().fill(usuario);
    await this.page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
    await this.page.getByRole('button', { name: 'Ingresar' }).click();
  }

  campoUsuario(): Locator {
    return this.page.getByLabel('Usuario', { exact: true });
  }

  mensajeError(): Locator {
    return this.page.getByRole('alert');
  }

  botonCerrarSesion(): Locator {
    return this.page.getByRole('button', { name: 'Cerrar Sesión' });
  }
}
