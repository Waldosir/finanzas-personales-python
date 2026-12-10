from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Cuenta

TEST_USUARIO_1 = "usuario_cuentas_1"
TEST_USUARIO_2 = "usuario_cuentas_2"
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


def test_cuentas_requiere_autenticacion(client: TestClient) -> None:
    """Todas las rutas de /cuentas rechazan peticiones sin JWT (401 Unauthorized)."""
    assert client.get("/cuentas").status_code == 401
    assert client.post("/cuentas", json={"nombre": "Efectivo"}).status_code == 401


def test_crear_cuenta_exitoso_con_saldo_inicial_cero(client: TestClient) -> None:
    """POST /cuentas crea una cuenta activa asociada al usuario con saldo_actual 0.00."""
    headers = _obtener_headers_autenticados(client)

    response = client.post(
        "/cuentas",
        json={"nombre": "  Efectivo  "},
        headers=headers,
    )

    assert response.status_code == 201
    data = response.json()
    assert "id" in data
    assert data["nombre"] == "Efectivo"
    assert "creado_en" in data
    assert Decimal(str(data["saldo_actual"])) == Decimal("0.00")


def test_crear_cuenta_rechaza_nombre_vacio(client: TestClient) -> None:
    """Rechaza nombres vacíos o compuestos solo por espacios (422)."""
    headers = _obtener_headers_autenticados(client)

    response = client.post(
        "/cuentas",
        json={"nombre": "   "},
        headers=headers,
    )
    assert response.status_code == 422


def test_crear_cuenta_rechaza_nombre_duplicado_activo_sin_importar_mayusculas(
    client: TestClient,
) -> None:
    """Un mismo usuario no puede tener dos cuentas activas con el mismo nombre (409)."""
    headers = _obtener_headers_autenticados(client)

    primera = client.post("/cuentas", json={"nombre": "Ahorros"}, headers=headers)
    assert primera.status_code == 201

    duplicada_exacta = client.post(
        "/cuentas", json={"nombre": "Ahorros"}, headers=headers
    )
    assert duplicada_exacta.status_code == 409

    duplicada_mayus_espacios = client.post(
        "/cuentas", json={"nombre": "  aHoRrOs  "}, headers=headers
    )
    assert duplicada_mayus_espacios.status_code == 409


def test_usuarios_distintos_pueden_usar_mismo_nombre_de_cuenta(
    client: TestClient,
) -> None:
    """La unicidad del nombre de cuenta aplica por usuario, no de forma global."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    r1 = client.post("/cuentas", json={"nombre": "Efectivo"}, headers=headers_u1)
    r2 = client.post("/cuentas", json={"nombre": "Efectivo"}, headers=headers_u2)

    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r1.json()["id"] != r2.json()["id"]


def test_reutilizar_nombre_de_cuenta_eliminada_logicamente(
    client: TestClient,
    db_session: Session,
) -> None:
    """Si una cuenta fue eliminada lógicamente, el usuario puede crear otra con ese nombre."""
    headers = _obtener_headers_autenticados(client)

    creada = client.post("/cuentas", json={"nombre": "Tarjeta Azul"}, headers=headers)
    assert creada.status_code == 201
    cuenta_id_vieja = creada.json()["id"]

    borrada = client.delete(f"/cuentas/{cuenta_id_vieja}", headers=headers)
    assert borrada.status_code == 204

    db_session.expire_all()
    cuenta_bd = db_session.get(Cuenta, cuenta_id_vieja)
    assert cuenta_bd is not None
    assert cuenta_bd.esta_eliminado is True

    nueva = client.post("/cuentas", json={"nombre": "Tarjeta Azul"}, headers=headers)
    assert nueva.status_code == 201
    assert nueva.json()["id"] != cuenta_id_vieja
    assert nueva.json()["nombre"] == "Tarjeta Azul"


def test_listar_cuentas_solo_activas_del_usuario_autenticado(
    client: TestClient,
) -> None:
    """GET /cuentas devuelve únicamente las cuentas activas del usuario dueño del JWT."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    c1 = client.post("/cuentas", json={"nombre": "Efectivo"}, headers=headers_u1).json()
    c2 = client.post("/cuentas", json={"nombre": "Débito"}, headers=headers_u1).json()
    c3_borrada = client.post(
        "/cuentas", json={"nombre": "Temporal"}, headers=headers_u1
    ).json()
    client.delete(f"/cuentas/{c3_borrada['id']}", headers=headers_u1)

    # Cuenta de otro usuario
    client.post("/cuentas", json={"nombre": "Cuenta Ajena"}, headers=headers_u2)

    resp = client.get("/cuentas", headers=headers_u1)
    assert resp.status_code == 200
    cuentas = resp.json()

    ids = [c["id"] for c in cuentas]
    nombres = [c["nombre"] for c in cuentas]
    assert ids == [c1["id"], c2["id"]]
    assert nombres == ["Efectivo", "Débito"]
    assert all(Decimal(str(c["saldo_actual"])) == Decimal("0.00") for c in cuentas)


