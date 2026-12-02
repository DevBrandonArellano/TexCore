/**
 * Prueba de humo E2E del login (Fase 1 de Playwright).
 *
 * Comprueba que la instalación quedó bien conectada: navegador → Vite → proxy /api → Django.
 * Técnica: Partición de Equivalencia sobre las credenciales (clase válida / clase inválida).
 */
import { test, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { credencialesDe } from '../helpers/entorno';
import { mostrarPaso } from '../helpers/rotulo';

test.describe('Login', () => {
  test('test_login_dado_credenciales_validas_cuando_inicia_sesion_entonces_ve_su_panel', async ({ page }) => {
    const login = new LoginPage(page);
    const { usuario, contrasena } = credencialesDe('admin');

    await test.step('Abrir la pantalla de login', async () => {
      await login.abrir();
      await mostrarPaso(page, 'Paso 1 · Iniciar sesión');
    });

    await test.step('Ingresar credenciales válidas', async () => {
      await login.iniciarSesion(usuario, contrasena);
    });

    await test.step('Ver el panel del usuario', async () => {
      await expect(login.botonCerrarSesion()).toBeVisible();
      await expect(login.campoUsuario()).toBeHidden();
    });
  });

  test('test_login_dado_contrasena_incorrecta_cuando_inicia_sesion_entonces_ve_mensaje_de_error_y_sigue_en_login', async ({ page }) => {
    const login = new LoginPage(page);
    const { usuario } = credencialesDe('admin');

    await login.abrir();
    await login.iniciarSesion(usuario, 'contrasena-incorrecta-e2e');

    await expect(login.mensajeError()).toHaveText('Usuario o contraseña incorrectos');
    await expect(login.campoUsuario()).toBeVisible();
  });
});
