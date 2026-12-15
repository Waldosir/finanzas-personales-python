from datetime import date
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Cuenta, Movimiento, Usuario

TEST_USUARIO_1 = "usuario_movimientos_1"
TEST_USUARIO_2 = "usuario_movimientos_2"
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
    nombre: str = "Efectivo",
) -> dict:
    """Crea una cuenta activa para el usuario autenticado y devuelve su JSON."""
    resp = client.post("/cuentas", json={"nombre": nombre}, headers=headers)
    assert resp.status_code == 201
    return resp.json()


def test_movimientos_requiere_autenticacion(client: TestClient) -> None:
    """Todas las rutas de /movimientos rechazan peticiones sin JWT (401 Unauthorized)."""
    assert client.get("/movimientos").status_code == 401
    assert (
        client.post(
            "/movimientos",
            json={
                "cuenta_id": 1,
                "tipo": "ingreso",
                "nombre": "Nómina",
                "monto": "100.00",
                "fecha": "2026-03-01",
            },
        ).status_code
        == 401
    )
    assert client.get("/movimientos/1").status_code == 401
    assert client.delete("/movimientos/1").status_code == 401


def test_registrar_ingreso_y_gasto_actualiza_saldo_cuenta(client: TestClient) -> None:
    """Registrar ingresos y gastos actualiza exactamente saldo_actual (incluyendo saldos negativos)."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Tarjeta Crédito")
    cuenta_id = cuenta["id"]

    # 1. Registrar un ingreso
    resp_ingreso = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "ingreso",
            "nombre": "  Pago quincenal  ",
            "monto": "1500.50",
            "fecha": "2026-03-01",
        },
        headers=headers,
    )
    assert resp_ingreso.status_code == 201
    ingreso = resp_ingreso.json()
    assert "id" in ingreso
    assert ingreso["cuenta_id"] == cuenta_id
    assert ingreso["tipo"] == "ingreso"
    assert ingreso["signo"] == 1
    assert ingreso["nombre"] == "Pago quincenal"
    assert Decimal(str(ingreso["monto"])) == Decimal("1500.50")
    assert ingreso["fecha"] == "2026-03-01"
    assert "creado_en" in ingreso

    detalle_1 = client.get(f"/cuentas/{cuenta_id}", headers=headers).json()
    assert Decimal(str(detalle_1["saldo_actual"])) == Decimal("1500.50")

    # 2. Registrar un gasto parcial
    resp_gasto_1 = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "gasto",
            "nombre": "Supermercado",
            "monto": "400.25",
            "fecha": "2026-03-02",
        },
        headers=headers,
    )
    assert resp_gasto_1.status_code == 201
    gasto_1 = resp_gasto_1.json()
    assert gasto_1["tipo"] == "gasto"
    assert gasto_1["signo"] == -1

    detalle_2 = client.get(f"/cuentas/{cuenta_id}", headers=headers).json()
    assert Decimal(str(detalle_2["saldo_actual"])) == Decimal("1100.25")

    # 3. Registrar un gasto mayor al saldo disponible (saldo negativo permitido)
    resp_gasto_2 = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "gasto",
            "nombre": "Laptop",
            "monto": "1200.00",
        },
        headers=headers,
    )
    assert resp_gasto_2.status_code == 201
    assert resp_gasto_2.json()["fecha"] == date.today().isoformat()

    detalle_3 = client.get(f"/cuentas/{cuenta_id}", headers=headers).json()
    assert Decimal(str(detalle_3["saldo_actual"])) == Decimal("-99.75")

    # También debe coincidir en el listado de cuentas
    listado = client.get("/cuentas", headers=headers).json()
    assert len(listado) == 1
    assert Decimal(str(listado[0]["saldo_actual"])) == Decimal("-99.75")


def test_rechazar_movimiento_con_monto_o_datos_invalidos(client: TestClient) -> None:
    """Rechaza monto <= 0, más de 2 decimales, nombre vacío o tipo no permitido (422)."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers)
    cuenta_id = cuenta["id"]

    casos_invalidos = [
        {
            "cuenta_id": cuenta_id,
            "tipo": "ingreso",
            "nombre": "Cero",
            "monto": "0",
            "fecha": "2026-03-01",
        },
        {
            "cuenta_id": cuenta_id,
            "tipo": "gasto",
            "nombre": "Negativo",
            "monto": "-50.00",
            "fecha": "2026-03-01",
        },
        {
            "cuenta_id": cuenta_id,
            "tipo": "ingreso",
            "nombre": "Tres decimales",
            "monto": "10.123",
            "fecha": "2026-03-01",
        },
        {
            "cuenta_id": cuenta_id,
            "tipo": "ingreso",
            "nombre": "   ",
            "monto": "10.00",
            "fecha": "2026-03-01",
        },
        {
            "cuenta_id": cuenta_id,
            "tipo": "entrada_cuenta",
            "nombre": "Traspaso directo no permitido aquí",
            "monto": "10.00",
            "fecha": "2026-03-01",
        },
        {
            "cuenta_id": cuenta_id,
            "tipo": "invalido",
            "nombre": "Tipo desconocido",
            "monto": "10.00",
            "fecha": "2026-03-01",
        },
    ]

    for payload in casos_invalidos:
        resp = client.post("/movimientos", json=payload, headers=headers)
        assert resp.status_code == 422


