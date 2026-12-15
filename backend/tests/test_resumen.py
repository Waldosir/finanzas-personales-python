from decimal import Decimal

from fastapi.testclient import TestClient

TEST_USUARIO_1 = "usuario_resumen_1"
TEST_USUARIO_2 = "usuario_resumen_2"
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


def _crear_cuenta(
    client: TestClient,
    headers: dict[str, str],
    nombre: str,
) -> dict:
    """Crea una cuenta activa para el usuario autenticado y devuelve su JSON."""
    resp = client.post("/cuentas", json={"nombre": nombre}, headers=headers)
    assert resp.status_code == 201
    return resp.json()


def test_resumen_requiere_autenticacion(client: TestClient) -> None:
    """GET /resumen rechaza peticiones sin JWT (401 Unauthorized)."""
    assert client.get("/resumen").status_code == 401


def test_resumen_usuario_nuevo_sin_cuentas_ni_movimientos(client: TestClient) -> None:
    """Un usuario sin cuentas ni movimientos obtiene todos los totales en 0.00."""
    headers = _obtener_headers_autenticados(client)

    resp = client.get("/resumen", headers=headers)
    assert resp.status_code == 200
    data = resp.json()

    assert Decimal(str(data["patrimonio_neto"])) == Decimal("0.00")
    assert Decimal(str(data["total_ingresos"])) == Decimal("0.00")
    assert Decimal(str(data["total_gastos"])) == Decimal("0.00")
    assert Decimal(str(data["flujo_neto"])) == Decimal("0.00")
    assert data["cantidad_cuentas"] == 0
    assert data["fecha_desde"] is None
    assert data["fecha_hasta"] is None


def test_resumen_calcula_patrimonio_flujo_y_ignora_traspasos_borrados_y_ajenos(
    client: TestClient,
) -> None:
    """Calcula totales propios activos y no infla ingresos/gastos al hacer traspasos."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    debito = _crear_cuenta(client, headers_u1, "Débito")
    credito = _crear_cuenta(client, headers_u1, "Tarjeta Crédito")
    borrada = _crear_cuenta(client, headers_u1, "Temporal")
    assert client.delete(f"/cuentas/{borrada['id']}", headers=headers_u1).status_code == 204

    cuenta_u2 = _crear_cuenta(client, headers_u2, "Cuenta Ajena")

    # Ingreso de 2000.00 en Débito
    client.post(
        "/movimientos",
        json={
            "cuenta_id": debito["id"],
            "tipo": "ingreso",
            "nombre": "Nómina",
            "monto": "2000.00",
            "fecha": "2026-03-01",
        },
        headers=headers_u1,
    )
    # Gasto de 600.50 en Crédito (deuda)
    client.post(
        "/movimientos",
        json={
            "cuenta_id": credito["id"],
            "tipo": "gasto",
            "nombre": "Despensa",
            "monto": "600.50",
            "fecha": "2026-03-05",
        },
        headers=headers_u1,
    )
    # Gasto borrado lógicamente (no debe contar)
    mov_borrado = client.post(
        "/movimientos",
        json={
            "cuenta_id": debito["id"],
            "tipo": "gasto",
            "nombre": "Error duplicado",
            "monto": "999.00",
            "fecha": "2026-03-06",
        },
        headers=headers_u1,
    ).json()
    assert (
        client.delete(f"/movimientos/{mov_borrado['id']}", headers=headers_u1).status_code
        == 204
    )

    # Traspaso de 400.00 de Débito -> Crédito para abonar a la tarjeta
    # NO debe alterar patrimonio_neto ni sumarse a total_ingresos / total_gastos
    traspaso = client.post(
        "/movimientos/traspaso",
        json={
            "cuenta_origen_id": debito["id"],
            "cuenta_destino_id": credito["id"],
            "monto": "400.00",
            "nombre": "Pago tarjeta",
            "fecha": "2026-03-10",
        },
        headers=headers_u1,
    )
    assert traspaso.status_code == 201

    # Movimiento de otro usuario (no debe afectar a U1)
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_u2["id"],
            "tipo": "ingreso",
            "nombre": "Ingreso U2",
            "monto": "5000.00",
            "fecha": "2026-03-10",
        },
        headers=headers_u2,
    )

    resp = client.get("/resumen", headers=headers_u1)
    assert resp.status_code == 200
    data = resp.json()

    # Débito: 2000 - 400 = 1600 | Crédito: -600.50 + 400 = -200.50 | Patrimonio: 1399.50
    assert Decimal(str(data["patrimonio_neto"])) == Decimal("1399.50")
    assert Decimal(str(data["total_ingresos"])) == Decimal("2000.00")
    assert Decimal(str(data["total_gastos"])) == Decimal("600.50")
    assert Decimal(str(data["flujo_neto"])) == Decimal("1399.50")
    assert data["cantidad_cuentas"] == 2


def test_resumen_filtra_por_anio_y_mes_incluyendo_bisiesto(client: TestClient) -> None:
    """GET /resumen?anio=2024&mes=2 calcula el periodo del mes (hasta el 29) y mantiene patrimonio total."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Banco")

    # Enero 2024
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta["id"],
            "tipo": "ingreso",
            "nombre": "Ingreso enero",
            "monto": "1000.00",
            "fecha": "2024-01-15",
        },
        headers=headers,
    )
    # Febrero 2024 (año bisiesto: incluye el 29 de febrero)
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta["id"],
            "tipo": "ingreso",
            "nombre": "Ingreso febrero",
            "monto": "500.00",
            "fecha": "2024-02-01",
        },
        headers=headers,
    )
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta["id"],
            "tipo": "gasto",
            "nombre": "Gasto fin de febrero",
            "monto": "120.25",
            "fecha": "2024-02-29",
        },
        headers=headers,
    )
    # Marzo 2024
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta["id"],
            "tipo": "gasto",
            "nombre": "Gasto marzo",
            "monto": "200.00",
            "fecha": "2024-03-01",
        },
        headers=headers,
    )

    resp = client.get("/resumen?anio=2024&mes=2", headers=headers)
    assert resp.status_code == 200
    data = resp.json()

    assert data["fecha_desde"] == "2024-02-01"
    assert data["fecha_hasta"] == "2024-02-29"
    # Totales del mes de febrero
    assert Decimal(str(data["total_ingresos"])) == Decimal("500.00")
    assert Decimal(str(data["total_gastos"])) == Decimal("120.25")
    assert Decimal(str(data["flujo_neto"])) == Decimal("379.75")
    # Patrimonio neto total real de la cuenta (1000 + 500 - 120.25 - 200 = 1179.75)
    assert Decimal(str(data["patrimonio_neto"])) == Decimal("1179.75")
    assert data["cantidad_cuentas"] == 1


