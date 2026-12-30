from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AbonoPrestamo, Persona, Prestamo

TEST_USUARIO_1 = "usuario_prestamos_1"
TEST_USUARIO_2 = "usuario_prestamos_2"
TEST_CONTRASENA = "PasswordSegura123!"


def _obtener_headers_autenticados(
    client: TestClient,
    nombre_usuario: str = TEST_USUARIO_1,
) -> dict[str, str]:
    """Registra un usuario de prueba, inicia sesión y devuelve el header Bearer."""
    credenciales = {
        "nombre_usuario": nombre_usuario,
        "contrasena": TEST_CONTRASENA,
    }
    reg = client.post("/auth/register", json=credenciales)
    assert reg.status_code == 201

    login = client.post("/auth/login", json=credenciales)
    assert login.status_code == 200
    token = login.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _crear_cuenta(client: TestClient, headers: dict[str, str], nombre: str) -> dict:
    resp = client.post("/cuentas", json={"nombre": nombre}, headers=headers)
    assert resp.status_code == 201
    return resp.json()


def _crear_persona(client: TestClient, headers: dict[str, str], nombre: str) -> dict:
    resp = client.post("/personas", json={"nombre": nombre}, headers=headers)
    assert resp.status_code == 201
    return resp.json()


def test_prestamos_requiere_autenticacion(client: TestClient) -> None:
    """Todas las rutas de /prestamos rechazan peticiones sin JWT (401 Unauthorized)."""
    assert client.get("/prestamos").status_code == 401
    assert client.get("/prestamos/1").status_code == 401
    assert (
        client.post(
            "/prestamos",
            json={
                "persona_id": 1,
                "cuenta_id": 1,
                "nombre": "Préstamo",
                "monto": "100.00",
            },
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/prestamos/desde-movimiento/1",
            json={"persona_id": 1},
        ).status_code
        == 401
    )
    assert client.post("/prestamos/1/revertir-a-gasto").status_code == 401
    assert (
        client.post(
            "/prestamos/cobrar",
            json={
                "persona_id": 1,
                "prestamo_ids": [1],
                "cuenta_destino_id": 1,
                "monto": "100.00",
            },
        ).status_code
        == 401
    )


def test_crear_prestamo_directo_reduce_saldo_cuenta_y_no_infla_gastos(
    client: TestClient,
) -> None:
    """POST /prestamos crea prestamo_otorgado (-1), baja el saldo real y no suma en total_gastos."""
    headers = _obtener_headers_autenticados(client)
    tarjeta = _crear_cuenta(client, headers, "Tarjeta Crédito")
    carlos = _crear_persona(client, headers, "Carlos")

    resp = client.post(
        "/prestamos",
        json={
            "persona_id": carlos["id"],
            "cuenta_id": tarjeta["id"],
            "nombre": "Boletos cine",
            "monto": "350.00",
            "fecha": "2026-03-10",
        },
        headers=headers,
    )
    assert resp.status_code == 201
    prestamo = resp.json()
    assert prestamo["persona_id"] == carlos["id"]
    assert prestamo["persona_nombre"] == "Carlos"
    assert prestamo["cuenta_id"] == tarjeta["id"]
    assert prestamo["cuenta_nombre"] == "Tarjeta Crédito"
    assert prestamo["nombre"] == "Boletos cine"
    assert Decimal(str(prestamo["monto_original"])) == Decimal("350.00")
    assert Decimal(str(prestamo["monto_abonado"])) == Decimal("0.00")
    assert Decimal(str(prestamo["monto_pendiente"])) == Decimal("350.00")
    assert prestamo["estado"] == "pendiente"

    # El saldo real de la tarjeta refleja la salida de dinero
    cuenta_actual = client.get(f"/cuentas/{tarjeta['id']}", headers=headers).json()
    assert Decimal(str(cuenta_actual["saldo_actual"])) == Decimal("-350.00")

    # En /resumen no infla total_gastos, pero sí reporta préstamos del periodo y pendientes
    resumen = client.get("/resumen?anio=2026&mes=3", headers=headers).json()
    assert Decimal(str(resumen["patrimonio_neto"])) == Decimal("-350.00")
    assert Decimal(str(resumen["total_gastos"])) == Decimal("0.00")
    assert Decimal(str(resumen["total_prestamos_periodo"])) == Decimal("350.00")
    assert Decimal(str(resumen["total_prestamos_pendiente"])) == Decimal("350.00")
    assert resumen["cantidad_prestamos_pendientes"] == 1