def test_obtener_detalle_cuenta_propia(client: TestClient) -> None:
    """GET /cuentas/{id} devuelve detalle y saldo_actual de una cuenta propia activa."""
    headers = _obtener_headers_autenticados(client)
    creada = client.post("/cuentas", json={"nombre": "Inversiones"}, headers=headers).json()

    resp = client.get(f"/cuentas/{creada['id']}", headers=headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == creada["id"]
    assert data["nombre"] == "Inversiones"
    assert Decimal(str(data["saldo_actual"])) == Decimal("0.00")


def test_renombrar_cuenta_y_validar_unicidad(client: TestClient) -> None:
    """PATCH /cuentas/{id} actualiza el nombre e impide duplicar otra cuenta activa propia."""
    headers = _obtener_headers_autenticados(client)
    c1 = client.post("/cuentas", json={"nombre": "Ahorro"}, headers=headers).json()
    client.post("/cuentas", json={"nombre": "Gastos"}, headers=headers)

    # Renombrar a un nombre libre -> 200
    ok = client.patch(
        f"/cuentas/{c1['id']}",
        json={"nombre": "Fondo Emergencia"},
        headers=headers,
    )
    assert ok.status_code == 200
    assert ok.json()["nombre"] == "Fondo Emergencia"

    # Renombrar al nombre de otra cuenta activa propia -> 409
    conflicto = client.patch(
        f"/cuentas/{c1['id']}",
        json={"nombre": "  gastos  "},
        headers=headers,
    )
    assert conflicto.status_code == 409

    # Cambiar capitalización de la misma cuenta -> permitido (200)
    mismo_nombre_capitalizado = client.patch(
        f"/cuentas/{c1['id']}",
        json={"nombre": "FONDO EMERGENCIA"},
        headers=headers,
    )
    assert mismo_nombre_capitalizado.status_code == 200
    assert mismo_nombre_capitalizado.json()["nombre"] == "FONDO EMERGENCIA"


def test_aislamiento_entre_usuarios_en_detalle_edicion_y_borrado(
    client: TestClient,
) -> None:
    """Un usuario no puede consultar, renombrar ni eliminar cuentas de otro usuario (404)."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    cuenta_u1 = client.post(
        "/cuentas", json={"nombre": "Privada U1"}, headers=headers_u1
    ).json()
    cuenta_id = cuenta_u1["id"]

    assert client.get(f"/cuentas/{cuenta_id}", headers=headers_u2).status_code == 404
    assert (
        client.patch(
            f"/cuentas/{cuenta_id}",
            json={"nombre": "Hackeada"},
            headers=headers_u2,
        ).status_code
        == 404
    )
    assert client.delete(f"/cuentas/{cuenta_id}", headers=headers_u2).status_code == 404

    # Confirmar que la cuenta de U1 sigue intacta
    check = client.get(f"/cuentas/{cuenta_id}", headers=headers_u1)
    assert check.status_code == 200
    assert check.json()["nombre"] == "Privada U1"


def test_cuenta_eliminada_ya_no_es_accesible(client: TestClient) -> None:
    """Tras borrar lógicamente una cuenta con saldo 0, GET/PATCH/DELETE devuelven 404."""
    headers = _obtener_headers_autenticados(client)
    cuenta = client.post("/cuentas", json={"nombre": "Temporal"}, headers=headers).json()
    cuenta_id = cuenta["id"]

    assert client.delete(f"/cuentas/{cuenta_id}", headers=headers).status_code == 204
    assert client.get(f"/cuentas/{cuenta_id}", headers=headers).status_code == 404
    assert (
        client.patch(
            f"/cuentas/{cuenta_id}",
            json={"nombre": "Resucitada"},
            headers=headers,
        ).status_code
        == 404
    )
    assert client.delete(f"/cuentas/{cuenta_id}", headers=headers).status_code == 404