def test_rechazar_movimiento_en_cuenta_ajena_eliminada_o_inexistente(
    client: TestClient,
) -> None:
    """No se pueden registrar movimientos sobre cuentas eliminadas, inexistentes o de otro usuario (404)."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    cuenta_u1 = _crear_cuenta(client, headers_u1, "Privada U1")
    cuenta_borrada = _crear_cuenta(client, headers_u1, "Borrada U1")
    assert (
        client.delete(f"/cuentas/{cuenta_borrada['id']}", headers=headers_u1).status_code
        == 204
    )

    # Cuenta inexistente
    resp_inexistente = client.post(
        "/movimientos",
        json={
            "cuenta_id": 999999,
            "tipo": "ingreso",
            "nombre": "Fantasma",
            "monto": "50.00",
            "fecha": "2026-03-01",
        },
        headers=headers_u1,
    )
    assert resp_inexistente.status_code == 404

    # Cuenta eliminada lógicamente
    resp_borrada = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_borrada["id"],
            "tipo": "ingreso",
            "nombre": "En cuenta borrada",
            "monto": "50.00",
            "fecha": "2026-03-01",
        },
        headers=headers_u1,
    )
    assert resp_borrada.status_code == 404

    # Cuenta perteneciente a otro usuario
    resp_ajena = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_u1["id"],
            "tipo": "gasto",
            "nombre": "Cargo ajeno",
            "monto": "50.00",
            "fecha": "2026-03-01",
        },
        headers=headers_u2,
    )
    assert resp_ajena.status_code == 404


def test_listar_y_filtrar_movimientos_solo_activos_propios(client: TestClient) -> None:
    """GET /movimientos lista y filtra únicamente movimientos activos del usuario autenticado."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    c1 = _crear_cuenta(client, headers_u1, "Efectivo")
    c2 = _crear_cuenta(client, headers_u1, "Débito")
    c_u2 = _crear_cuenta(client, headers_u2, "Cuenta U2")

    m1 = client.post(
        "/movimientos",
        json={
            "cuenta_id": c1["id"],
            "tipo": "ingreso",
            "nombre": "Bono enero",
            "monto": "500.00",
            "fecha": "2026-01-10",
        },
        headers=headers_u1,
    ).json()
    m2 = client.post(
        "/movimientos",
        json={
            "cuenta_id": c1["id"],
            "tipo": "gasto",
            "nombre": "Renta febrero",
            "monto": "200.00",
            "fecha": "2026-02-15",
        },
        headers=headers_u1,
    ).json()
    m3 = client.post(
        "/movimientos",
        json={
            "cuenta_id": c2["id"],
            "tipo": "ingreso",
            "nombre": "Freelance marzo",
            "monto": "800.00",
            "fecha": "2026-03-20",
        },
        headers=headers_u1,
    ).json()
    m_borrado = client.post(
        "/movimientos",
        json={
            "cuenta_id": c1["id"],
            "tipo": "gasto",
            "nombre": "Error borrado",
            "monto": "25.00",
            "fecha": "2026-03-21",
        },
        headers=headers_u1,
    ).json()
    assert client.delete(f"/movimientos/{m_borrado['id']}", headers=headers_u1).status_code == 204

    # Movimiento de otro usuario
    client.post(
        "/movimientos",
        json={
            "cuenta_id": c_u2["id"],
            "tipo": "ingreso",
            "nombre": "Ingreso ajeno",
            "monto": "999.00",
            "fecha": "2026-03-22",
        },
        headers=headers_u2,
    )

    # Listado general de U1 (ordenado por fecha descendente)
    todos = client.get("/movimientos", headers=headers_u1)
    assert todos.status_code == 200
    assert [m["id"] for m in todos.json()] == [m3["id"], m2["id"], m1["id"]]

    # Filtrar por cuenta_id
    por_cuenta = client.get(f"/movimientos?cuenta_id={c1['id']}", headers=headers_u1)
    assert por_cuenta.status_code == 200
    assert [m["id"] for m in por_cuenta.json()] == [m2["id"], m1["id"]]

    # Filtrar por tipo
    solo_gastos = client.get("/movimientos?tipo=gasto", headers=headers_u1)
    assert solo_gastos.status_code == 200
    assert [m["id"] for m in solo_gastos.json()] == [m2["id"]]

    # Filtrar por rango de fechas
    rango = client.get(
        "/movimientos?fecha_desde=2026-02-01&fecha_hasta=2026-02-28",
        headers=headers_u1,
    )
    assert rango.status_code == 200
    assert [m["id"] for m in rango.json()] == [m2["id"]]

    # Filtrar por una cuenta ajena no filtra datos de otro usuario
    ajena = client.get(f"/movimientos?cuenta_id={c_u2['id']}", headers=headers_u1)
    assert ajena.status_code == 200
    assert ajena.json() == []


