/**
 * Fixture de roles: cada carril del BPMN abre su propio navegador (contexto) con la sesión
 * iniciada. Cuando E2E_GRABAR=1, cada rol graba su propio video ("un video por carril"),
 * que se adjunta al reporte HTML con el nombre del rol.
 */
import { rm } from 'node:fs/promises';
import { test as base, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { credencialesDe } from '../helpers/entorno';
import { LoginPage } from '../pages/LoginPage';

export type Rol =
  | 'vendedor'
  | 'jefe_planta'
  | 'bodeguero'
  | 'tintorero'
  | 'jefe_area'
  | 'operario'
  | 'empaquetado'
  | 'despacho';

/**
 * Oculta el botón de las React Query Devtools para que no aparezca en los videos, y anula
 * window.print: el cuadro de impresión del navegador bloquearía la prueba (etiquetas en PDF).
 */
const PREPARAR_PAGINA = `
  window.print = () => {};
  const estilo = document.createElement('style');
  estilo.textContent = '.tsqd-open-btn-container, .tsqd-main-panel { display: none !important; }';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(estilo));
`;

interface SesionRol {
  rol: Rol;
  contexto: BrowserContext;
  page: Page;
}

class Carriles {
  private readonly sesiones = new Map<Rol, SesionRol>();
  /** Número de paso del flujo: ordena los videos (01-vendedor, 02-bodeguero, …). */
  private paso = 0;

  constructor(
    private readonly browser: Browser,
    private readonly testInfo: TestInfo,
  ) {}

  /** Página del rol con la sesión iniciada; dentro de un mismo paso se reutiliza. */
  async como(rol: Rol): Promise<Page> {
    const existente = this.sesiones.get(rol);
    if (existente) {
      await existente.page.bringToFront();
      return existente.page;
    }
    if (this.sesiones.size === 0) {
      this.paso += 1;
    }
    const contexto = await this.browser.newContext(this.opcionesDeContexto(rol));
    // Los contextos creados a mano no heredan actionTimeout de la configuración.
    contexto.setDefaultTimeout(this.testInfo.project.use.actionTimeout ?? 15_000);
    await contexto.addInitScript(PREPARAR_PAGINA);
    const page = await contexto.newPage();
    const { usuario, contrasena } = credencialesDe(rol);
    const login = new LoginPage(page);
    await login.abrir();
    await login.iniciarSesion(usuario, contrasena);
    await login.botonCerrarSesion().waitFor();
    this.sesiones.set(rol, { rol, contexto, page });
    return page;
  }

  /**
   * Cierra los navegadores del paso y adjunta al reporte el video de cada carril
   * («NN-rol»). Se llama al terminar cada paso: así los videos no tienen tiempos muertos
   * mientras trabajan los otros carriles.
   */
  async cerrar(): Promise<void> {
    for (const { rol, contexto, page } of this.sesiones.values()) {
      await contexto.close();
      const video = page.video();
      if (video) {
        await this.testInfo.attach(this.nombreVideo(rol), { path: await video.path(), contentType: 'video/webm' });
        // El reporte guarda su propia copia: se borra la carpeta original (y los videos de
        // pestañas secundarias, como la del PDF de la etiqueta) para no duplicar el espacio.
        await rm(this.carpetaVideo(rol), { recursive: true, force: true });
      }
    }
    this.sesiones.clear();
  }

  private nombreVideo(rol: Rol): string {
    return `${String(this.paso).padStart(2, '0')}-${rol}`;
  }

  private carpetaVideo(rol: Rol): string {
    return this.testInfo.outputPath(`video-${this.nombreVideo(rol)}`);
  }

  private opcionesDeContexto(rol: Rol) {
    const uso = this.testInfo.project.use;
    const grabar = process.env.E2E_GRABAR === '1';
    return {
      baseURL: uso.baseURL,
      viewport: uso.viewport,
      locale: uso.locale,
      timezoneId: uso.timezoneId,
      acceptDownloads: true,
      recordVideo:
        grabar && uso.viewport
          ? { dir: this.carpetaVideo(rol), size: uso.viewport }
          : undefined,
    };
  }
}

export const test = base.extend<{ carriles: Carriles }>({
  carriles: async ({ browser }, use, testInfo) => {
    const carriles = new Carriles(browser, testInfo);
    await use(carriles);
    await carriles.cerrar();
  },
});

export { expect } from '@playwright/test';