def test_convertir_gasto_a_prestamo_conserva_saldo_y_excluye_de_gastos(
    client: TestClient,
) -> None:
    """POST /prestamos/desde-movimiento/{id} convierte un gasto en préstamo sin alterar el saldo."""
    headers = _obtener_headers_autenticados(client)
    tarjeta = _crear_cuenta(client, headers, "Tarjeta")
    ana = _crear_persona(client, headers, "Ana")

    gasto = client.post(
        "/movimientos",
        json={
            "cuenta_id": tarjeta["id"],
            "tipo": "gasto",
            "nombre": "Compra Amazon Ana",
            "monto": "300.00",
            "fecha": "2026-03-12",
        },
        headers=headers,
    ).json()

    # Antes de convertir: gasto propio 300, saldo tarjeta -300
    resumen_antes = client.get("/resumen", headers=headers).json()
    assert Decimal(str(resumen_antes["total_gastos"])) == Decimal("300.00")

    # Convertir a préstamo
    conv = client.post(
        f"/prestamos/desde-movimiento/{gasto['id']}",
        json={"persona_id": ana["id"]},
        headers=headers,
    )
    assert conv.status_code == 201
    prestamo = conv.json()
    assert prestamo["movimiento_id"] == gasto["id"]
    assert prestamo["persona_nombre"] == "Ana"
    assert Decimal(str(prestamo["monto_pendiente"])) == Decimal("300.00")

    # El saldo de la tarjeta NO cambia
    cuenta_despues = client.get(f"/cuentas/{tarjeta['id']}", headers=headers).json()
    assert Decimal(str(cuenta_despues["saldo_actual"])) == Decimal("-300.00")

    # El movimiento ahora muestra metadatos del préstamo
    mov_despues = client.get(f"/movimientos/{gasto['id']}", headers=headers).json()
    assert mov_despues["tipo"] == "prestamo_otorgado"
    assert mov_despues["prestamo_id"] == prestamo["id"]
    assert mov_despues["persona_nombre"] == "Ana"
    assert mov_despues["prestamo_estado"] == "pendiente"

    # En /resumen ya no cuenta como gasto propio
    resumen_despues = client.get("/resumen", headers=headers).json()
    assert Decimal(str(resumen_despues["total_gastos"])) == Decimal("0.00")
    assert Decimal(str(resumen_despues["total_prestamos_periodo"])) == Decimal("300.00")
    assert Decimal(str(resumen_despues["total_prestamos_pendiente"])) == Decimal("300.00")

    # No permite volver a convertir un movimiento que ya es préstamo (409)
    duplicado = client.post(
        f"/prestamos/desde-movimiento/{gasto['id']}",
        json={"persona_id": ana["id"]},
        headers=headers,
    )
    assert duplicado.status_code == 409

    # No permite convertir un ingreso (409)
    ingreso = client.post(
        "/movimientos",
        json={
            "cuenta_id": tarjeta["id"],
            "tipo": "ingreso",
            "nombre": "Reembolso",
            "monto": "100.00",
        },
        headers=headers,
    ).json()
    assert (
        client.post(
            f"/prestamos/desde-movimiento/{ingreso['id']}",
            json={"persona_id": ana["id"]},
            headers=headers,
        ).status_code
        == 409
    )


def test_revertir_prestamo_a_gasto_y_volver_a_marcar_como_prestamo(
    client: TestClient,
) -> None:
    """POST /prestamos/{id}/revertir-a-gasto deshace el préstamo y permite volverlo a marcar."""
    headers = _obtener_headers_autenticados(client)
    tarjeta = _crear_cuenta(client, headers, "Tarjeta")
    luis = _crear_persona(client, headers, "Luis")

    gasto = client.post(
        "/movimientos",
        json={
            "cuenta_id": tarjeta["id"],
            "tipo": "gasto",
            "nombre": "Cena grupal",
            "monto": "450.00",
            "fecha": "2026-03-15",
        },
        headers=headers,
    ).json()

    p1 = client.post(
        f"/prestamos/desde-movimiento/{gasto['id']}",
        json={"persona_id": luis["id"]},
        headers=headers,
    ).json()

    revertido = client.post(f"/prestamos/{p1['id']}/revertir-a-gasto", headers=headers)
    assert revertido.status_code == 200
    assert revertido.json()["tipo"] == "gasto"
    assert revertido.json()["prestamo_id"] is None

    # Ya no aparece en /prestamos y vuelve a contar en total_gastos
    assert client.get("/prestamos", headers=headers).json() == []
    resumen = client.get("/resumen", headers=headers).json()
    assert Decimal(str(resumen["total_gastos"])) == Decimal("450.00")
    assert Decimal(str(resumen["total_prestamos_pendiente"])) == Decimal("0.00")

    # Gracias al índice único parcial se puede volver a marcar como préstamo
    p2 = client.post(
        f"/prestamos/desde-movimiento/{gasto['id']}",
        json={"persona_id": luis["id"]},
        headers=headers,
    )
    assert p2.status_code == 201
    assert p2.json()["id"] != p1["id"]


