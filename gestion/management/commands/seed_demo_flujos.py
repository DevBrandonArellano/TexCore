"""
Escenario de datos para las pruebas E2E y los videos de Playwright (frontend/e2e/flujos).

Recorre el BPMN del giro del negocio (docs/diagramas-bpmn/TexCore_proceso_negocio.bpmn), así que
el escenario fuerza sus ramas: el producto del pedido no tiene stock (¿Hay stock? → No), la materia
prima no alcanza (¿Materia prima suficiente? → No) y la fórmula aún no está aprobada (¿Requiere
receta? → Sí). Además prepara un cliente sin cupo para el camino alterno de crédito rechazado.

Cada ejecución crea una sede demo NUEVA y limpia («Planta Demo N»), desactiva las anteriores y apunta
a ella los usuarios demo_<rol> de cada carril. Así cada grabación empieza desde el mismo estado sin
borrar datos protegidos (kárdex, auditoría).

La contraseña de los usuarios demo sale de la variable de entorno DEMO_FLUJOS_PASSWORD (obligatoria).

Uso:
  DEMO_FLUJOS_PASSWORD=... python manage.py seed_demo_flujos
Guía: docs/demos/FLUJOS_PLAYWRIGHT.md
"""

import os
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from gestion import middleware
from gestion.models import (
    Area,
    AreaProcessStep,
    ConfiguracionEmpaqueSede,
    CostoHoraMaquina,
    CustomUser,
    ProcessStep,
    Sede,
    TarifaOperario,
)
from gestion.services.materia_prima_service import MateriaPrimaService
from gestion.tests.factories import (
    AreaFactory,
    BodegaFactory,
    ClienteFactory,
    CustomUserFactory,
    DetalleFormulaFactory,
    FaseRecetaFactory,
    FormulaColorFactory,
    MaquinaFactory,
    ProductoFactory,
    ProveedorFactory,
    SedeFactory,
)
from inventory.models import MovimientoInventario, StockBodega
from inventory.utils import safe_get_or_create_stock

VARIABLE_CLAVE = "DEMO_FLUJOS_PASSWORD"
PREFIJO_SEDE = "Planta Demo"

# Carriles del BPMN (pool Interfibra S.A. — TexCore)
ROLES_FLUJO = (
    "vendedor",
    "jefe_planta",
    "bodeguero",
    "tintorero",
    "jefe_area",
    "operario",
    "empaquetado",
    "despacho",
)

AREA_TINTURA = "Tintura"
AREA_EMPAQUE = "Empaque"
AREA_GENERAL = "General"

# La máquina consume de la bodega de materia prima y deja el producto en la de producto terminado:
# el BPMN no tiene un paso de abastecimiento de la línea (seed_data sí lo simula con una transferencia).
BODEGA_MP = "Bodega Materia Prima"
BODEGA_QUIMICOS = "Bodega Químicos"
BODEGA_PT = "Bodega Producto Terminado"
BODEGAS = (BODEGA_MP, BODEGA_QUIMICOS, BODEGA_PT)

MATERIA_PRIMA = "DEMO-HILO-CRUDO"
PRODUCTO_TERMINADO = "DEMO-HILO-AZUL"
MERMA = "DEMO-MERMA-HILO"
QUIMICOS = ("DEMO-QMC-AZUL", "DEMO-QMC-FIJ", "DEMO-QMC-DET")

PESO_PEDIDO_KG = Decimal("200.000")
PRECIO_PRODUCTO = Decimal("12.000")
STOCK_MP_INICIAL_KG = Decimal("50.000")  # por debajo de PESO_PEDIDO_KG: obliga a recibir materia prima
STOCK_QUIMICOS_KG = Decimal("500.000")

FORMULA = "DEMO-AZUL-001"
MAQUINA = "Máquina Tintura Demo"
PROVEEDOR = "Hilanderías Demo S.A."
CLIENTE_CON_CUPO = "Textiles Demo S.A."
CLIENTE_SIN_CUPO = "Comercial Sin Cupo Demo"


