import type { Page } from '@playwright/test';

const ID_ROTULO = 'e2e-rotulo-paso';

/**
 * Muestra en pantalla el nombre del paso del flujo (tarea del BPMN) para que quede en el video.
 * El rótulo se reemplaza en cada llamada y no recibe clics (pointer-events: none).
 * Si la página navega, hay que volver a llamarlo.
 */
export async function mostrarPaso(page: Page, titulo: string): Promise<void> {
  await page.evaluate(
    ({ id, texto }) => {
      let rotulo = document.getElementById(id);
      if (!rotulo) {
        rotulo = document.createElement('div');
        rotulo.id = id;
        rotulo.setAttribute('aria-hidden', 'true');
        Object.assign(rotulo.style, {
          position: 'fixed',
          top: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: '2147483647',
          padding: '10px 24px',
          borderRadius: '10px',
          background: 'rgba(15, 23, 42, 0.88)',
          color: '#ffffff',
          font: '600 22px system-ui, sans-serif',
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.3)',
          pointerEvents: 'none',
        });
        document.body.appendChild(rotulo);
      }
      rotulo.textContent = texto;
    },
    { id: ID_ROTULO, texto: titulo },
  );
}