def test_cobro_parcial_y_multiple_fifo_en_cuenta_distinta(client: TestClient) -> None:
    """Un pago en efectivo abona parcialmente o salda múltiples préstamos de tarjeta en orden FIFO."""
    headers = _obtener_headers_autenticados(client)
    tarjeta = _crear_cuenta(client, headers, "Tarjeta Crédito")
    efectivo = _crear_cuenta(client, headers, "Efectivo")
    carlos = _crear_persona(client, headers, "Carlos")

    # 3 préstamos de $500 cada uno en fechas distintas
    p1 = client.post(
        "/prestamos",
        json={
            "persona_id": carlos["id"],
            "cuenta_id": tarjeta["id"],
            "nombre": "Compra 1",
            "monto": "500.00",
            "fecha": "2026-03-01",
        },
        headers=headers,
    ).json()
    p2 = client.post(
        "/prestamos",
        json={
            "persona_id": carlos["id"],
            "cuenta_id": tarjeta["id"],
            "nombre": "Compra 2",
            "monto": "500.00",
            "fecha": "2026-03-05",
        },
        headers=headers,
    ).json()
    p3 = client.post(
        "/prestamos",
        json={
            "persona_id": carlos["id"],
            "cuenta_id": tarjeta["id"],
            "nombre": "Compra 3",
            "monto": "500.00",
            "fecha": "2026-03-10",
        },
        headers=headers,
    ).json()

    # 1) Abono parcial de $300 en efectivo seleccionando los 3 préstamos -> solo abona al más viejo (p1)
    cobro1 = client.post(
        "/prestamos/cobrar",
        json={
            "persona_id": carlos["id"],
            "prestamo_ids": [p3["id"], p1["id"], p2["id"]],
            "cuenta_destino_id": efectivo["id"],
            "monto": "300.00",
            "fecha": "2026-03-15",
        },
        headers=headers,
    )
    assert cobro1.status_code == 201
    c1_data = cobro1.json()
    assert Decimal(str(c1_data["monto_aplicado"])) == Decimal("300.00")
    assert Decimal(str(c1_data["monto_excedente"])) == Decimal("0.00")
    assert c1_data["movimiento_excedente"] is None
    assert c1_data["movimiento_pago"]["tipo"] == "pago_prestamo"
    assert c1_data["movimiento_pago"]["cuenta_id"] == efectivo["id"]
    assert len(c1_data["abonos"]) == 1
    assert c1_data["abonos"][0]["prestamo_id"] == p1["id"]
    assert Decimal(str(c1_data["abonos"][0]["monto_aplicado"])) == Decimal("300.00")
    assert Decimal(str(c1_data["abonos"][0]["monto_pendiente_restante"])) == Decimal(
        "200.00"
    )
    assert c1_data["abonos"][0]["estado"] == "pendiente"

    # Saldos de cuentas: Tarjeta sigue -1500, Efectivo +300
    assert Decimal(
        str(client.get(f"/cuentas/{tarjeta['id']}", headers=headers).json()["saldo_actual"])
    ) == Decimal("-1500.00")
    assert Decimal(
        str(
            client.get(f"/cuentas/{efectivo['id']}", headers=headers).json()[
                "saldo_actual"
            ]
        )
    ) == Decimal("300.00")

    # Persona Carlos: 1200 pendientes, 3 préstamos pendientes
    persona_mid = client.get(f"/personas/{carlos['id']}", headers=headers).json()
    assert Decimal(str(persona_mid["saldo_pendiente"])) == Decimal("1200.00")
    assert persona_mid["cantidad_prestamos_pendientes"] == 3

    # 2) Segundo cobro de $400 -> liquida los $200 restantes de p1 y abona $200 a p2
    cobro2 = client.post(
        "/prestamos/cobrar",
        json={
            "persona_id": carlos["id"],
            "prestamo_ids": [p1["id"], p2["id"], p3["id"]],
            "cuenta_destino_id": efectivo["id"],
            "monto": "400.00",
            "fecha": "2026-03-20",
        },
        headers=headers,
    )
    assert cobro2.status_code == 201
    c2_data = cobro2.json()
    assert len(c2_data["abonos"]) == 2
    assert c2_data["abonos"][0]["prestamo_id"] == p1["id"]
    assert Decimal(str(c2_data["abonos"][0]["monto_aplicado"])) == Decimal("200.00")
    assert c2_data["abonos"][0]["estado"] == "saldado"
    assert c2_data["abonos"][1]["prestamo_id"] == p2["id"]
    assert Decimal(str(c2_data["abonos"][1]["monto_aplicado"])) == Decimal("200.00")
    assert Decimal(str(c2_data["abonos"][1]["monto_pendiente_restante"])) == Decimal(
        "300.00"
    )

    # Verificar filtros de GET /prestamos?estado=pendiente y estado=saldado
    pendientes = client.get("/prestamos?estado=pendiente", headers=headers).json()
    saldados = client.get("/prestamos?estado=saldado", headers=headers).json()
    assert {p["id"] for p in pendientes} == {p2["id"], p3["id"]}
    assert [p["id"] for p in saldados] == [p1["id"]]

    # Detalle de p1 muestra sus 2 abonos históricos
    detalle_p1 = client.get(f"/prestamos/{p1['id']}", headers=headers).json()
    assert detalle_p1["estado"] == "saldado"
    assert len(detalle_p1["abonos"]) == 2
    assert Decimal(str(detalle_p1["abonos"][0]["monto"])) == Decimal("300.00")
    assert Decimal(str(detalle_p1["abonos"][1]["monto"])) == Decimal("200.00")
    assert detalle_p1["abonos"][0]["cuenta_destino_nombre"] == "Efectivo"


