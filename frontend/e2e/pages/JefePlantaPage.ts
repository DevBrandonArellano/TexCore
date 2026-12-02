import type { Locator, Page } from '@playwright/test';
import { elegirOpcion, toast } from './comun';

export interface DetallesOrden {
  productoEntrada: string;
  bodegaEntrada: string;
  productoSalida: string;
  bodegaSalida: string;
  formula: string | RegExp;
  bodegaQuimicos: string;
}

/** Orden de los combobox del diálogo «Editar Orden de Producción» (OrdenFormDialog). */
const COMBO = {
  productoEntrada: 0,
  bodegaEntrada: 1,
  productoSalida: 2,
  bodegaSalida: 3,
  area: 4,
  prioridad: 5,
  formula: 6,
  bodegaQuimicos: 7,
} as const;

/** Page Object del panel del Jefe de Planta (`src/components/jefe-planta`). */
export class JefePlantaPage {
  constructor(private readonly page: Page) {}

  /** «Nueva Orden»: la OP básica (código, peso, área y prioridad) nace en estado Pendiente. */
  async crearOrden(codigo: string, pesoKg: number, area: string, prioridad: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Nueva Orden' }).click();
    const dialogo = this.page.getByRole('dialog');
    await dialogo.getByLabel('Código').fill(codigo);
    await dialogo.getByLabel('Peso Neto Requerido (Kg)').fill(String(pesoKg));
    const combos = dialogo.getByRole('combobox');
    await elegirOpcion(this.page, combos.nth(0), area);
    await elegirOpcion(this.page, combos.nth(1), prioridad);
    await dialogo.getByRole('button', { name: 'Crear' }).click();
  }

  /** «Editar»: productos y bodegas de entrada y salida, fórmula aprobada y bodega de químicos. */
  async completarOrden(codigo: string, detalles: DetallesOrden): Promise<void> {
    await this.accion(codigo, 'Editar');
    const dialogo = this.page.getByRole('dialog');
    const combos = dialogo.getByRole('combobox');
    await elegirOpcion(this.page, combos.nth(COMBO.productoEntrada), detalles.productoEntrada);
    await elegirOpcion(this.page, combos.nth(COMBO.bodegaEntrada), detalles.bodegaEntrada);
    await elegirOpcion(this.page, combos.nth(COMBO.productoSalida), detalles.productoSalida);
    await elegirOpcion(this.page, combos.nth(COMBO.bodegaSalida), detalles.bodegaSalida);
    await elegirOpcion(this.page, combos.nth(COMBO.formula), detalles.formula);
    await elegirOpcion(this.page, combos.nth(COMBO.bodegaQuimicos), detalles.bodegaQuimicos);
    await dialogo.getByRole('button', { name: 'Actualizar' }).click();
  }

  async verRequisitos(codigo: string): Promise<Locator> {
    await this.accion(codigo, 'Ver Requisitos');
    return this.page.getByRole('dialog', { name: new RegExp(`Requisitos de Materiales para OP: ${codigo}`) });
  }

  filaOrden(codigo: string): Locator {
    return this.page.getByRole('row', { name: new RegExp(codigo) });
  }

  toastOrdenCreada(): Locator {
    return toast(this.page, 'Orden de producción creada exitosamente');
  }

  private async accion(codigo: string, opcion: string): Promise<void> {
    await this.filaOrden(codigo).getByRole('button').last().click();
    await this.page.getByRole('menuitem', { name: opcion }).click();
  }
}
