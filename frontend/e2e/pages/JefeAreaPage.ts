import type { Locator, Page } from '@playwright/test';
import { elegirOpcion, toast } from './comun';

/** Page Object del panel del Jefe de Área (`src/components/jefe-area`). */
export class JefeAreaPage {
  constructor(private readonly page: Page) {}

  /** «Asignar máquina y operario»: la OP pasa de Pendiente a En Proceso (completar_detalles + iniciar). */
  async asignarOrden(codigo: string, maquina: string, operario: string): Promise<void> {
    const fila = this.page
      .locator('div.border.rounded-lg')
      .filter({ hasText: codigo })
      .filter({ has: this.page.getByRole('button', { name: 'Asignar' }) });
    const combos = fila.getByRole('combobox');
    await elegirOpcion(this.page, combos.nth(0), maquina);
    await elegirOpcion(this.page, combos.nth(1), operario);
    await fila.getByRole('button', { name: 'Asignar' }).click();
  }

  /** «Revisar calidad del lote»: sección «Gestión de Lotes Recientes» del panel. */
  async lotesRecientes(): Promise<Locator> {
    const seccion = this.page
      .locator('[data-slot="card"]')
      .filter({ has: this.page.getByRole('heading', { name: 'Gestión de Lotes Recientes' }) });
    await seccion.scrollIntoViewIfNeeded();
    return seccion;
  }

  toastOrdenAsignada(): Locator {
    return toast(this.page, 'Orden asignada e iniciada correctamente.');
  }
}