def test_cobro_con_excedente_registra_ingreso_propio(client: TestClient) -> None:
    """Si pagan $250 por una deuda de $220, aplica $220 a pago_prestamo y $30 a ingreso propio."""
    headers = _obtener_headers_autenticados(client)
    tarjeta = _crear_cuenta(client, headers, "Tarjeta")
    efectivo = _crear_cuenta(client, headers, "Efectivo")
    ana = _crear_persona(client, headers, "Ana")

    prestamo = client.post(
        "/prestamos",
        json={
            "persona_id": ana["id"],
            "cuenta_id": tarjeta["id"],
            "nombre": "Comida",
            "monto": "220.00",
            "fecha": "2026-03-10",
        },
        headers=headers,
    ).json()

    cobro = client.post(
        "/prestamos/cobrar",
        json={
            "persona_id": ana["id"],
            "prestamo_ids": [prestamo["id"]],
            "cuenta_destino_id": efectivo["id"],
            "monto": "250.00",
            "fecha": "2026-03-12",
        },
        headers=headers,
    )
    assert cobro.status_code == 201
    data = cobro.json()
    assert Decimal(str(data["monto_aplicado"])) == Decimal("220.00")
    assert Decimal(str(data["monto_excedente"])) == Decimal("30.00")
    assert data["movimiento_pago"]["tipo"] == "pago_prestamo"
    assert Decimal(str(data["movimiento_pago"]["monto"])) == Decimal("220.00")
    assert data["movimiento_excedente"] is not None
    assert data["movimiento_excedente"]["tipo"] == "ingreso"
    assert Decimal(str(data["movimiento_excedente"]["monto"])) == Decimal("30.00")
    assert data["movimiento_excedente"]["cuenta_id"] == efectivo["id"]

    # Efectivo recibió los $250 completos; Tarjeta sigue con -$220; Patrimonio neto = +$30
    assert Decimal(
        str(
            client.get(f"/cuentas/{efectivo['id']}", headers=headers).json()[
                "saldo_actual"
            ]
        )
    ) == Decimal("250.00")
    resumen = client.get("/resumen?anio=2026&mes=3", headers=headers).json()
    assert Decimal(str(resumen["patrimonio_neto"])) == Decimal("30.00")
    assert Decimal(str(resumen["total_ingresos"])) == Decimal("30.00")
    assert Decimal(str(resumen["total_gastos"])) == Decimal("0.00")
    assert Decimal(str(resumen["total_prestamos_pendiente"])) == Decimal("0.00")
    assert resumen["cantidad_prestamos_pendientes"] == 0

    # Intentar cobrar de nuevo un préstamo ya saldado -> 409
    repetido = client.post(
        "/prestamos/cobrar",
        json={
            "persona_id": ana["id"],
            "prestamo_ids": [prestamo["id"]],
            "cuenta_destino_id": efectivo["id"],
            "monto": "10.00",
        },
        headers=headers,
    )
    assert repetido.status_code == 409


