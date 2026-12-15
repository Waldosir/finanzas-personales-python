from pathlib import Path
from urllib.parse import quote_plus

from pydantic_settings import BaseSettings, SettingsConfigDict

# Ruta a la raíz del repositorio (donde vive .env-backend en desarrollo local)
ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Configuración central del backend cargada desde variables de entorno o .env-backend."""

    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str
    POSTGRES_USER: str
    POSTGRES_PASSWORD: str

    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    CORS_ORIGINS: str

    model_config = SettingsConfigDict(
        env_file=ROOT_DIR / ".env-backend",
        env_file_encoding="utf-8",
        extra="ignore", # Evita que pydantic arroje error si hay más variable que las declarada
    )

    @property # Se llama como variable en lugar de llamare como función
    def database_url(self) -> str:
        """Construye la URL de conexión para SQLAlchemy con el driver psycopg (v3)."""
        user = quote_plus(self.POSTGRES_USER) #Carácteres especiales se guardan como URL encoded
        password = quote_plus(self.POSTGRES_PASSWORD)
        return (
            f"postgresql+psycopg://{user}:{password}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )


    @property
    def cors_origins_list(self) -> list[str]:
        """Convierte CORS_ORIGINS (separado por comas) en una lista limpia de orígenes."""
        return [
            origin.strip()
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]


settings = Settings()
