from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import Movimiento

TEST_USUARIO_1 = "usuario_traspasos_1"
TEST_USUARIO_2 = "usuario_traspasos_2"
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


def test_traspaso_requiere_autenticacion(client: TestClient) -> None:
    """POST /movimientos/traspaso rechaza peticiones sin JWT (401 Unauthorized)."""
    resp = client.post(
        "/movimientos/traspaso",
        json={
            "cuenta_origen_id": 1,
            "cuenta_destino_id": 2,
            "monto": "100.00",
        },
    )
    assert resp.status_code == 401


def test_traspaso_exitoso_crea_dos_movimientos_y_actualiza_ambos_saldos(
    client: TestClient,
) -> None:
    """Un traspaso crea salida_cuenta (-1) y entrada_cuenta (+1) y actualiza ambos saldos."""
    headers = _obtener_headers_autenticados(client)
    origen = _crear_cuenta(client, headers, "Débito")
    destino = _crear_cuenta(client, headers, "Ahorros")

    # Saldo inicial de 1000.00 en la cuenta origen
    ingreso = client.post(
        "/movimientos",
        json={
            "cuenta_id": origen["id"],
            "tipo": "ingreso",
            "nombre": "Saldo inicial",
            "monto": "1000.00",
            "fecha": "2026-03-01",
        },
        headers=headers,
    )
    assert ingreso.status_code == 201

    resp = client.post(
        "/movimientos/traspaso",
        json={
            "cuenta_origen_id": origen["id"],
            "cuenta_destino_id": destino["id"],
            "monto": "350.75",
            "nombre": "  Ahorro mensual  ",
            "fecha": "2026-03-15",
        },
        headers=headers,
    )
    assert resp.status_code == 201
    data = resp.json()

    salida = data["movimiento_salida"]
    entrada = data["movimiento_entrada"]

    assert salida["id"] != entrada["id"]
    assert salida["cuenta_id"] == origen["id"]
    assert salida["tipo"] == "salida_cuenta"
    assert salida["signo"] == -1
    assert salida["nombre"] == "Ahorro mensual"
    assert Decimal(str(salida["monto"])) == Decimal("350.75")
    assert salida["fecha"] == "2026-03-15"

    assert entrada["cuenta_id"] == destino["id"]
    assert entrada["tipo"] == "entrada_cuenta"
    assert entrada["signo"] == 1
    assert entrada["nombre"] == "Ahorro mensual"
    assert Decimal(str(entrada["monto"])) == Decimal("350.75")
    assert entrada["fecha"] == "2026-03-15"

    # Verificar que origen bajó 350.75 y destino subió 350.75
    saldo_origen = client.get(f"/cuentas/{origen['id']}", headers=headers).json()[
        "saldo_actual"
    ]
    saldo_destino = client.get(f"/cuentas/{destino['id']}", headers=headers).json()[
        "saldo_actual"
    ]
    assert Decimal(str(saldo_origen)) == Decimal("649.25")
    assert Decimal(str(saldo_destino)) == Decimal("350.75")

    # Verificar que aparecen en los filtros de GET /movimientos
    salidas = client.get("/movimientos?tipo=salida_cuenta", headers=headers).json()
    entradas = client.get("/movimientos?tipo=entrada_cuenta", headers=headers).json()
    assert [m["id"] for m in salidas] == [salida["id"]]
    assert [m["id"] for m in entradas] == [entrada["id"]]


def test_traspaso_usa_valores_por_defecto_y_permite_saldo_negativo(
    client: TestClient,
) -> None:
    """Permite omitir nombre/fecha (valores por defecto) y dejar la cuenta origen con saldo negativo."""
    headers = _obtener_headers_autenticados(client)
    origen = _crear_cuenta(client, headers, "Tarjeta Crédito")
    destino = _crear_cuenta(client, headers, "Efectivo")

    resp = client.post(
        "/movimientos/traspaso",
        json={
            "cuenta_origen_id": origen["id"],
            "cuenta_destino_id": destino["id"],
            "monto": "200.00",
        },
        headers=headers,
    )
    assert resp.status_code == 201
    data = resp.json()

    assert data["movimiento_salida"]["nombre"] == "Traspaso entre cuentas"
    assert data["movimiento_entrada"]["nombre"] == "Traspaso entre cuentas"
    assert data["movimiento_salida"]["fecha"] == date.today().isoformat()
    assert data["movimiento_entrada"]["fecha"] == date.today().isoformat()

    saldo_origen = client.get(f"/cuentas/{origen['id']}", headers=headers).json()[
        "saldo_actual"
    ]
    saldo_destino = client.get(f"/cuentas/{destino['id']}", headers=headers).json()[
        "saldo_actual"
    ]
    assert Decimal(str(saldo_origen)) == Decimal("-200.00")
    assert Decimal(str(saldo_destino)) == Decimal("200.00")


