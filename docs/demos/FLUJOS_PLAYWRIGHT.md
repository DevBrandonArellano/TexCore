# Flujos de trabajo con Playwright (E2E y videos para presentaciones)

Playwright recorre la aplicación real en un navegador, como lo haría el personal de la planta, y
graba en video cada flujo de trabajo. Lo usamos para dos cosas:

1. **Mostrar los flujos del negocio** en presentaciones (videos con el nombre de cada paso en pantalla).
2. **Probar el sistema de punta a punta** (pruebas E2E: navegador → Vite → `/api` → Django → SQL Server).

Se eligió Playwright frente a Cypress y Selenium IDE porque graba video sin configuración extra,
permite un navegador por rol en el mismo flujo (TexCore usa RBAC con varios carriles del BPMN) y
está en TypeScript, igual que el frontend.

## Estado por fases

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Instalación en host y Docker, configuración de video, prueba de humo del login | ✅ |
| 2 | Flujo del giro del negocio (BPMN `TexCore_proceso_negocio`), con escenario demo y un video por carril | ✅ |
| 3+ | Ventas, despacho, etiquetas, bodeguero, … | Pendiente |

## Estructura

```
frontend/
  playwright.config.ts      configuración (video 1920x1080, slowMo, reporte HTML, trace)
  tsconfig.e2e.json         tipos de las pruebas E2E (npm run typecheck:e2e)
  .env.e2e.example          variables; se copia a .env.e2e (fuera de git)
  e2e/
    pages/                  Page Objects: una clase por pantalla o dashboard (LoginPage, VendedorPage,
                            BodegueroPage, JefePlantaPage, TintoreroPage, JefeAreaPage, OperarioPage,
                            EmpaquetadoPage, DespachoPage; comun.ts con lo compartido)
    fixtures/roles.ts       fixture «carriles»: un navegador con sesión por rol y un video por carril
    helpers/entorno.ts      credencialesDe(rol): lee E2E_<ROL>_USER y E2E_<ROL>_PASSWORD
    helpers/rotulo.ts       mostrarPaso(page, titulo): rótulo en pantalla para el video
    flujos/escenario.ts     datos del escenario demo (deben coincidir con seed_demo_flujos)
    flujos/giro-negocio.spec.ts  flujo del giro del negocio (Fase 2)
    smoke/login.spec.ts     prueba de humo del login
```

Las pruebas E2E viven fuera de `src/`: Vitest las excluye (`vite.config.ts`), no cuentan en la
cobertura de Vitest y tienen su propio `tsconfig`.

## Instalación en el host (para ver en vivo y grabar)

Requiere Node 24 (la misma versión mayor que `frontend/Dockerfile.dev`):

```bash
# 1. Node con nvm (sin sudo)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.nvm/nvm.sh && nvm install 24

# 2. Dependencias del frontend y navegador de Playwright
cd frontend
npm install
npx playwright install chromium
sudo env PATH="$PATH" npx playwright install-deps chromium   # librerías del sistema (una vez)

# 3. Variables
cp .env.e2e.example .env.e2e    # y completar las credenciales
```

