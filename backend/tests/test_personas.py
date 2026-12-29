from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Persona

TEST_USUARIO_1 = "usuario_personas_1"
TEST_USUARIO_2 = "usuario_personas_2"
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


def test_personas_requiere_autenticacion(client: TestClient) -> None:
    """Todas las rutas de /personas rechazan peticiones sin JWT (401 Unauthorized)."""
    assert client.get("/personas").status_code == 401
    assert client.post("/personas", json={"nombre": "Carlos"}).status_code == 401
    assert client.get("/personas/1").status_code == 401
    assert client.patch("/personas/1", json={"nombre": "Ana"}).status_code == 401
    assert client.delete("/personas/1").status_code == 401


def test_crear_persona_exitoso_con_saldo_pendiente_cero(client: TestClient) -> None:
    """POST /personas crea una persona activa con saldo_pendiente 0.00 y 0 préstamos."""
    headers = _obtener_headers_autenticados(client)

    response = client.post(
        "/personas",
        json={"nombre": "  Carlos Pérez  "},
        headers=headers,
    )

    assert response.status_code == 201
    data = response.json()
    assert "id" in data
    assert data["nombre"] == "Carlos Pérez"
    assert "creado_en" in data
    assert Decimal(str(data["saldo_pendiente"])) == Decimal("0.00")
    assert data["cantidad_prestamos_pendientes"] == 0


def test_crear_persona_rechaza_nombre_vacio(client: TestClient) -> None:
    """Rechaza nombres vacíos o compuestos solo por espacios (422)."""
    headers = _obtener_headers_autenticados(client)

    response = client.post(
        "/personas",
        json={"nombre": "   "},
        headers=headers,
    )
    assert response.status_code == 422


def test_crear_persona_rechaza_nombre_duplicado_activo_sin_importar_mayusculas(
    client: TestClient,
) -> None:
    """Un mismo usuario no puede tener dos personas activas con el mismo nombre (409)."""
    headers = _obtener_headers_autenticados(client)

    primera = client.post("/personas", json={"nombre": "María"}, headers=headers)
    assert primera.status_code == 201

    duplicada_exacta = client.post(
        "/personas", json={"nombre": "María"}, headers=headers
    )
    assert duplicada_exacta.status_code == 409

    duplicada_mayus_espacios = client.post(
        "/personas", json={"nombre": "  mArÍa  "}, headers=headers
    )
    assert duplicada_mayus_espacios.status_code == 409


def test_usuarios_distintos_pueden_usar_mismo_nombre_de_persona(
    client: TestClient,
) -> None:
    """La unicidad del nombre de persona aplica por usuario, no de forma global."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    r1 = client.post("/personas", json={"nombre": "Luis"}, headers=headers_u1)
    r2 = client.post("/personas", json={"nombre": "Luis"}, headers=headers_u2)

    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r1.json()["id"] != r2.json()["id"]


def test_reutilizar_nombre_de_persona_eliminada_logicamente(
    client: TestClient,
    db_session: Session,
) -> None:
    """Si una persona fue eliminada lógicamente, el usuario puede crear otra con ese nombre."""
    headers = _obtener_headers_autenticados(client)

    creada = client.post("/personas", json={"nombre": "Sofía"}, headers=headers)
    assert creada.status_code == 201
    persona_id_vieja = creada.json()["id"]

    borrada = client.delete(f"/personas/{persona_id_vieja}", headers=headers)
    assert borrada.status_code == 204

    db_session.expire_all()
    persona_bd = db_session.get(Persona, persona_id_vieja)
    assert persona_bd is not None
    assert persona_bd.esta_eliminado is True

    nueva = client.post("/personas", json={"nombre": "Sofía"}, headers=headers)
    assert nueva.status_code == 201
    assert nueva.json()["id"] != persona_id_vieja
    assert nueva.json()["nombre"] == "Sofía"


def test_listar_personas_solo_activas_del_usuario_autenticado(
    client: TestClient,
) -> None:
    """GET /personas devuelve únicamente las personas activas del usuario dueño del JWT."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    p1 = client.post("/personas", json={"nombre": "Ana"}, headers=headers_u1).json()
    p2 = client.post("/personas", json={"nombre": "Beto"}, headers=headers_u1).json()
    p3_borrada = client.post(
        "/personas", json={"nombre": "Temporal"}, headers=headers_u1
    ).json()
    client.delete(f"/personas/{p3_borrada['id']}", headers=headers_u1)

    # Persona de otro usuario
    client.post("/personas", json={"nombre": "Persona Ajena"}, headers=headers_u2)

    resp = client.get("/personas", headers=headers_u1)
    assert resp.status_code == 200
    personas = resp.json()

    ids = [p["id"] for p in personas]
    nombres = [p["nombre"] for p in personas]
    assert ids == [p1["id"], p2["id"]]
    assert nombres == ["Ana", "Beto"]
    assert all(Decimal(str(p["saldo_pendiente"])) == Decimal("0.00") for p in personas)
    assert all(p["cantidad_prestamos_pendientes"] == 0 for p in personas)