def test_traspaso_rechaza_misma_cuenta_origen_y_destino(client: TestClient) -> None:
    """Rechaza un traspaso cuando cuenta_origen_id == cuenta_destino_id (422)."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Única")

    resp = client.post(
        "/movimientos/traspaso",
        json={
            "cuenta_origen_id": cuenta["id"],
            "cuenta_destino_id": cuenta["id"],
            "monto": "100.00",
        },
        headers=headers,
    )
    assert resp.status_code == 422
    assert client.get("/movimientos", headers=headers).json() == []


def test_traspaso_rechaza_monto_o_nombre_invalido(client: TestClient) -> None:
    """Rechaza monto <= 0, más de 2 decimales o nombre compuesto solo por espacios (422)."""
    headers = _obtener_headers_autenticados(client)
    origen = _crear_cuenta(client, headers, "Origen")
    destino = _crear_cuenta(client, headers, "Destino")

    casos_invalidos = [
        {
            "cuenta_origen_id": origen["id"],
            "cuenta_destino_id": destino["id"],
            "monto": "0",
        },
        {
            "cuenta_origen_id": origen["id"],
            "cuenta_destino_id": destino["id"],
            "monto": "-25.00",
        },
        {
            "cuenta_origen_id": origen["id"],
            "cuenta_destino_id": destino["id"],
            "monto": "10.999",
        },
        {
            "cuenta_origen_id": origen["id"],
            "cuenta_destino_id": destino["id"],
            "monto": "50.00",
            "nombre": "   ",
        },
    ]

    for payload in casos_invalidos:
        resp = client.post("/movimientos/traspaso", json=payload, headers=headers)
        assert resp.status_code == 422

    assert client.get("/movimientos", headers=headers).json() == []


def test_traspaso_rechaza_cuenta_eliminada_inexistente_o_ajena(
    client: TestClient,
) -> None:
    """Rechaza traspasos si origen o destino está eliminada, no existe o pertenece a otro usuario (404)."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    activa_u1 = _crear_cuenta(client, headers_u1, "Activa U1")
    borrada_u1 = _crear_cuenta(client, headers_u1, "Borrada U1")
    assert (
        client.delete(f"/cuentas/{borrada_u1['id']}", headers=headers_u1).status_code
        == 204
    )
    activa_u2 = _crear_cuenta(client, headers_u2, "Activa U2")

    # Origen borrada -> 404
    assert (
        client.post(
            "/movimientos/traspaso",
            json={
                "cuenta_origen_id": borrada_u1["id"],
                "cuenta_destino_id": activa_u1["id"],
                "monto": "50.00",
            },
            headers=headers_u1,
        ).status_code
        == 404
    )

    # Destino borrada -> 404
    assert (
        client.post(
            "/movimientos/traspaso",
            json={
                "cuenta_origen_id": activa_u1["id"],
                "cuenta_destino_id": borrada_u1["id"],
                "monto": "50.00",
            },
            headers=headers_u1,
        ).status_code
        == 404
    )

    # Cuenta inexistente -> 404
    assert (
        client.post(
            "/movimientos/traspaso",
            json={
                "cuenta_origen_id": activa_u1["id"],
                "cuenta_destino_id": 999999,
                "monto": "50.00",
            },
            headers=headers_u1,
        ).status_code
        == 404
    )

    # Destino perteneciente a otro usuario -> 404
    assert (
        client.post(
            "/movimientos/traspaso",
            json={
                "cuenta_origen_id": activa_u1["id"],
                "cuenta_destino_id": activa_u2["id"],
                "monto": "50.00",
            },
            headers=headers_u1,
        ).status_code
        == 404
    )

    # Origen perteneciente a otro usuario -> 404
    assert (
        client.post(
            "/movimientos/traspaso",
            json={
                "cuenta_origen_id": activa_u1["id"],
                "cuenta_destino_id": activa_u2["id"],
                "monto": "50.00",
            },
            headers=headers_u2,
        ).status_code
        == 404
    )

    # Ningún movimiento parcial debió guardarse
    assert client.get("/movimientos", headers=headers_u1).json() == []
    assert client.get("/movimientos", headers=headers_u2).json() == []


def test_traspaso_es_atomico_hace_rollback_si_falla_commit(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Si falla la transacción al confirmar el traspaso, no queda guardado ningún movimiento."""
    headers = _obtener_headers_autenticados(client)
    origen = _crear_cuenta(client, headers, "Origen Atómico")
    destino = _crear_cuenta(client, headers, "Destino Atómico")

    def _commit_con_error() -> None:
        raise SQLAlchemyError("Fallo simulado al confirmar transacción")

    monkeypatch.setattr(db_session, "commit", _commit_con_error)

    with pytest.raises(SQLAlchemyError):
        client.post(
            "/movimientos/traspaso",
            json={
                "cuenta_origen_id": origen["id"],
                "cuenta_destino_id": destino["id"],
                "monto": "150.00",
            },
            headers=headers,
        )

    monkeypatch.undo()
    db_session.expire_all()
    movimientos_bd = db_session.scalars(
        select(Movimiento).where(
            Movimiento.cuenta_id.in_([origen["id"], destino["id"]])
        )
    ).all()
    assert movimientos_bd == []
