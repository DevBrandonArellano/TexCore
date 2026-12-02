import type { Locator, Page } from '@playwright/test';

/** Elige una opción de un Select de Radix (shadcn/ui): abre el combobox y pulsa la opción. */
export async function elegirOpcion(page: Page, combobox: Locator, opcion: string | RegExp): Promise<void> {
  await combobox.click();
  await page.getByRole('option', { name: opcion }).first().click();
}

/** Notificación de sonner con el texto indicado. */
export function toast(page: Page, texto: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: texto });
}
