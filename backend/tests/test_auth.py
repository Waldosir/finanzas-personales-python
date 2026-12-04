from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Usuario


def test_registro_usuario_exitoso_y_contrasena_hasheada(
    client: TestClient,
    db_session: Session,
) -> None:
    """Registrar un usuario devuelve 201, oculta el hash y guarda la contraseña hasheada en BD."""
    payload = {
        "nombre_usuario": "aldair_test",
        "contrasena": "PasswordSegura123!",
    }

    response = client.post("/auth/register", json=payload)

    assert response.status_code == 201
    data = response.json()
    assert data["nombre_usuario"] == "aldair_test"
    assert "id" in data
    assert "creado_en" in data
    assert "contrasena" not in data
    assert "contrasena_hash" not in data

    usuario_bd = db_session.scalar(
        select(Usuario).where(Usuario.nombre_usuario == "aldair_test")
    )
    assert usuario_bd is not None
    assert usuario_bd.esta_eliminado is False
    assert usuario_bd.contrasena_hash != payload["contrasena"]
    assert usuario_bd.contrasena_hash.startswith("$argon2")


def test_registro_rechaza_usuario_duplicado(client: TestClient) -> None:
    """No permite registrar dos usuarios con el mismo nombre_usuario (409 Conflict)."""
    payload = {
        "nombre_usuario": "usuario_repetido",
        "contrasena": "PasswordSegura123!",
    }

    primera = client.post("/auth/register", json=payload)
    assert primera.status_code == 201

    segunda = client.post("/auth/register", json=payload)
    assert segunda.status_code == 409


def test_registro_rechaza_datos_invalidos(client: TestClient) -> None:
    """Rechaza nombres muy cortos o contraseñas de menos de 8 caracteres (422)."""
    response = client.post(
        "/auth/register",
        json={"nombre_usuario": "ab", "contrasena": "123"},
    )
    assert response.status_code == 422


def test_login_exitoso_devuelve_jwt(client: TestClient) -> None:
    """Iniciar sesión con credenciales válidas devuelve un token JWT Bearer."""
    credenciales = {
        "nombre_usuario": "usuario_login",
        "contrasena": "PasswordSegura123!",
    }
    assert client.post("/auth/register", json=credenciales).status_code == 201

    response = client.post("/auth/login", json=credenciales)

    assert response.status_code == 200
    data = response.json()
    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str)
    assert len(data["access_token"].split(".")) == 3


def test_login_rechaza_contrasena_incorrecta(client: TestClient) -> None:
    """Rechaza login cuando la contraseña no coincide (401 Unauthorized)."""
    client.post(
        "/auth/register",
        json={"nombre_usuario": "usuario_clave_mal", "contrasena": "PasswordSegura123!"},
    )

    response = client.post(
        "/auth/login",
        json={"nombre_usuario": "usuario_clave_mal", "contrasena": "OtraPassword999!"},
    )
    assert response.status_code == 401


def test_login_rechaza_usuario_inexistente(client: TestClient) -> None:
    """Rechaza login cuando el usuario no existe (401 Unauthorized)."""
    response = client.post(
        "/auth/login",
        json={"nombre_usuario": "no_existe_nadie", "contrasena": "PasswordSegura123!"},
    )
    assert response.status_code == 401


def test_perfil_propio_autenticado(client: TestClient) -> None:
    """GET /usuarios/me devuelve el perfil del usuario dueño del JWT."""
    credenciales = {
        "nombre_usuario": "usuario_perfil",
        "contrasena": "PasswordSegura123!",
    }
    reg = client.post("/auth/register", json=credenciales)
    assert reg.status_code == 201
    usuario_id = reg.json()["id"]

    login = client.post("/auth/login", json=credenciales)
    token = login.json()["access_token"]

    response = client.get(
        "/usuarios/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == usuario_id
    assert data["nombre_usuario"] == "usuario_perfil"
    assert "contrasena_hash" not in data


def test_perfil_rechaza_sin_token_o_token_invalido(client: TestClient) -> None:
    """GET /usuarios/me devuelve 401 si no se envía token o si el token está manipulado."""
    sin_token = client.get("/usuarios/me")
    assert sin_token.status_code == 401

    token_falso = client.get(
        "/usuarios/me",
        headers={"Authorization": "Bearer token.falso.invalido"},
    )
    assert token_falso.status_code == 401


def test_borrado_logico_usuario_invalida_sesion_y_login(
    client: TestClient,
    db_session: Session,
) -> None:
    """DELETE /usuarios/me marca esta_eliminado=TRUE e impide usar el token o volver a hacer login."""
    credenciales = {
        "nombre_usuario": "usuario_a_borrar",
        "contrasena": "PasswordSegura123!",
    }
    reg = client.post("/auth/register", json=credenciales)
    assert reg.status_code == 201
    usuario_id = reg.json()["id"]

    token = client.post("/auth/login", json=credenciales).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    delete_resp = client.delete("/usuarios/me", headers=headers)
    assert delete_resp.status_code == 204

    db_session.expire_all()
    usuario_bd = db_session.get(Usuario, usuario_id)
    assert usuario_bd is not None
    assert usuario_bd.esta_eliminado is True

    # El token anterior ya no debe servir porque el usuario está eliminado
    me_despues = client.get("/usuarios/me", headers=headers)
    assert me_despues.status_code == 401

    # Tampoco debe poder volver a iniciar sesión
    login_despues = client.post("/auth/login", json=credenciales)
    assert login_despues.status_code == 401