class Command(BaseCommand):
    help = "Crea una sede demo limpia con el escenario del flujo del giro del negocio (E2E / videos Playwright)."

    # ------------------------------------------------------------------ main
    def handle(self, *args, **options):
        clave = os.environ.get(VARIABLE_CLAVE)
        if not clave:
            raise CommandError(f"Falta la variable de entorno {VARIABLE_CLAVE} (contraseña de los usuarios demo).")
        sede = self._sembrar(clave)
        self.stdout.write(self.style.SUCCESS(f"✓ Escenario demo listo en «{sede.nombre}»"))
        self.stdout.write("  Usuarios: " + ", ".join(f"demo_{rol}" for rol in ROLES_FLUJO))

    @transaction.atomic
    def _sembrar(self, clave):
        self._desactivar_sedes_anteriores()
        self.sede = SedeFactory(nombre=self._nombre_sede_libre(), location="Quito, Ecuador")
        self._crear_maestros()
        self._crear_usuarios(clave)
        self._crear_stock()
        self._crear_formula()
        self._crear_clientes()
        middleware._local.__dict__.pop("user", None)
        return self.sede

    # ------------------------------------------------------------------ sede
    def _desactivar_sedes_anteriores(self):
        Sede.objects.filter(nombre__startswith=PREFIJO_SEDE, status="activo").update(status="inactivo")

    def _nombre_sede_libre(self):
        numero = Sede.objects.filter(nombre__startswith=PREFIJO_SEDE).count() + 1
        while Sede.objects.filter(nombre=f"{PREFIJO_SEDE} {numero}").exists():
            numero += 1
        return f"{PREFIJO_SEDE} {numero}"

    def _actuar_como(self, usuario):
        """El AuditLog atribuye la acción a este usuario (igual que seed_data)."""
        middleware._local.user = usuario

    # ------------------------------------------------------------------ maestros
    def _crear_maestros(self):
        ConfiguracionEmpaqueSede.objects.get_or_create(
            sede=self.sede, defaults={"fundas_por_bano": 15, "conos_por_funda": 15}
        )
        self.areas = {
            nombre: AreaFactory(nombre=nombre, sede=self.sede) for nombre in (AREA_GENERAL, AREA_TINTURA, AREA_EMPAQUE)
        }
        self.bodegas = {nombre: BodegaFactory(nombre=nombre, sede=self.sede) for nombre in BODEGAS}
        self.proveedor = ProveedorFactory(nombre=PROVEEDOR, sede=self.sede)
        self.productos = self._crear_productos()
        self.maquina = MaquinaFactory(
            nombre=MAQUINA,
            area=self.areas[AREA_TINTURA],
            bodega_entrada=self.bodegas[BODEGA_MP],
            bodega_salida=self.bodegas[BODEGA_PT],
            producto_merma=self.productos[MERMA],
            bodega_merma=self.bodegas[BODEGA_PT],
        )
        self._crear_pasos_de_proceso()

    def _crear_productos(self):
        definiciones = [
            (MATERIA_PRIMA, "Hilo de Algodón Crudo", "materia_prima", "7.500"),
            (PRODUCTO_TERMINADO, "Hilo de Algodón Azul Demo", "hilo", str(PRECIO_PRODUCTO)),
            (MERMA, "Merma de Hilo (2da)", "subproducto", "3.000"),
            ("DEMO-QMC-AZUL", "Colorante Azul Reactivo", "quimico", "25.000"),
            ("DEMO-QMC-FIJ", "Fijador de Color", "quimico", "18.000"),
            ("DEMO-QMC-DET", "Detergente Industrial", "quimico", "12.000"),
        ]
        return {
            codigo: ProductoFactory(
                codigo=codigo,
                descripcion=descripcion,
                tipo=tipo,
                unidad_medida="kg",
                stock_minimo=Decimal("0"),
                precio_base=Decimal(precio),
                sede=self.sede,
            )
            for codigo, descripcion, tipo, precio in definiciones
        }

    def _crear_pasos_de_proceso(self):
        pasos_por_area = {
            AREA_TINTURA: ["Pre-tratamiento", "Teñido", "Secado"],
            AREA_EMPAQUE: ["Empaque", "Control de Calidad"],
        }
        for area, pasos in pasos_por_area.items():
            for orden, nombre in enumerate(pasos, start=1):
                paso, _ = ProcessStep.objects.get_or_create(name=nombre)
                AreaProcessStep.objects.get_or_create(
                    area=self.areas[area],
                    proceso=paso,
                    defaults={"orden": orden, "tipo_flujo": "secuencial", "es_bloqueante": True},
                )

    # ------------------------------------------------------------------ usuarios
    def _crear_usuarios(self, clave):
        self.usuarios = {rol: self._usuario_demo(rol, clave) for rol in ROLES_FLUJO}
        self.maquina.operarios.set([self.usuarios["operario"], self.usuarios["tintorero"]])
        self._crear_tarifas_y_costos()

    def _usuario_demo(self, rol, clave):
        username = f"demo_{rol}"
        usuario = CustomUser.objects.filter(username=username).first()
        if usuario is None:
            usuario = CustomUserFactory(
                username=username, first_name=rol.replace("_", " ").title(), last_name="Demo", sede=self.sede
            )
        usuario.set_password(clave)
        usuario.sede = self.sede
        usuario.area = self._area_de(rol)
        usuario.is_active = True
        usuario.save()
        usuario.groups.set([Group.objects.get_or_create(name=rol)[0]])
        usuario.bodegas_asignadas.set(list(self.bodegas.values()))
        return usuario

    def _area_de(self, rol):
        if rol in ("tintorero", "operario", "jefe_area"):
            return self.areas[AREA_TINTURA]
        if rol == "empaquetado":
            return self.areas[AREA_EMPAQUE]
        return self.areas[AREA_GENERAL]

    def _crear_tarifas_y_costos(self):
        hace_30 = (timezone.now() - timedelta(days=30)).date()
        for rol in ("tintorero", "operario", "empaquetado"):
            TarifaOperario.objects.create(
                operario=self.usuarios[rol],
                vigente_desde=hace_30,
                sede=self.sede,
                tipo_contrato="tiempo",
                tarifa_hora=Decimal("4.50"),
            )
        CostoHoraMaquina.objects.create(maquina=self.maquina, vigente_desde=hace_30, costo_hora=Decimal("6.00"))

    # ------------------------------------------------------------------ inventario
    def _crear_stock(self):
        bodeguero = self.usuarios["bodeguero"]
        self._actuar_como(bodeguero)
        MateriaPrimaService.registrar_entrada(
            proveedor=self.proveedor,
            producto=self.productos[MATERIA_PRIMA],
            lote_proveedor="LP-DEMO-001",
            cantidad_kg=STOCK_MP_INICIAL_KG,
            costo_unitario=Decimal("7.50"),
            bodega_recepcion=self.bodegas[BODEGA_MP],
            fecha_recepcion=timezone.localdate() - timedelta(days=7),
            usuario=bodeguero,
            numero_documento="FACT-DEMO-001",
        )
        for codigo in QUIMICOS:
            self._compra_inicial(self.productos[codigo], self.bodegas[BODEGA_QUIMICOS], STOCK_QUIMICOS_KG, bodeguero)

    def _compra_inicial(self, producto, bodega, cantidad, usuario):
        """Ingreso de químicos con su movimiento COMPRA en el kárdex (igual que seed_data)."""
        stock, _ = safe_get_or_create_stock(StockBodega, bodega=bodega, producto=producto, lote=None)
        stock.cantidad += cantidad
        stock._justificacion_auditoria = "Compra inicial de químicos (escenario demo)"
        stock.save()
        MovimientoInventario.objects.create(
            tipo_movimiento="COMPRA",
            producto=producto,
            bodega_destino=bodega,
            cantidad=cantidad,
            usuario=usuario,
            documento_ref="COMPRA-DEMO-QUIMICOS",
            saldo_resultante=stock.cantidad,
        )

    # ------------------------------------------------------------------ tintorería
    def _crear_formula(self):
        """Fórmula en pruebas: el tintorero la aprueba en el flujo (versión oficial)."""
        self._actuar_como(self.usuarios["tintorero"])
        formula = FormulaColorFactory(
            codigo=FORMULA,
            nombre_color="Azul Demo",
            description="Receta de tintura del escenario demo",
            tipo_sustrato="algodon",
            estado="en_pruebas",
            creado_por=self.usuarios["tintorero"],
            sede=self.sede,
        )
        fases = [
            ("pre_tratamiento", 1, 60, 30, [("DEMO-QMC-DET", "3.0")]),
            ("tintura", 2, 90, 90, [("DEMO-QMC-AZUL", "30.0"), ("DEMO-QMC-FIJ", "10.0")]),
        ]
        for nombre, orden, temperatura, tiempo, insumos in fases:
            fase = FaseRecetaFactory(
                formula=formula, nombre=nombre, orden=orden, temperatura=temperatura, tiempo=tiempo
            )
            for orden_adicion, (codigo, concentracion) in enumerate(insumos, start=1):
                DetalleFormulaFactory(
                    fase=fase,
                    producto=self.productos[codigo],
                    concentracion_gr_l=Decimal(concentracion),
                    orden_adicion=orden_adicion,
                )

    # ------------------------------------------------------------------ ventas
    def _crear_clientes(self):
        vendedor = self.usuarios["vendedor"]
        self._actuar_como(vendedor)
        total_pedido = PESO_PEDIDO_KG * PRECIO_PRODUCTO * Decimal("1.15")
        sufijo = f"{self.sede.pk:06d}"
        for nombre, limite, ruc in [
            (CLIENTE_CON_CUPO, total_pedido * 4, f"1790{sufijo}001"),
            (CLIENTE_SIN_CUPO, Decimal("100.000"), f"1791{sufijo}001"),
        ]:
            ClienteFactory(
                nombre_razon_social=nombre,
                ruc_cedula=ruc,
                direccion_envio="Av. Demo 123, Quito",
                limite_credito=limite.quantize(Decimal("0.001")),
                plazo_credito_dias=30,
                nivel_precio="normal",
                vendedor_asignado=vendedor,
                sede=self.sede,
            )
