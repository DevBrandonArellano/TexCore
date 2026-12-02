# Documentación de la Configuración de Docker en TexCore

> [!NOTE]
> TexCore corre en **contenedores Linux** en todas las plataformas; en Windows, con Docker Desktop y WSL 2. Desarrollo: `scripts/deploy/deploy.sh` o `.ps1` (`infrastructure/docker/docker-compose.yml`). Producción: `scripts/deploy_production.sh` o `.ps1` y [GUIA_DESPLIEGUE.md](GUIA_DESPLIEGUE.md).

Este documento detalla la arquitectura de la contenerización de la aplicación TexCore, explicando las decisiones tomadas y las mejores prácticas implementadas para garantizar un entorno robusto, seguro y portable tanto para desarrollo como para producción.

---

## Resumen de Mejoras Implementadas

La configuración original de Docker presentaba varios problemas de portabilidad, seguridad y eficiencia. Se realizó una auditoría y refactorización completa, resultando en las siguientes mejoras clave:

1.  **Seguridad Mejorada:**
    *   **Usuario No-Root:** El contenedor del backend de producción ahora se ejecuta como un usuario sin privilegios (`appuser`), reduciendo drásticamente la superficie de ataque en caso de que la aplicación sea comprometida.
    *   **Contexto de Build Limpio:** Se introdujo un archivo `.dockerignore` exhaustivo para prevenir que archivos sensibles (como `.git`, `.env`) o innecesarios (`node_modules`, `venv`) se copien en las imágenes de Docker, evitando fugas de información y reduciendo su tamaño.

2.  **Eficiencia y Rendimiento:**
    *   **Cacheo de Capas Optimizado:** Los `Dockerfile` fueron reestructurados para copiar primero los archivos de dependencias (`requirements.txt`, `package.json`) e instalarlas, antes de copiar el resto del código fuente. Esto aprovecha el cacheo de capas de Docker, acelerando significativamente las reconstrucciones cuando solo cambia el código.
    *   **Imágenes Ligeras:** Gracias al `.dockerignore` y a la optimización de los `Dockerfile`, las imágenes generadas son más pequeñas, rápidas de construir y de desplegar.

3.  **Robustez y Portabilidad:**
    *   **Proceso de Inicio Automatizado y Predecible:** Se implementó un script de entrada (`entrypoint.sh`) para el servicio de backend que orquesta la secuencia de inicio de forma robusta. Este script asegura que los servicios dependientes (como la base de datos) estén disponibles, crea la base de datos si no existe, aplica las migraciones y prepara el entorno antes de lanzar la aplicación. Esto elimina la necesidad de ejecutar comandos manuales tras el inicio y garantiza una experiencia de desarrollo consistente.
    *   **Gestión de `node_modules` Aislada:** Se simplificó y corrigió el montaje de volúmenes del frontend en desarrollo para usar un patrón estándar que aísla la carpeta `node_modules` dentro del contenedor, evitando conflictos con el sistema de archivos del host, una fuente común de problemas de portabilidad.
    *   **Scripts Compatibles con Múltiples Plataformas:** Se ha asegurado que los scripts de shell (`.sh`) sean compatibles con entornos Unix-like (como los contenedores de Docker) incluso cuando se desarrollan en Windows, solucionando problemas comunes de finales de línea (CRLF vs LF).

4.  **Claridad y Mantenibilidad:**
    *   **Eliminación de Redundancia:** Se eliminó un `Dockerfile` de producción para el frontend que no se utilizaba, haciendo que `nginx/Dockerfile` sea la única fuente de verdad para la construcción del frontend y el proxy en producción.
    *   **Estrategia de Estáticos Centralizada:** Se implementó una estrategia clara para los archivos estáticos de Django en producción, usando un volumen compartido (`prod_django_static`) para que Nginx pueda servirlos eficientemente, corrigiendo el problema que impedía el funcionamiento del panel de administración.

---

## Arquitectura del Entorno de Desarrollo

El entorno de desarrollo (`docker-compose.yml`) está optimizado para la agilidad y la facilidad de uso.

