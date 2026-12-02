/**
 * Datos del escenario demo que siembra `python manage.py seed_demo_flujos`
 * (gestion/management/commands/seed_demo_flujos.py). Si cambian allá, cambian aquí.
 */
export const ESCENARIO = {
  clienteConCupo: 'Textiles Demo S.A.',
  clienteSinCupo: 'Comercial Sin Cupo Demo',
  proveedor: 'Hilanderías Demo S.A.',
  materiaPrima: 'Hilo de Algodón Crudo',
  productoTerminado: 'Hilo de Algodón Azul Demo',
  formula: 'DEMO-AZUL-001',
  maquina: 'Máquina Tintura Demo',
  operario: 'demo_operario',
  areaTintura: 'Tintura',
  bodegaMateriaPrima: 'Bodega Materia Prima',
  bodegaQuimicos: 'Bodega Químicos',
  bodegaProductoTerminado: 'Bodega Producto Terminado',
  pesoPedidoKg: 200,
  /** Recepción F0-001: con los 50 kg sembrados cubre lo que falta para la orden. */
  recepcionKg: 300,
} as const;

/** Sufijo único por corrida: los códigos de OP, guía y lote no se repiten entre grabaciones. */
export function idCorrida(): string {
  return Date.now().toString(36).toUpperCase().slice(-5);
}
