/**
 * Flujo del giro del negocio — camino principal del BPMN
 * docs/diagramas-bpmn/TexCore_proceso_negocio.bpmn (pedido → producción → despacho → cobro).
 *
 * Cada carril del BPMN es un rol con su propio navegador; con E2E_GRABAR=1 queda un video por carril.
 * Cada paso muestra en pantalla el nombre de la tarea del BPMN (mostrarPaso).
 *
 * Precondición: `python manage.py seed_demo_flujos` (sede demo limpia). El escenario fuerza las
 * ramas del BPMN: el producto no tiene stock, la materia prima no alcanza y la receta no está aprobada.
 *
 * Diferencias con el BPMN (la app manda; ver docs/demos/FLUJOS_PLAYWRIGHT.md):
 * - El MRP lo ejecuta el Bodeguero (el Jefe de Planta no tiene permiso de MRP).
 * - «¿Materia prima suficiente?» se ve por orden (Requisitos de materiales), así que la recepción
 *   ocurre después de crear y completar la OP.
 * - La OP no se vincula al pedido desde la interfaz: se produce el mismo producto del pedido.
 * - «Finalizar orden de producción» es automático al alcanzar el peso requerido.
 *
 * Técnica ISTQB: prueba de transición de estados (STT) sobre el pedido y la OP.
 */
import { test, expect } from '../fixtures/roles';
import { mostrarPaso } from '../helpers/rotulo';
import { ESCENARIO as E, idCorrida } from './escenario';
import { VendedorPage } from '../pages/VendedorPage';
import { BodegueroPage } from '../pages/BodegueroPage';
import { JefePlantaPage } from '../pages/JefePlantaPage';
import { TintoreroPage } from '../pages/TintoreroPage';
import { JefeAreaPage } from '../pages/JefeAreaPage';
import { OperarioPage } from '../pages/OperarioPage';
import { EmpaquetadoPage } from '../pages/EmpaquetadoPage';
import { DespachoPage } from '../pages/DespachoPage';