def test_resumen_filtra_por_rango_personalizado_fecha_desde_y_fecha_hasta(
    client: TestClient,
) -> None:
    """GET /resumen acepta un rango personalizado con fecha_desde y fecha_hasta."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Efectivo")

    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta["id"],
            "tipo": "ingreso",
            "nombre": "Antes del rango",
            "monto": "300.00",
            "fecha": "2026-03-05",
        },
        headers=headers,
    )
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta["id"],
            "tipo": "ingreso",
            "nombre": "Dentro del rango",
            "monto": "450.00",
            "fecha": "2026-03-15",
        },
        headers=headers,
    )
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta["id"],
            "tipo": "gasto",
            "nombre": "Gasto dentro del rango",
            "monto": "100.00",
            "fecha": "2026-03-20",
        },
        headers=headers,
    )

    resp = client.get(
        "/resumen?fecha_desde=2026-03-10&fecha_hasta=2026-03-20",
        headers=headers,
    )
    assert resp.status_code == 200
    data = resp.json()

    assert data["fecha_desde"] == "2026-03-10"
    assert data["fecha_hasta"] == "2026-03-20"
    assert Decimal(str(data["total_ingresos"])) == Decimal("450.00")
    assert Decimal(str(data["total_gastos"])) == Decimal("100.00")
    assert Decimal(str(data["flujo_neto"])) == Decimal("350.00")
    assert Decimal(str(data["patrimonio_neto"])) == Decimal("650.00")


def test_resumen_rechaza_combinaciones_de_filtros_invalidas(client: TestClient) -> None:
    """Rechaza anio/mes incompletos, mezclados con fechas o rangos invertidos (422)."""
    headers = _obtener_headers_autenticados(client)

    assert client.get("/resumen?anio=2026", headers=headers).status_code == 422
    assert client.get("/resumen?mes=3", headers=headers).status_code == 422
    assert client.get("/resumen?anio=2026&mes=13", headers=headers).status_code == 422
    assert client.get("/resumen?anio=2026&mes=0", headers=headers).status_code == 422
    assert (
        client.get(
            "/resumen?anio=2026&mes=3&fecha_desde=2026-03-01",
            headers=headers,
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/resumen?fecha_desde=2026-03-20&fecha_hasta=2026-03-10",
            headers=headers,
        ).status_code
        == 422
    )