def test_listar_movimientos_con_paginacion_limit_y_offset(client: TestClient) -> None:
    """GET /movimientos pagina resultados en bloques usando limit y offset."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Historial")

    creados = []
    for dia in range(1, 6):
        mov = client.post(
            "/movimientos",
            json={
                "cuenta_id": cuenta["id"],
                "tipo": "gasto",
                "nombre": f"Compra día {dia}",
                "monto": f"{dia * 10}.00",
                "fecha": f"2026-03-0{dia}",
            },
            headers=headers,
        ).json()
        creados.append(mov["id"])

    # Orden esperado del más reciente al más antiguo: [m5, m4, m3, m2, m1]
    esperado = list(reversed(creados))

    pagina_1 = client.get("/movimientos?limit=2&offset=0", headers=headers)
    assert pagina_1.status_code == 200
    assert [m["id"] for m in pagina_1.json()] == esperado[0:2]

    pagina_2 = client.get("/movimientos?limit=2&offset=2", headers=headers)
    assert pagina_2.status_code == 200
    assert [m["id"] for m in pagina_2.json()] == esperado[2:4]

    pagina_3 = client.get("/movimientos?limit=2&offset=4", headers=headers)
    assert pagina_3.status_code == 200
    assert [m["id"] for m in pagina_3.json()] == esperado[4:5]

    fuera_de_rango = client.get("/movimientos?limit=2&offset=10", headers=headers)
    assert fuera_de_rango.status_code == 200
    assert fuera_de_rango.json() == []


def test_listar_movimientos_rechaza_parametros_de_paginacion_invalidos(
    client: TestClient,
) -> None:
    """Rechaza limit fuera de [1, 100] u offset negativo (422)."""
    headers = _obtener_headers_autenticados(client)

    assert client.get("/movimientos?limit=0", headers=headers).status_code == 422
    assert client.get("/movimientos?limit=-5", headers=headers).status_code == 422
    assert client.get("/movimientos?limit=101", headers=headers).status_code == 422
    assert client.get("/movimientos?offset=-1", headers=headers).status_code == 422


def test_obtener_detalle_y_aislamiento_entre_usuarios_en_movimientos(
    client: TestClient,
) -> None:
    """Un usuario puede ver sus movimientos pero no consultar ni borrar los de otro usuario (404)."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    cuenta_u1 = _crear_cuenta(client, headers_u1, "Ahorros U1")
    mov = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_u1["id"],
            "tipo": "ingreso",
            "nombre": "Depósito privado",
            "monto": "300.00",
            "fecha": "2026-03-10",
        },
        headers=headers_u1,
    ).json()
    mov_id = mov["id"]

    # U1 sí accede
    propio = client.get(f"/movimientos/{mov_id}", headers=headers_u1)
    assert propio.status_code == 200
    assert propio.json()["id"] == mov_id
    assert propio.json()["nombre"] == "Depósito privado"

    # U2 no puede ver ni borrar
    assert client.get(f"/movimientos/{mov_id}", headers=headers_u2).status_code == 404
    assert client.delete(f"/movimientos/{mov_id}", headers=headers_u2).status_code == 404

    # Sigue intacto para U1
    assert client.get(f"/movimientos/{mov_id}", headers=headers_u1).status_code == 200


