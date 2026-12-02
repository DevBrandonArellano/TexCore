import type { Locator, Page } from '@playwright/test';
import { elegirOpcion, toast } from './comun';

/** Page Object del panel del Vendedor (`src/components/vendedor`). */
export class VendedorPage {
  constructor(private readonly page: Page) {}

  dialogoVenta(): Locator {
    return this.page.getByRole('dialog', { name: 'Registrar Nueva Venta' });
  }

  /** Abre «Venta Nueva», elige cliente y producto, y añade la línea (peso y precio base). */
  async prepararVenta(cliente: string, producto: string, pesoKg: number, guia: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Venta Nueva' }).click();
    const dialogo = this.dialogoVenta();
    const combos = dialogo.getByRole('combobox');
    await elegirOpcion(this.page, combos.nth(0), cliente);
    await dialogo.getByPlaceholder('Ej: GR-001').fill(guia);
    await elegirOpcion(this.page, combos.nth(1), producto);
    await this.campoDeLinea('Peso / Metros').fill(String(pesoKg));
    await dialogo.getByRole('button', { name: 'Añadir' }).click();
  }

  async guardarVenta(): Promise<void> {
    await this.dialogoVenta().getByRole('button', { name: 'Finalizar y Guardar' }).click();
  }

  /**
   * «Registrar cobro del cliente»: expediente del cliente → Abonos. El backend concilia el
   * pago contra los pedidos pendientes en orden FIFO y los marca pagados.
   */
  async registrarCobro(cliente: string, monto: string, comprobante: string): Promise<void> {
    await this.page.getByRole('tab', { name: 'Clientes' }).click();
    // El nombre del cliente abre su expediente (el botón de la fila es «Editar Cliente»).
    await this.page.getByRole('row', { name: new RegExp(cliente) }).getByText(cliente, { exact: true }).click();
    const expediente = this.page.getByRole('dialog', { name: new RegExp(`Expediente de Cliente: ${cliente}`) });
    await expediente.getByRole('button', { name: 'Abonos' }).click();
    const abono = this.page.getByRole('dialog', { name: 'Registrar Abono / Pago' });
    await abono.getByPlaceholder('0.00').fill(monto);
    await abono.getByPlaceholder('# Transacción').fill(comprobante);
    await abono.getByRole('button', { name: 'Confirmar Abono' }).click();
    await toast(this.page, 'Pago registrado correctamente').waitFor();
    await abono.waitFor({ state: 'hidden' });
  }

  expedienteCliente(cliente: string): Locator {
    return this.page.getByRole('dialog', { name: new RegExp(`Expediente de Cliente: ${cliente}`) });
  }

  async cerrarExpediente(cliente: string): Promise<void> {
    await this.expedienteCliente(cliente).getByRole('button', { name: 'Close' }).click();
  }

  /** Fila del pedido en «Últimas Ventas». */
  async filaVenta(guia: string): Promise<Locator> {
    await this.page.getByRole('tab', { name: 'Últimas Ventas' }).click();
    return this.page.getByRole('row', { name: new RegExp(guia) });
  }

  toastPedidoCreado(): Locator {
    return toast(this.page, 'Pedido creado correctamente');
  }

  toastCreditoExcedido(): Locator {
    return toast(this.page, /excedido su límite de crédito/);
  }

  private campoDeLinea(etiqueta: string): Locator {
    return this.dialogoVenta()
      .locator('div.grid', { has: this.page.getByText(etiqueta, { exact: false }) })
      .last()
      .getByRole('textbox');
  }
}
