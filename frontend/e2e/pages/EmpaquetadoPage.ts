import type { Locator, Page } from '@playwright/test';
import { elegirOpcion } from './comun';

export interface Bulto {
  orden: string;
  codigoLote: string;
  pesoBrutoKg: number;
  taraKg: number;
}

/** Page Object de la Estación de Empaque (`src/components/empaquetado`). */
export class EmpaquetadoPage {
  constructor(private readonly page: Page) {}

  /**
   * «Pesar y empaquetar bulto» + «Imprimir etiqueta ZPL con código QR».
   * El peso bruto se escribe a mano (la balanza serial es opcional). Sin impresora Zebra la app
   * pide la etiqueta en PDF al backend y la abre en otra pestaña; se devuelve ese PDF.
   */
  async empacarEImprimir(bulto: Bulto): Promise<Buffer> {
    await elegirOpcion(this.page, this.page.getByRole('combobox', { name: 'Orden de Producción' }), new RegExp(bulto.orden));
    await this.page.getByLabel('Código Lote/Bulto').fill(bulto.codigoLote);
    await this.page.getByLabel('Peso Bruto (Kg)').fill(String(bulto.pesoBrutoKg));
    await this.page.getByLabel('Tara (Kg) - Manual').fill(String(bulto.taraKg));
    const etiqueta = this.page.waitForResponse((r) => r.url().includes('/generate-pdf-label/') && r.ok());
    await this.page.getByRole('button', { name: 'Registrar e Imprimir Etiqueta' }).click();
    const pdf = await (await etiqueta).body();
    await this.page.bringToFront(); // la pestaña del PDF queda detrás: el video sigue en la estación
    return pdf;
  }

  filaHistorial(codigoLote: string): Locator {
    return this.page.getByRole('row', { name: new RegExp(codigoLote) });
  }
}