def test_proteccion_con_abonos_activos_y_borrado_de_pago_restaura_saldo(
    client: TestClient,
) -> None:
    """Con abonos activos no se puede revertir ni borrar el préstamo; borrar el pago restaura saldo."""
    headers = _obtener_headers_autenticados(client)
    tarjeta = _crear_cuenta(client, headers, "Tarjeta")
    efectivo = _crear_cuenta(client, headers, "Efectivo")
    pedro = _crear_persona(client, headers, "Pedro")

    prestamo = client.post(
        "/prestamos",
        json={
            "persona_id": pedro["id"],
            "cuenta_id": tarjeta["id"],
            "nombre": "Herramienta",
            "monto": "500.00",
        },
        headers=headers,
    ).json()

    cobro = client.post(
        "/prestamos/cobrar",
        json={
            "persona_id": pedro["id"],
            "prestamo_ids": [prestamo["id"]],
            "cuenta_destino_id": efectivo["id"],
            "monto": "200.00",
        },
        headers=headers,
    ).json()

    # Con abono activo: no se puede revertir a gasto ni borrar el movimiento del préstamo (409)
    assert (
        client.post(
            f"/prestamos/{prestamo['id']}/revertir-a-gasto", headers=headers
        ).status_code
        == 409
    )
    assert (
        client.delete(
            f"/movimientos/{prestamo['movimiento_id']}", headers=headers
        ).status_code
        == 409
    )

    # Borrar el movimiento de pago_prestamo dispara el trigger y restaura el saldo pendiente
    mov_pago_id = cobro["movimiento_pago"]["id"]
    assert client.delete(f"/movimientos/{mov_pago_id}", headers=headers).status_code == 204

    prestamo_restaurado = client.get(
        f"/prestamos/{prestamo['id']}", headers=headers
    ).json()
    assert Decimal(str(prestamo_restaurado["monto_abonado"])) == Decimal("0.00")
    assert Decimal(str(prestamo_restaurado["monto_pendiente"])) == Decimal("500.00")
    assert prestamo_restaurado["abonos"] == []

    # Ahora sí permite revertir a gasto
    assert (
        client.post(
            f"/prestamos/{prestamo['id']}/revertir-a-gasto", headers=headers
        ).status_code
        == 200
    )


def test_borrar_movimiento_prestamo_sin_abonos_elimina_prestamo_en_cascada(
    client: TestClient,
) -> None:
    """Al borrar un movimiento prestamo_otorgado sin abonos, el trigger borra el préstamo en cascada."""
    headers = _obtener_headers_autenticados(client)
    efectivo = _crear_cuenta(client, headers, "Efectivo")
    sofia = _crear_persona(client, headers, "Sofía")

    prestamo = client.post(
        "/prestamos",
        json={
            "persona_id": sofia["id"],
            "cuenta_id": efectivo["id"],
            "nombre": "Préstamo por error",
            "monto": "100.00",
        },
        headers=headers,
    ).json()

    assert (
        client.delete(
            f"/movimientos/{prestamo['movimiento_id']}", headers=headers
        ).status_code
        == 204
    )
    assert client.get(f"/prestamos/{prestamo['id']}", headers=headers).status_code == 404
    assert Decimal(
        str(
            client.get(f"/cuentas/{efectivo['id']}", headers=headers).json()[
                "saldo_actual"
            ]
        )
    ) == Decimal("0.00")