def test_eliminar_movimiento_logico_recalcula_saldo_y_bloquea_acceso(
    client: TestClient,
    db_session: Session,
) -> None:
    """DELETE /movimientos/{id} aplica borrado lógico, recalcula el saldo y devuelve 404 luego."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Banco")
    cuenta_id = cuenta["id"]

    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "ingreso",
            "nombre": "Ingreso base",
            "monto": "500.00",
            "fecha": "2026-03-01",
        },
        headers=headers,
    )
    gasto = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "gasto",
            "nombre": "Compra cancelada",
            "monto": "125.50",
            "fecha": "2026-03-02",
        },
        headers=headers,
    ).json()

    assert (
        Decimal(
            str(client.get(f"/cuentas/{cuenta_id}", headers=headers).json()["saldo_actual"])
        )
        == Decimal("374.50")
    )

    borrado = client.delete(f"/movimientos/{gasto['id']}", headers=headers)
    assert borrado.status_code == 204

    # Verificar borrado lógico en PostgreSQL
    db_session.expire_all()
    mov_bd = db_session.get(Movimiento, gasto["id"])
    assert mov_bd is not None
    assert mov_bd.esta_eliminado is True

    # El saldo se recalcula excluyendo el gasto borrado
    cuenta_actualizada = client.get(f"/cuentas/{cuenta_id}", headers=headers).json()
    assert Decimal(str(cuenta_actualizada["saldo_actual"])) == Decimal("500.00")

    # Ya no es accesible ni re-eliminable
    assert client.get(f"/movimientos/{gasto['id']}", headers=headers).status_code == 404
    assert client.delete(f"/movimientos/{gasto['id']}", headers=headers).status_code == 404


def test_trigger_impide_eliminar_cuenta_con_saldo_distinto_de_cero(
    client: TestClient,
    db_session: Session,
) -> None:
    """trg_soft_delete_cuenta bloquea borrar una cuenta con saldo positivo o negativo (409)."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Corriente")
    cuenta_id = cuenta["id"]

    # Caso 1: saldo positivo (+200.00)
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "ingreso",
            "nombre": "Depósito",
            "monto": "200.00",
            "fecha": "2026-03-01",
        },
        headers=headers,
    )
    resp_pos = client.delete(f"/cuentas/{cuenta_id}", headers=headers)
    assert resp_pos.status_code == 409

    db_session.expire_all()
    cuenta_bd = db_session.get(Cuenta, cuenta_id)
    assert cuenta_bd is not None
    assert cuenta_bd.esta_eliminado is False

    # Caso 2: saldo negativo (-50.00)
    client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "gasto",
            "nombre": "Retiro mayor",
            "monto": "250.00",
            "fecha": "2026-03-02",
        },
        headers=headers,
    )
    resp_neg = client.delete(f"/cuentas/{cuenta_id}", headers=headers)
    assert resp_neg.status_code == 409

    db_session.expire_all()
    cuenta_bd = db_session.get(Cuenta, cuenta_id)
    assert cuenta_bd is not None
    assert cuenta_bd.esta_eliminado is False