-   **Backend:**
    -   Usa el `Dockerfile` base, que solo instala las dependencias de Python y del sistema.
    -   El código fuente se monta a través de un volumen (`.:/app`), permitiendo recarga en caliente instantánea al guardar cambios.
    -   El `command` ejecuta el script `entrypoint.sh`, que automatiza todo el proceso de inicialización del servicio (ver "Proceso de Inicio del Backend").

-   **Frontend:**
    -   Usa `frontend/Dockerfile.dev` para instalar las dependencias de Node.js.
    -   El código fuente se monta con un volumen (`./frontend:/app`).
    -   Un segundo volumen nombrado (`frontend_node_modules`) se usa para `/app/node_modules`, previniendo conflictos.

-   **E2E (Playwright), opcional:**
    -   Servicio `e2e` en el perfil `e2e`: no se levanta con `docker compose up`, solo con
        `docker compose --env-file .env -f infrastructure/docker/docker-compose.yml --profile e2e run --rm e2e`.
    -   Imagen oficial `mcr.microsoft.com/playwright`, fijada por tag y digest a la misma versión que
        `@playwright/test` en `frontend/package.json`.
    -   Monta `./frontend:/app` con su propio volumen `e2e_node_modules` (la imagen es Ubuntu/glibc y la del frontend es Alpine/musl) y entra al frontend por `http://frontend:5173`.
    -   Videos y reportes quedan en `frontend/test-results/` y `frontend/playwright-report/`. Guía: `docs/demos/FLUJOS_PLAYWRIGHT.md`.

---

## Proceso de Inicio del Backend (`entrypoint.sh`)

Para garantizar un inicio consistente y sin errores, el contenedor del backend utiliza un script de entrada que realiza las siguientes tareas en orden:

1.  **Creación de Directorio de Logs:** Asegura que la carpeta `/app/logs` exista antes de que Django intente escribir en ella.
2.  **Espera de la Base de Datos:** Utiliza el script `wait-for-it.sh` para pausar la ejecución hasta que el contenedor de la base de datos (`db`) esté listo para aceptar conexiones.
3.  **Creación de la Base de Datos:** Ejecuta `create_db.py`, un script de Python que se conecta a la instancia de SQL Server y crea la base de datos (`texcore_db` por defecto) si esta no existe. Esto soluciona la necesidad de crearla manualmente.
4.  **Aplicación de Migraciones:** Una vez que la base de datos está lista y creada, ejecuta `python manage.py migrate` para asegurar que el esquema esté actualizado con los modelos de Django.
5.  **Inicio del Servidor:** Finalmente, inicia el servidor de desarrollo de Django, que queda a la espera de peticiones.

Este proceso automatizado es fundamental para la fiabilidad del entorno de desarrollo.

---

## Arquitectura del Entorno de Producción

El entorno de producción (`docker-compose.prod.yml`) está optimizado para seguridad, rendimiento y escalabilidad.

-   **Backend (`Dockerfile.prod`):**
    -   Construye una imagen optimizada y auto-contenida.
    -   Crea un **usuario no-root (`appuser`)** para ejecutar la aplicación.
    -   Utiliza `pip wheel` para un cacheo de dependencias más eficiente.
    -   Ejecuta `collectstatic` para reunir todos los archivos estáticos de Django en un directorio específico (`/home/appuser/app/staticfiles`). Este directorio se monta en un volumen.
    -   Utiliza `gunicorn` como servidor de aplicaciones WSGI para manejar múltiples peticiones concurrentes.

-   **Nginx (`nginx/Dockerfile`):**
    -   Utiliza una **construcción multi-etapa**:
        1.  **Etapa `builder`:** Instala Node.js, copia el código del frontend y lo compila para producción (`npm run build`).
        2.  **Etapa final:** Usa una imagen limpia de `nginx:alpine`, elimina la configuración por defecto y copia la configuración personalizada (`nginx.conf`).
    -   Copia los archivos estáticos del frontend desde la etapa `builder`.
    -   El contenedor de Nginx es el único punto de entrada a la aplicación.
    -   **Monta dos volúmenes de solo lectura:**
        1.  `./nginx/certs`: Para los certificados SSL.
        2.  `prod_django_static`: Para servir los archivos estáticos del backend (ej. Admin) directamente y de forma eficiente.