def test_obtener_detalle_persona_propia(client: TestClient) -> None:
    """GET /personas/{id} devuelve detalle y saldo_pendiente de una persona propia activa."""
    headers = _obtener_headers_autenticados(client)
    creada = client.post("/personas", json={"nombre": "Diego"}, headers=headers).json()

    resp = client.get(f"/personas/{creada['id']}", headers=headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == creada["id"]
    assert data["nombre"] == "Diego"
    assert Decimal(str(data["saldo_pendiente"])) == Decimal("0.00")
    assert data["cantidad_prestamos_pendientes"] == 0


def test_renombrar_persona_y_validar_unicidad(client: TestClient) -> None:
    """PATCH /personas/{id} actualiza el nombre e impide duplicar otra persona activa propia."""
    headers = _obtener_headers_autenticados(client)
    p1 = client.post("/personas", json={"nombre": "Juan"}, headers=headers).json()
    client.post("/personas", json={"nombre": "Pedro"}, headers=headers)

    # Renombrar a un nombre libre -> 200
    ok = client.patch(
        f"/personas/{p1['id']}",
        json={"nombre": "Juan Carlos"},
        headers=headers,
    )
    assert ok.status_code == 200
    assert ok.json()["nombre"] == "Juan Carlos"

    # Renombrar al nombre de otra persona activa propia -> 409
    conflicto = client.patch(
        f"/personas/{p1['id']}",
        json={"nombre": "  pedro  "},
        headers=headers,
    )
    assert conflicto.status_code == 409

    # Cambiar capitalización de la misma persona -> permitido (200)
    mismo_nombre_capitalizado = client.patch(
        f"/personas/{p1['id']}",
        json={"nombre": "JUAN CARLOS"},
        headers=headers,
    )
    assert mismo_nombre_capitalizado.status_code == 200
    assert mismo_nombre_capitalizado.json()["nombre"] == "JUAN CARLOS"


def test_aislamiento_entre_usuarios_en_detalle_edicion_y_borrado(
    client: TestClient,
) -> None:
    """Un usuario no puede consultar, renombrar ni eliminar personas de otro usuario (404)."""
    headers_u1 = _obtener_headers_autenticados(client, TEST_USUARIO_1)
    headers_u2 = _obtener_headers_autenticados(client, TEST_USUARIO_2)

    persona_u1 = client.post(
        "/personas", json={"nombre": "Contacto U1"}, headers=headers_u1
    ).json()
    persona_id = persona_u1["id"]

    assert client.get(f"/personas/{persona_id}", headers=headers_u2).status_code == 404
    assert (
        client.patch(
            f"/personas/{persona_id}",
            json={"nombre": "Hackeada"},
            headers=headers_u2,
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/personas/{persona_id}", headers=headers_u2).status_code == 404
    )

    # Confirmar que la persona de U1 sigue intacta
    check = client.get(f"/personas/{persona_id}", headers=headers_u1)
    assert check.status_code == 200
    assert check.json()["nombre"] == "Contacto U1"


def test_persona_eliminada_ya_no_es_accesible(client: TestClient) -> None:
    """Tras borrar lógicamente una persona sin deuda pendiente, GET/PATCH/DELETE devuelven 404."""
    headers = _obtener_headers_autenticados(client)
    persona = client.post(
        "/personas", json={"nombre": "Temporal"}, headers=headers
    ).json()
    persona_id = persona["id"]

    assert client.delete(f"/personas/{persona_id}", headers=headers).status_code == 204
    assert client.get(f"/personas/{persona_id}", headers=headers).status_code == 404
    assert (
        client.patch(
            f"/personas/{persona_id}",
            json={"nombre": "Resucitada"},
            headers=headers,
        ).status_code
        == 404
    )
    assert client.delete(f"/personas/{persona_id}", headers=headers).status_code == 404