test('test_flujo_giro_negocio_dado_pedido_sin_stock_cuando_recorre_los_carriles_entonces_queda_despachado_y_cobrado', async ({
  carriles,
}, testInfo) => {
  test.setTimeout(10 * 60_000);
  const id = idCorrida();
  const guia = `GR-DEMO-${id}`;
  const orden = `OP-DEMO-${id}`;
  const loteOperario = `${orden}-L1`;
  const loteEmpaque = `${orden}-B2`;
  const mitadKg = E.pesoPedidoKg / 2;
  const totalPedido = (E.pesoPedidoKg * 12 * 1.15).toFixed(2);

  /** Un paso del BPMN: al terminar cierra los navegadores y guarda el video de cada carril. */
  const paso = (nombre: string, cuerpo: () => Promise<void>) =>
    test.step(nombre, async () => {
      try {
        await cuerpo();
      } finally {
        await carriles.cerrar();
      }
    });

  await paso('Vendedor · Registrar pedido de venta · Validar crédito y precio base', async () => {
    const page = await carriles.como('vendedor');
    await mostrarPaso(page, 'Vendedor · Registrar pedido y validar crédito y precio');
    const vendedor = new VendedorPage(page);
    await vendedor.prepararVenta(E.clienteConCupo, E.productoTerminado, E.pesoPedidoKg, guia);
    await vendedor.guardarVenta();
    await expect(vendedor.toastPedidoCreado()).toBeVisible();
  });

  await paso('¿Hay stock para el pedido? No → Calcular MRP y necesidad de producción', async () => {
    const page = await carriles.como('bodeguero');
    await mostrarPaso(page, 'MRP · ¿Hay stock? No → Necesidad de producción');
    const bodeguero = new BodegueroPage(page);
    await bodeguero.ejecutarMrp();
    await expect(bodeguero.panelNecesidad()).toContainText(E.productoTerminado);
  });

  await paso('Jefe de Planta · Crear orden de producción (estado Pendiente)', async () => {
    const page = await carriles.como('jefe_planta');
    await mostrarPaso(page, 'Jefe de Planta · Crear orden de producción (Pendiente)');
    const jefePlanta = new JefePlantaPage(page);
    await jefePlanta.crearOrden(orden, E.pesoPedidoKg, E.areaTintura, 'Alta');
    await expect(jefePlanta.toastOrdenCreada()).toBeVisible();
    await expect(jefePlanta.filaOrden(orden)).toContainText('Pendiente');
  });

  await paso('¿Requiere receta de tintura? Sí → Tintorero · Formular y aprobar receta (versión oficial)', async () => {
    const page = await carriles.como('tintorero');
    await mostrarPaso(page, 'Tintorero · Aprobar receta (versión oficial)');
    const tintorero = new TintoreroPage(page);
    await tintorero.aprobarReceta(E.formula, 'Ensayo de laboratorio aprobado para producción');
    await expect(tintorero.versionOficial(1)).toBeVisible();
  });

  await paso('Jefe de Planta · Completar la OP (productos, bodegas y receta) · ¿Materia prima suficiente? No', async () => {
    const page = await carriles.como('jefe_planta');
    const jefePlanta = new JefePlantaPage(page);
    await jefePlanta.completarOrden(orden, {
      productoEntrada: E.materiaPrima,
      bodegaEntrada: E.bodegaMateriaPrima,
      productoSalida: E.productoTerminado,
      bodegaSalida: E.bodegaProductoTerminado,
      formula: new RegExp(E.formula),
      bodegaQuimicos: E.bodegaQuimicos,
    });
    await mostrarPaso(page, 'Jefe de Planta · Requisitos: ¿Materia prima suficiente? No');
    const requisitos = await jefePlanta.verRequisitos(orden);
    await expect(requisitos.getByRole('row', { name: new RegExp(E.materiaPrima) })).toContainText('Falta');
    await page.waitForTimeout(1500); // que se lea en el video
    await requisitos.getByRole('button', { name: 'Cerrar' }).click();
  });

  await paso('Bodeguero · Recibir materia prima (recepción F0-001)', async () => {
    const page = await carriles.como('bodeguero');
    await mostrarPaso(page, 'Bodeguero · Recibir materia prima (F0-001)');
    await new BodegueroPage(page).recibirMateriaPrima({
      proveedor: E.proveedor,
      producto: E.materiaPrima,
      bodega: E.bodegaMateriaPrima,
      loteProveedor: `LP-${id}`,
      cantidadKg: E.recepcionKg,
      costoUnitario: 7.5,
      documento: `FACT-${id}`,
    });
  });

  await paso('Jefe de Área · Asignar máquina y operario (OP En Proceso)', async () => {
    const page = await carriles.como('jefe_area');
    await mostrarPaso(page, 'Jefe de Área · Asignar máquina y operario (En Proceso)');
    const jefeArea = new JefeAreaPage(page);
    await jefeArea.asignarOrden(orden, E.maquina, E.operario);
    await expect(jefeArea.toastOrdenAsignada()).toBeVisible();
  });

  await paso('Operario · Registrar avance de producción → Generar código de lote y kárdex', async () => {
    const page = await carriles.como('operario');
    await mostrarPaso(page, 'Operario · Registrar avance → lote y kárdex');
    const operario = new OperarioPage(page);
    await operario.registrarAvance(orden, mitadKg);
    await expect(page.getByText(loteOperario)).toBeVisible();
  });

  await paso('Empaquetado · Pesar y empaquetar bulto · Imprimir etiqueta con código QR', async () => {
    const page = await carriles.como('empaquetado');
    const empaquetado = new EmpaquetadoPage(page);
    const etiqueta = await empaquetado.empacarEImprimir({
      orden,
      codigoLote: loteEmpaque,
      pesoBrutoKg: mitadKg + 0.5,
      taraKg: 0.5,
    });
    await mostrarPaso(page, 'Empaquetado · Pesar bulto e imprimir etiqueta QR');
    await testInfo.attach(`etiqueta-${loteEmpaque}.pdf`, { body: etiqueta, contentType: 'application/pdf' });
    await expect(empaquetado.filaHistorial(loteEmpaque)).toBeVisible();
  });

  await paso('Jefe de Área · Revisar calidad del lote (conforme) · ¿Peso alcanzado? Sí → OP Finalizada', async () => {
    const page = await carriles.como('jefe_area');
    const lotes = await new JefeAreaPage(page).lotesRecientes();
    await mostrarPaso(page, 'Jefe de Área · Revisar calidad del lote: conforme');
    await expect(lotes).toContainText(loteOperario);
    await expect(lotes).toContainText(loteEmpaque);
    await page.waitForTimeout(1500);

    const planta = await carriles.como('jefe_planta');
    await mostrarPaso(planta, '¿Se alcanzó el peso requerido? Sí → OP Finalizada');
    await expect(new JefePlantaPage(planta).filaOrden(orden)).toContainText('Finalizada');
  });

  await paso('Despacho · Seleccionar pedido · Escanear bultos · Validar lote · Confirmar salida', async () => {
    const page = await carriles.como('despacho');
    const despacho = new DespachoPage(page);
    await despacho.iniciarDespacho(guia);
    await mostrarPaso(page, 'Despacho · Escanear bultos (servicio de escaneo)');
    await despacho.escanear(loteOperario);
    await despacho.escanear(loteEmpaque);
    await expect(page.getByText(`${E.pesoPedidoKg.toFixed(2)} / ${E.pesoPedidoKg.toFixed(2)} kg`)).toBeVisible();
    await mostrarPaso(page, 'Despacho · ¿Carga completa? Sí → Confirmar salida y guía');
    const notaVenta = page.waitForResponse((r) => r.url().includes('/download_pdf/') && r.ok());
    await despacho.botonConfirmarSalida().click();
    await testInfo.attach(`nota-venta-${guia}.pdf`, { body: await (await notaVenta).body(), contentType: 'application/pdf' });
    await expect(page.getByText('No hay pedidos pendientes.')).toBeVisible();
  });

  await paso('Vendedor · Registrar cobro del cliente · Conciliar pago (FIFO) y marcar pedido pagado', async () => {
    const page = await carriles.como('vendedor');
    const vendedor = new VendedorPage(page);
    await vendedor.registrarCobro(E.clienteConCupo, totalPedido, `TRF-${id}`);
    await mostrarPaso(page, 'Vendedor · Cobro conciliado (FIFO): pedido pagado');
    await expect(vendedor.expedienteCliente(E.clienteConCupo)).toBeVisible();
    await page.waitForTimeout(2000);
    await vendedor.cerrarExpediente(E.clienteConCupo);
    await expect(await vendedor.filaVenta(guia)).toContainText('Pagado');
    await mostrarPaso(page, 'Fin · Pedido entregado y cobrado');
    await page.waitForTimeout(1500);
  });
});
