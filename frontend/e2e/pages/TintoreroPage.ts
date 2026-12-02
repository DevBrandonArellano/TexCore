import type { Locator, Page } from '@playwright/test';

/** Page Object del panel de Tintorería (`src/components/tintura`). */
export class TintoreroPage {
  constructor(private readonly page: Page) {}

  /**
   * «Formular y aprobar receta (versión oficial)»: congela la receta como ensayo
   * (Versiones → Guardar versión actual) y la marca oficial.
   */
  async aprobarReceta(codigoFormula: string, observaciones: string): Promise<void> {
    await this.page.getByRole('row', { name: new RegExp(codigoFormula) }).getByRole('button', { name: 'Ver detalle' }).click();
    await this.page.getByRole('tab', { name: 'Versiones' }).click();
    await this.page.getByRole('button', { name: /Guardar versión actual/ }).click();
    const dialogo = this.page.getByRole('dialog', { name: 'Guardar versión (ensayo)' });
    await dialogo.getByLabel('Observaciones del ensayo').fill(observaciones);
    await dialogo.getByRole('button', { name: 'Guardar versión' }).click();
    await this.page.getByRole('button', { name: 'Marcar oficial' }).first().click();
  }

  versionOficial(numero: number): Locator {
    return this.page.getByRole('listitem').filter({ hasText: new RegExp(`v${numero}\\s*Oficial`) });
  }
}