En desarrollo, las credenciales de los carriles del flujo son los usuarios `demo_<rol>` del
escenario demo (ver [Escenario demo](#escenario-demo-seed_demo_flujos)), con la contraseña de
`DEMO_FLUJOS_PASSWORD`. Para el rol admin de la prueba de humo se usa `user_admin_sistemas`, de
`python manage.py seed_data`.

> **Espacio en disco:** el modo host ocupa ~1,3 GB (Node, Chromium, caché de npm) y la imagen
> Docker de Playwright ~3,7 GB. En una VM con poco disco se puede usar solo el modo host.

> Si `npm install` falla con `EACCES` sobre `frontend/node_modules`, es porque Docker creó esa
> carpeta vacía como `root` al montar el volumen del contenedor `frontend`. Se corrige con
> `sudo chown $USER:$USER frontend/node_modules`; el contenedor usa su propio volumen y no se ve afectado.

## Variables (`frontend/.env.e2e`)

| Variable | Uso |
|---|---|
| `E2E_BASE_URL` | URL del frontend. Host: `http://localhost:5173`. En Docker la fija el compose (`http://frontend:5173`). |
| `E2E_<ROL>_USER` / `E2E_<ROL>_PASSWORD` | Credenciales por rol (`E2E_ADMIN_USER`, `E2E_VENDEDOR_USER`, …). Nunca se escriben en el código. |
| `DEMO_FLUJOS_PASSWORD` | Contraseña de los usuarios `demo_<rol>`. La recibe `seed_demo_flujos` y debe ser la misma de los `E2E_<ROL>_PASSWORD` del flujo. |
| `E2E_GRABAR` | `1` = video, trace y capturas de todas las pruebas. Vacío = solo de las que fallan. |
| `E2E_SLOWMO` | Pausa entre acciones en ms, para que el video se pueda seguir (p. ej. `600`). |

## Comandos (desde `frontend/`, con el stack Docker levantado)

```bash
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml up -d   # (desde la raíz)

npm run e2e            # corre las pruebas sin ventana
npm run e2e:headed     # se ve el navegador
npm run e2e:ui         # modo interactivo de Playwright (elegir y repetir pasos)
npm run e2e:video      # graba: video + trace + capturas, con slowMo 600 ms (E2E_SLOWMO lo cambia); sin ventana
npm run e2e:report     # abre el reporte HTML con los videos y el Trace Viewer
npm run e2e:codegen    # navegas a mano y Playwright escribe el código
npm run typecheck:e2e  # tipos de las pruebas E2E
```

Resultados: los videos (`.webm`) y traces quedan en `frontend/test-results/` y el reporte en
`frontend/playwright-report/`. Ambas carpetas están en `.gitignore`.

> **Los PDF del flujo (etiqueta y nota de venta) solo se guardan en el reporte HTML** de
> `playwright-report/`. No pases `--reporter=line` al grabar: el reporte no se regenera y los PDF
> serían de la corrida anterior. Los videos de la última corrida también están, con un hash en el
> nombre, en `test-results/<prueba>/attachments/`.

> **Grabar siempre sin ventana (headless).** Con `--headed` en una pantalla menor a 1920x1080 la
> ventana no cabe y el video solo captura la parte visible (media página, el resto en gris).
> `e2e:video` no usa `--headed`: el navegador tiene siempre los 1920x1080 completos.

En el flujo del giro del negocio hay **un video por carril y por paso**, adjunto al reporte con el
nombre `NN-rol` (`01-vendedor`, `02-bodeguero`, `03-jefe_planta`, …). La fixture cierra los
navegadores al terminar cada paso, así que los videos no tienen tiempos muertos mientras trabajan
los otros carriles. El reporte guarda su copia y se borra la carpeta original para no duplicar espacio.

Cada video se puede convertir a MP4 para las diapositivas con
`ffmpeg -i video.webm -c:v libx264 video.mp4`.

## Ejecución en Docker (reproducible, sin instalar nada)

El servicio `e2e` de `infrastructure/docker/docker-compose.yml` usa la imagen oficial
`mcr.microsoft.com/playwright` con **la misma versión** que `@playwright/test` en
`frontend/package.json` (hoy 1.65.1). Está en el perfil `e2e`, así que no se levanta con `up`.

```bash
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml --profile e2e run --rm e2e
# grabar también en Docker:
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml --profile e2e run --rm -e E2E_GRABAR=1 -e E2E_SLOWMO=600 e2e
```

- Corre sin ventana (headless); los videos y el reporte quedan en `frontend/` del host.
- Usa su propio volumen `e2e_node_modules`: la imagen es Ubuntu (glibc) y la del frontend es Alpine.
- Lee las credenciales del mismo `frontend/.env.e2e`.
- Corre como `root`, pero al terminar devuelve `test-results/` y `playwright-report/` al usuario del
  host (`E2E_UID`/`E2E_GID`, por defecto 1000) y conserva el código de salida de las pruebas.
- Vite acepta el host `frontend` gracias a `server.allowedHosts` en `vite.config.ts`.

**Al actualizar Playwright**, hay que cambiar a la vez la versión exacta en `frontend/package.json`
y el tag y digest de la imagen en el compose.

## Escenario demo (`seed_demo_flujos`)

El flujo consume sus datos: deja stock, órdenes, despachos y cobros. Por eso **se siembra el
escenario antes de cada corrida o grabación**:

```bash
# desde la raíz, con el stack levantado; la contraseña es la DEMO_FLUJOS_PASSWORD de frontend/.env.e2e
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml exec \
  -e DEMO_FLUJOS_PASSWORD="$(grep '^DEMO_FLUJOS_PASSWORD=' frontend/.env.e2e | cut -d= -f2-)" \
  backend python manage.py seed_demo_flujos
```

- Cada ejecución crea una sede nueva y limpia, «Planta Demo N», y desactiva las anteriores. **No
  borra nada**: el kárdex y la auditoría están protegidos, así que se empieza de cero en otra sede.
- Crea o reutiliza los usuarios `demo_vendedor`, `demo_jefe_planta`, `demo_bodeguero`,
  `demo_tintorero`, `demo_jefe_area`, `demo_operario`, `demo_empaquetado` y `demo_despacho`, y los
  mueve a la sede nueva.
- Sin `DEMO_FLUJOS_PASSWORD` el comando falla sin crear nada.

El escenario fuerza las ramas del BPMN:

| Dato | Valor | Rama del BPMN |
|---|---|---|
| Producto del pedido | `DEMO-HILO-AZUL` «Hilo de Algodón Azul Demo», 12 USD/kg, sin stock | ¿Hay stock? → **No** |
| Materia prima | `DEMO-HILO-CRUDO`, 50 kg para un pedido de 200 kg | ¿Materia prima suficiente? → **No** |
| Fórmula | `DEMO-AZUL-001` en pruebas, con fases de pre-tratamiento y tintura | ¿Requiere receta? → **Sí** |
| Clientes | «Textiles Demo S.A.» con cupo y «Comercial Sin Cupo Demo» sin cupo | Crédito aprobado / rechazado |

Además crea las áreas Tintura, Empaque y General; las bodegas de materia prima, químicos y producto
terminado; los químicos con stock; la «Máquina Tintura Demo» con su operario; y las tarifas y costos
por hora. Si cambian estos datos, hay que cambiar también `frontend/e2e/flujos/escenario.ts`.

## Flujo del giro del negocio (Fase 2)

`frontend/e2e/flujos/giro-negocio.spec.ts` recorre el camino principal del BPMN
`docs/diagramas-bpmn/TexCore_proceso_negocio.bpmn`. Cada paso es un `test.step()` con el nombre de su
tarea del BPMN en pantalla (`mostrarPaso`). Técnica ISTQB: transición de estados (STT) del pedido y la OP.

| # | Tarea del BPMN | Rol | Qué se verifica |
|---|---|---|---|
| 1 | Registrar pedido de venta · Validar crédito y precio base | Vendedor | Pedido de 200 kg creado |
| 2 | ¿Hay stock? No → Calcular MRP y necesidad de producción | Bodeguero | El producto aparece en la necesidad de producción |
| 3 | Crear orden de producción | Jefe de Planta | OP en estado **Pendiente** |
| 4 | Formular y aprobar receta | Tintorero | Versión oficial 1 de la fórmula |
| 5 | Completar la OP · ¿Materia prima suficiente? No | Jefe de Planta | Requisitos de materiales muestra «Falta» |
| 6 | Recibir materia prima (F0-001) | Bodeguero | Recepción de 300 kg |
| 7 | Asignar máquina y operario | Jefe de Área | OP **En Proceso** |
| 8 | Registrar avance → lote y kárdex | Operario | Lote `OP-…-L1` de 100 kg |
| 9 | Pesar, empaquetar e imprimir etiqueta QR | Empaquetado | Bulto `OP-…-B2` en el historial; etiqueta PDF adjunta |
| 10 | Revisar calidad · ¿Peso alcanzado? Sí | Jefe de Área / Jefe de Planta | Lotes conformes; OP **Finalizada** |
| 11 | Escanear bultos · Confirmar salida | Despacho | 200/200 kg; nota de venta PDF adjunta |
| 12 | Registrar cobro · Conciliar pago (FIFO) | Vendedor | Pedido **Pagado** |

Cada fila es un `test.step` del spec. Los códigos de la OP, la guía y los lotes llevan un sufijo único por corrida
(`idCorrida()`), así que no chocan entre grabaciones.

**Diferencias con el BPMN** (manda la aplicación):
- El MRP lo ejecuta el Bodeguero: el Jefe de Planta no tiene permiso de MRP.
- «¿Materia prima suficiente?» se ve por orden (Requisitos de materiales), así que la recepción
  ocurre después de crear y completar la OP.
- La OP no se vincula al pedido desde la interfaz: se produce el mismo producto del pedido.
- «Finalizar orden de producción» es automático al alcanzar el peso requerido.

Se corre con `npm run e2e -- flujos/giro-negocio.spec.ts` (unos 2 minutos sin grabar) o se graba
con `npm run e2e:video -- flujos/giro-negocio.spec.ts`.

## Cómo agregar un flujo nuevo

1. **Page Object** en `e2e/pages/`, una clase por dashboard, con selectores accesibles
   (`getByRole`, `getByLabel`), igual que Testing Library en las pruebas unitarias.
2. **Spec** en `e2e/flujos/<flujo>.spec.ts`, con un `test.step()` por tarea del BPMN y
   `mostrarPaso(page, 'Paso N · <tarea>')` al inicio de cada una, para que el nombre quede en el video.
3. **Nombre ISTQB**: `test_[objeto]_dado_[contexto]_cuando_[acción]_entonces_[resultado]`.
4. **Credenciales** del rol en `.env.e2e` (`E2E_<ROL>_USER` / `E2E_<ROL>_PASSWORD`) y en
   `.env.e2e.example` sin la contraseña.
5. Agregar el flujo a `docs/matriz_trazabilidad_pruebas.md`.
