import type { Locator, Page } from '@playwright/test';
import { elegirOpcion, toast } from './comun';

export interface RecepcionMateriaPrima {
  proveedor: string;
  producto: string;
  bodega: string;
  loteProveedor: string;
  cantidadKg: number;
  costoUnitario: number;
  documento: string;
}

/** Page Object del panel del Bodeguero (`src/components/bodeguero`). */
export class BodegueroPage {
  constructor(private readonly page: Page) {}

  /** MRP de la sede: pedidos pendientes → «Necesidad de producción». */
  async ejecutarMrp(): Promise<void> {
    await this.page.getByRole('tab', { name: 'MRP' }).click();
    await this.page.getByRole('button', { name: 'Ejecutar MRP' }).click();
    await toast(this.page, /MRP calculado/).waitFor();
    await this.page.getByRole('tab', { name: 'Necesidad de producción' }).click();
  }

  panelNecesidad(): Locator {
    return this.page.getByRole('tabpanel', { name: 'Necesidad de producción' });
  }

  /** Inventario → Recepción: formulario F0-001 de recepción de materia prima. */
  async recibirMateriaPrima(datos: RecepcionMateriaPrima): Promise<void> {
    await this.page.getByRole('tab', { name: 'Inventario' }).click();
    await this.page.getByRole('tab', { name: 'Recepción' }).click();
    const panel = this.page.getByRole('tabpanel', { name: 'Recepción' });
    const combos = panel.getByRole('combobox');
    await elegirOpcion(this.page, panel.getByRole('combobox', { name: 'Proveedor' }), datos.proveedor);
    await elegirOpcion(this.page, combos.nth(1), datos.producto);
    await elegirOpcion(this.page, panel.getByRole('combobox', { name: 'Bodega de recepción' }), datos.bodega);
    await panel.getByLabel('Lote del proveedor').fill(datos.loteProveedor);
    await panel.getByLabel('Cantidad (kg)').fill(String(datos.cantidadKg));
    await panel.getByLabel('Costo unitario').fill(String(datos.costoUnitario));
    await panel.getByLabel('N.º de documento').fill(datos.documento);
    await panel.getByRole('button', { name: 'Registrar recepción' }).click();
  }
}
