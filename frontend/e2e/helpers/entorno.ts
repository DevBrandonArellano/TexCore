/**
 * Lectura de credenciales de las pruebas E2E desde variables de entorno (`.env.e2e`).
 * Nunca se escriben credenciales en el código (CLAUDE.md §4.8).
 */
export interface Credenciales {
  usuario: string;
  contrasena: string;
}

function variableRequerida(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(
      `Falta la variable de entorno ${nombre}. Copia frontend/.env.e2e.example a frontend/.env.e2e y complétala.`,
    );
  }
  return valor;
}

/** Credenciales del rol: lee `E2E_<ROL>_USER` y `E2E_<ROL>_PASSWORD` (rol en mayúsculas). */
export function credencialesDe(rol: string): Credenciales {
  const prefijo = `E2E_${rol.toUpperCase()}`;
  return {
    usuario: variableRequerida(`${prefijo}_USER`),
    contrasena: variableRequerida(`${prefijo}_PASSWORD`),
  };
}