-   **Flujo de Peticiones en Producción:**
    1.  El usuario accede vía HTTPS. Nginx maneja la terminación SSL.
    2.  Si la URL es `/api/...`, Nginx actúa como proxy reverso, enviando la petición al backend (Gunicorn).
    3.  Si la URL es `/static/...`, Nginx sirve los archivos estáticos de Django desde el volumen compartido.
    4.  Para cualquier otra URL, Nginx sirve la aplicación de React (SPA).

-   **Dimensionamiento de CPU/RAM (`DB_CPUS`, `DB_MEMORY_LIMIT_MB`, `BACKEND_CPUS`,
    `BACKEND_MEMORY_LIMIT_MB`, `BACKEND_WORKERS` en `.env`):** ver
    [Requisitos de Infraestructura](REQUISITOS_INFRAESTRUCTURA.md) para la configuración de 100
    y 250 usuarios medida con 3 años de datos (8-oct-2026), el tamaño de la máquina virtual y
    por qué la fórmula clásica `workers = 2×CPU+1` se queda corta para este tráfico.

---

## Solución de Problemas Comunes

### Errores de `bash\r` o `sh\r` en Windows

Si al levantar los contenedores observas un error como `env: ‘bash\r’: No such file or directory`, se debe a los finales de línea de Windows (CRLF) en los archivos de script (`.sh`).

Git en Windows a veces convierte automáticamente los finales de línea. Para evitar esto y asegurar que los scripts siempre tengan el formato correcto (LF), se recomienda configurar Git para que no altere los finales de línea en el proyecto. Puedes hacerlo ejecutando el siguiente comando en tu terminal:

```bash
git config core.autocrlf false
```

Después de ejecutar este comando, clona el repositorio de nuevo o asegúrate de que los archivos `entrypoint.sh` y `wait-for-it.sh` tengan los finales de línea correctos (LF), lo cual puede hacerse en editores como VS Code.

### Variables de Entorno Faltantes

**Síntoma:** El servicio `db` se inicia e inmediatamente se detiene. `docker-compose` muestra una advertencia sobre `DB_PASSWORD`.

**Solución:** Asegúrate de tener un archivo `.env` creado desde el ejemplo:
```bash
cp .env.example .env
```

### Django Crash al arrancar (`ImproperlyConfigured`)

**Síntoma:** El backend crashea inmediatamente con `ImproperlyConfigured: Set the SECRET_KEY / CORS_ALLOWED_ORIGINS / CSRF_TRUSTED_ORIGINS environment variable`.

**Causa:** `settings.py` usa `get_env_variable()` (fail-fast) — estas tres variables son obligatorias. Si `.env` no existe o no las contiene, Django no arranca.

**Solución desarrollo local:**
1. Crea `.env` desde el ejemplo: `cp .env.example .env`
2. Verifica que `CORS_ALLOWED_ORIGINS` y `CSRF_TRUSTED_ORIGINS` incluyan el origen de Vite: `http://localhost:5173`
3. Asegúrate de que `manage.py` cargue `.env` (y no `.env.test` que tiene `:3000`)

**Solución en producción:** las tres variables están en `.env.prod` (ver `.env.prod.example`).

### `docker-compose` (v1) no reconocido

**Síntoma:** `The term 'docker-compose' is not recognized` o `docker-compose: command not found`.

**Causa:** Docker moderno solo incluye `docker compose` (v2, con espacio); los scripts del proyecto usan siempre v2.

**Solución:** instalar Docker Desktop o el plugin Compose 2.21 o superior (necesario para `up --wait-timeout`).

### Diagnóstico General de Docker

Si encuentras problemas con un contenedor, sigue estos pasos:

1.  **Revisar Logs:**
    ```bash
    docker compose logs <nombre_servicio>
    ```

2.  **Verificar Variables:** Asegúrate de que todas las variables requeridas en `.env` estén definidas.

3.  **Reconstruir Imagen:** Si cambiaste el `Dockerfile` o dependencias:
    ```bash
    docker compose up --build
    ```

4.  **Inspeccionar Contenedor:** Entra al shell para depurar:
    ```bash
    docker compose exec <nombre_servicio> /bin/bash
    ```