def test_eliminar_persona_con_y_sin_deuda_conserva_movimientos_de_cuentas(
    client: TestClient,
) -> None:
    """No permite borrar una persona con deuda (409); ya saldada sí (204) sin tocar cuentas."""
    headers = _obtener_headers_autenticados(client)
    tarjeta = _crear_cuenta(client, headers, "Tarjeta")
    efectivo = _crear_cuenta(client, headers, "Efectivo")
    diego = _crear_persona(client, headers, "Diego")

    prestamo = client.post(
        "/prestamos",
        json={
            "persona_id": diego["id"],
            "cuenta_id": tarjeta["id"],
            "nombre": "Pedido",
            "monto": "200.00",
        },
        headers=headers,
    ).json()

    # Con deuda pendiente -> 409
    assert client.delete(f"/personas/{diego['id']}", headers=headers).status_code == 409

    # Liquidar deuda en efectivo
    cobro = client.post(
        "/prestamos/cobrar",
        json={
            "persona_id": diego["id"],
            "prestamo_ids": [prestamo["id"]],
            "cuenta_destino_id": efectivo["id"],
            "monto": "200.00",
        },
        headers=headers,
    )
    assert cobro.status_code == 201

    # Ya saldada -> 204 y los saldos de las cuentas permanecen intactos
    assert client.delete(f"/personas/{diego['id']}", headers=headers).status_code == 204
    assert Decimal(
        str(client.get(f"/cuentas/{tarjeta['id']}", headers=headers).json()["saldo_actual"])
    ) == Decimal("-200.00")
    assert Decimal(
        str(
            client.get(f"/cuentas/{efectivo['id']}", headers=headers).json()[
                "saldo_actual"
            ]
        )
    ) == Decimal("200.00")


def test_aislamiento_entre_usuarios_y_cascada_al_eliminar_usuario(
    client: TestClient,
    db_session: Session,
) -> None:
    """Otro usuario no accede a préstamos ajenos (404), y borrar usuario hace cascada completa."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    cuenta_u1 = _crear_cuenta(client, headers_u1, "Tarjeta U1")
    cuenta_u2 = _crear_cuenta(client, headers_u2, "Efectivo U2")
    persona_u1 = _crear_persona(client, headers_u1, "Amigo U1")
    persona_u2 = _crear_persona(client, headers_u2, "Amigo U2")

    prestamo_u1 = client.post(
        "/prestamos",
        json={
            "persona_id": persona_u1["id"],
            "cuenta_id": cuenta_u1["id"],
            "nombre": "Préstamo privado",
            "monto": "150.00",
        },
        headers=headers_u1,
    ).json()

    cobro_u1 = client.post(
        "/prestamos/cobrar",
        json={
            "persona_id": persona_u1["id"],
            "prestamo_ids": [prestamo_u1["id"]],
            "cuenta_destino_id": cuenta_u1["id"],
            "monto": "50.00",
        },
        headers=headers_u1,
    )
    assert cobro_u1.status_code == 201

    # U2 no puede ver, revertir ni cobrar préstamos de U1
    assert (
        client.get(f"/prestamos/{prestamo_u1['id']}", headers=headers_u2).status_code
        == 404
    )
    assert (
        client.post(
            f"/prestamos/{prestamo_u1['id']}/revertir-a-gasto", headers=headers_u2
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/prestamos/cobrar",
            json={
                "persona_id": persona_u2["id"],
                "prestamo_ids": [prestamo_u1["id"]],
                "cuenta_destino_id": cuenta_u2["id"],
                "monto": "50.00",
            },
            headers=headers_u2,
        ).status_code
        == 404
    )

    # U1 elimina su cuenta de usuario -> cascada lógica en persona, prestamo y abono_prestamo
    assert client.delete("/usuarios/me", headers=headers_u1).status_code == 204

    db_session.expire_all()
    persona_bd = db_session.get(Persona, persona_u1["id"])
    prestamo_bd = db_session.get(Prestamo, prestamo_u1["id"])
    abonos_bd = db_session.scalars(
        select(AbonoPrestamo).where(AbonoPrestamo.prestamo_id == prestamo_u1["id"])
    ).all()

    assert persona_bd is not None and persona_bd.esta_eliminado is True
    assert prestamo_bd is not None and prestamo_bd.esta_eliminado is True
    assert len(abonos_bd) == 1 and abonos_bd[0].esta_eliminado is True
