import type { Locator, Page } from '@playwright/test';

/** Page Object del panel del Operario (`src/components/operario`). */
export class OperarioPage {
  constructor(private readonly page: Page) {}

  tarjetaOrden(codigo: string): Locator {
    return this.page.getByRole('tabpanel', { name: 'Órdenes de Trabajo (OP)' }).filter({ hasText: `OP: ${codigo}` });
  }

  /** «Avance» → «Registrar Producción»: genera el lote y su movimiento en el kárdex. */
  async registrarAvance(codigo: string, pesoNetoKg: number, desperdicioKg = 0): Promise<void> {
    await this.tarjetaOrden(codigo).getByRole('button', { name: 'Avance' }).click();
    const dialogo = this.page.getByRole('dialog', { name: 'Registrar Producción' });
    await dialogo.getByLabel('Peso Neto (Kg)').fill(String(pesoNetoKg));
    if (desperdicioKg > 0) {
      await dialogo.getByLabel('Desperdicio (Kg)').fill(String(desperdicioKg));
    }
    await dialogo.getByRole('button', { name: 'Confirmar Registro' }).click();
    await dialogo.waitFor({ state: 'hidden' });
  }
}