def test_trigger_elimina_cuenta_y_movimientos_en_cascada_cuando_saldo_vuelve_a_cero(
    client: TestClient,
    db_session: Session,
) -> None:
    """Si el saldo regresa a 0.00, borrar la cuenta marca en cascada sus movimientos como eliminados."""
    headers = _obtener_headers_autenticados(client)
    cuenta = _crear_cuenta(client, headers, "Cuenta Saldada")
    cuenta_id = cuenta["id"]

    m_ingreso = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "ingreso",
            "nombre": "Abono inicial",
            "monto": "100.00",
            "fecha": "2026-03-01",
        },
        headers=headers,
    ).json()
    m_gasto = client.post(
        "/movimientos",
        json={
            "cuenta_id": cuenta_id,
            "tipo": "gasto",
            "nombre": "Retiro total",
            "monto": "100.00",
            "fecha": "2026-03-02",
        },
        headers=headers,
    ).json()

    resp_delete = client.delete(f"/cuentas/{cuenta_id}", headers=headers)
    assert resp_delete.status_code == 204

    db_session.expire_all()
    cuenta_bd = db_session.get(Cuenta, cuenta_id)
    mov_ingreso_bd = db_session.get(Movimiento, m_ingreso["id"])
    mov_gasto_bd = db_session.get(Movimiento, m_gasto["id"])

    assert cuenta_bd is not None and cuenta_bd.esta_eliminado is True
    assert mov_ingreso_bd is not None and mov_ingreso_bd.esta_eliminado is True
    assert mov_gasto_bd is not None and mov_gasto_bd.esta_eliminado is True

    # Tampoco deben aparecer en GET /movimientos
    assert client.get("/movimientos", headers=headers).json() == []


def test_trigger_eliminar_usuario_marca_en_cascada_cuentas_con_saldo_y_movimientos(
    client: TestClient,
    db_session: Session,
) -> None:
    """trg_soft_delete_usuario elimina en cascada cuentas (aunque tengan saldo != 0) y sus movimientos."""
    headers = _obtener_headers_autenticados(client)
    perfil = client.get("/usuarios/me", headers=headers).json()
    usuario_id = perfil["id"]

    c_pos = _crear_cuenta(client, headers, "Ahorro Positivo")
    c_neg = _crear_cuenta(client, headers, "Crédito Deuda")

    m_pos = client.post(
        "/movimientos",
        json={
            "cuenta_id": c_pos["id"],
            "tipo": "ingreso",
            "nombre": "Saldo a favor",
            "monto": "300.00",
            "fecha": "2026-03-01",
        },
        headers=headers,
    ).json()
    m_neg = client.post(
        "/movimientos",
        json={
            "cuenta_id": c_neg["id"],
            "tipo": "gasto",
            "nombre": "Deuda pendiente",
            "monto": "75.00",
            "fecha": "2026-03-02",
        },
        headers=headers,
    ).json()

    resp_delete = client.delete("/usuarios/me", headers=headers)
    assert resp_delete.status_code == 204

    db_session.expire_all()
    usuario_bd = db_session.get(Usuario, usuario_id)
    cuenta_pos_bd = db_session.get(Cuenta, c_pos["id"])
    cuenta_neg_bd = db_session.get(Cuenta, c_neg["id"])
    mov_pos_bd = db_session.get(Movimiento, m_pos["id"])
    mov_neg_bd = db_session.get(Movimiento, m_neg["id"])

    assert usuario_bd is not None and usuario_bd.esta_eliminado is True
    assert cuenta_pos_bd is not None and cuenta_pos_bd.esta_eliminado is True
    assert cuenta_neg_bd is not None and cuenta_neg_bd.esta_eliminado is True
    assert mov_pos_bd is not None and mov_pos_bd.esta_eliminado is True
    assert mov_neg_bd is not None and mov_neg_bd.esta_eliminado is True
