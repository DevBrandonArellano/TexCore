import type { Locator, Page } from '@playwright/test';
import { toast } from './comun';

/** Page Object del panel de Despacho (`src/components/despacho`). */
export class DespachoPage {
  constructor(private readonly page: Page) {}

  /** «Seleccionar pedidos e iniciar despacho». */
  async iniciarDespacho(guia: string): Promise<void> {
    await this.page.getByRole('row', { name: new RegExp(guia) }).getByRole('checkbox').check();
    await this.page.getByRole('button', { name: 'Iniciar Despacho' }).click();
  }

  /** «Escanear bultos»: el lector escribe el código y pulsa Enter; lo valida el servicio de escaneo. */
  async escanear(codigoLote: string): Promise<void> {
    const lector = this.page.getByPlaceholder('Escanea aquí (Ej: LOTE-1234)');
    await lector.fill(codigoLote);
    await lector.press('Enter');
    await toast(this.page, `Lote ${codigoLote} agregado`).waitFor();
  }

  estadoCarga(producto: string): Locator {
    return this.page.getByText(producto, { exact: true }).locator('..');
  }

  botonConfirmarSalida(): Locator {
    return this.page.getByRole('button', { name: 'Confirmar Salida' });
  }
}
