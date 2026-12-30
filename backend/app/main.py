from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.routers import (
    auth,
    cuentas,
    health,
    movimientos,
    personas,
    prestamos,
    resumen,
    usuarios,
)

app = FastAPI(
    title="Finanzas Personales API",
    description="API REST para gestión de finanzas personales en Python y PostgreSQL.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(usuarios.router)
app.include_router(cuentas.router)
app.include_router(personas.router)
app.include_router(prestamos.router)
app.include_router(movimientos.router)
app.include_router(resumen.router)
