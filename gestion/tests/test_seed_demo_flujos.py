"""
Pruebas de gestion/management/commands/seed_demo_flujos.py — escenario de datos para las
pruebas E2E y los videos de Playwright (flujo del giro del negocio, BPMN TexCore_proceso_negocio).

Cada ejecución crea una sede demo nueva y limpia, desactiva las anteriores y apunta a ella los
usuarios demo de cada carril del BPMN. Así cada grabación empieza desde el mismo estado.

Técnicas ISTQB aplicadas:
- Partición de equivalencia (EP): con / sin DEMO_FLUJOS_PASSWORD; primera ejecución / ejecución repetida.
- Análisis de valores límite (BVA): materia prima justo por debajo de lo requerido; cupo de crédito
  por debajo del total del pedido demo; producto terminado con stock 0.
- Transición de estados (STT): sede demo activa -> inactiva al sembrar una nueva.
"""

import os
from decimal import Decimal
from unittest import mock

from django.core.management import CommandError, call_command
from django.db.models import Sum
from django.test import TestCase

from gestion.management.commands import seed_demo_flujos as seed
from gestion.models import Cliente, CustomUser, FormulaColor, Maquina, Producto, Sede
from inventory.models import StockBodega

CLAVE = "ClaveDemoE2E-123"


def _sembrar():
    with mock.patch.dict(os.environ, {"DEMO_FLUJOS_PASSWORD": CLAVE}):
        call_command("seed_demo_flujos", stdout=open(os.devnull, "w"))
    return Sede.objects.filter(nombre__startswith=seed.PREFIJO_SEDE).order_by("-id").first()


def _stock(sede, codigo):
    total = StockBodega.objects.filter(producto__sede=sede, producto__codigo=codigo).aggregate(t=Sum("cantidad"))["t"]
    return total or Decimal("0")


class SeedDemoFlujosCredencialesTest(TestCase):
    def test_seed_demo_flujos_dado_sin_password_en_entorno_cuando_ejecuta_entonces_falla_sin_crear_nada(self):
        entorno = {k: v for k, v in os.environ.items() if k != "DEMO_FLUJOS_PASSWORD"}
        with mock.patch.dict(os.environ, entorno, clear=True):
            with self.assertRaisesMessage(CommandError, "DEMO_FLUJOS_PASSWORD"):
                call_command("seed_demo_flujos", stdout=open(os.devnull, "w"))
        self.assertFalse(Sede.objects.filter(nombre__startswith=seed.PREFIJO_SEDE).exists())

    def test_seed_demo_flujos_dado_password_en_entorno_cuando_ejecuta_entonces_usuarios_usan_esa_clave(self):
        _sembrar()
        for rol in seed.ROLES_FLUJO:
            usuario = CustomUser.objects.get(username=f"demo_{rol}")
            self.assertTrue(usuario.check_password(CLAVE), rol)


class SeedDemoFlujosEscenarioTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.sede = _sembrar()

    def test_seed_demo_flujos_dado_primera_ejecucion_cuando_termina_entonces_crea_sede_demo_activa(self):
        self.assertIsNotNone(self.sede)
        self.assertEqual(self.sede.status, "activo")

    def test_seed_demo_flujos_dado_roles_del_bpmn_cuando_termina_entonces_hay_un_usuario_por_carril_en_la_sede(self):
        for rol in seed.ROLES_FLUJO:
            usuario = CustomUser.objects.get(username=f"demo_{rol}")
            self.assertEqual(usuario.sede, self.sede, rol)
            self.assertEqual(list(usuario.groups.values_list("name", flat=True)), [rol])
            self.assertTrue(usuario.bodegas_asignadas.exists(), rol)

    def test_seed_demo_flujos_dado_producto_del_pedido_cuando_termina_entonces_no_tiene_stock(self):
        self.assertEqual(_stock(self.sede, seed.PRODUCTO_TERMINADO), Decimal("0"))

    def test_seed_demo_flujos_dado_materia_prima_cuando_termina_entonces_no_alcanza_para_la_orden(self):
        disponible = _stock(self.sede, seed.MATERIA_PRIMA)
        self.assertGreater(disponible, Decimal("0"))
        self.assertLess(disponible, seed.PESO_PEDIDO_KG)

    def test_seed_demo_flujos_dado_quimicos_de_la_formula_cuando_termina_entonces_tienen_stock(self):
        for codigo in seed.QUIMICOS:
            self.assertGreater(_stock(self.sede, codigo), Decimal("0"), codigo)

    def test_seed_demo_flujos_dado_formula_demo_cuando_termina_entonces_esta_en_pruebas_con_fases(self):
        formula = FormulaColor.objects.get(sede=self.sede, codigo=seed.FORMULA)
        self.assertEqual(formula.estado, "en_pruebas")
        self.assertTrue(formula.fases.exists())

    def test_seed_demo_flujos_dado_clientes_cuando_termina_entonces_uno_tiene_cupo_y_otro_no(self):
        total_pedido = seed.PESO_PEDIDO_KG * seed.PRECIO_PRODUCTO * Decimal("1.15")
        con_cupo = Cliente.objects.get(sede=self.sede, nombre_razon_social=seed.CLIENTE_CON_CUPO)
        sin_cupo = Cliente.objects.get(sede=self.sede, nombre_razon_social=seed.CLIENTE_SIN_CUPO)
        self.assertGreaterEqual(con_cupo.limite_credito, total_pedido)
        self.assertLess(sin_cupo.limite_credito, total_pedido)

    def test_seed_demo_flujos_dado_maquina_de_tintura_cuando_termina_entonces_tiene_al_operario_asignado(self):
        maquina = Maquina.objects.get(area__sede=self.sede, nombre=seed.MAQUINA)
        self.assertEqual(maquina.estado, "operativa")
        self.assertIn(CustomUser.objects.get(username="demo_operario"), maquina.operarios.all())

    def test_seed_demo_flujos_dado_maquina_cuando_termina_entonces_consume_de_la_bodega_con_materia_prima(self):
        maquina = Maquina.objects.get(area__sede=self.sede, nombre=seed.MAQUINA)
        self.assertEqual(maquina.bodega_entrada.nombre, seed.BODEGA_MP)
        self.assertTrue(
            StockBodega.objects.filter(
                bodega=maquina.bodega_entrada, producto__codigo=seed.MATERIA_PRIMA, cantidad__gt=0
            ).exists()
        )
        self.assertEqual(maquina.bodega_salida.nombre, seed.BODEGA_PT)

    def test_seed_demo_flujos_dado_precio_base_cuando_termina_entonces_el_producto_tiene_el_precio_del_pedido(self):
        producto = Producto.objects.get(sede=self.sede, codigo=seed.PRODUCTO_TERMINADO)
        self.assertEqual(producto.precio_base, seed.PRECIO_PRODUCTO)


class SeedDemoFlujosRepeticionTest(TestCase):
    def test_seed_demo_flujos_dado_segunda_ejecucion_cuando_termina_entonces_crea_sede_nueva_y_desactiva_la_anterior(self):
        primera = _sembrar()
        segunda = _sembrar()
        self.assertNotEqual(primera.pk, segunda.pk)
        primera.refresh_from_db()
        self.assertEqual(primera.status, "inactivo")
        self.assertEqual(segunda.status, "activo")

    def test_seed_demo_flujos_dado_segunda_ejecucion_cuando_termina_entonces_no_duplica_usuarios_y_los_mueve(self):
        _sembrar()
        segunda = _sembrar()
        for rol in seed.ROLES_FLUJO:
            self.assertEqual(CustomUser.objects.filter(username=f"demo_{rol}").count(), 1)
            self.assertEqual(CustomUser.objects.get(username=f"demo_{rol}").sede, segunda)

    def test_seed_demo_flujos_dado_segunda_ejecucion_cuando_termina_entonces_la_sede_nueva_empieza_limpia(self):
        _sembrar()
        segunda = _sembrar()
        self.assertEqual(_stock(segunda, seed.PRODUCTO_TERMINADO), Decimal("0"))
        self.assertEqual(FormulaColor.objects.get(sede=segunda, codigo=seed.FORMULA).estado, "en_pruebas")
