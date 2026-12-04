from fastapi import FastAPI

from app.routers import auth, health, usuarios

app = FastAPI(
    title="Finanzas Personales API",
    description="API REST para gestión de finanzas personales en Python y PostgreSQL.",
    version="0.1.0",
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(usuarios.router)
