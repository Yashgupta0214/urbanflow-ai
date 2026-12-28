"""UrbanFlow AI FastAPI application entrypoint."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.api.ws import ws_router
from app.config import settings
from app.database.db import init_db
from app.services.ws_hub import ws_hub
from app.simulation.manager import sim_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("urbanflow")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    ws_hub.set_event_loop(asyncio.get_running_loop())
    ok, info = sim_manager.sumo_status()
    if ok:
        logger.info("SUMO available at %s", info)
    else:
        logger.warning("SUMO NOT AVAILABLE: %s", info)
    logger.info("Prediction mode: %s", sim_manager.predictor.mode)
    yield
    sim_manager.shutdown()
    logger.info("UrbanFlow AI shutdown complete.")


app = FastAPI(
    title="UrbanFlow AI API",
    description="Simulation-driven intelligent urban traffic management platform powered by Eclipse SUMO & TraCI.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.FRONTEND_URL,
        "http://127.0.0.1:3000",
        "http://localhost:3000",
        "http://127.0.0.1:3001",
        "http://localhost:3001",
        *[origin.strip() for origin in settings.CORS_ORIGINS.split(",") if origin.strip()],
    ],
    allow_origin_regex=r"https://.*\.railway\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
app.include_router(ws_router)


@app.get("/")
def root() -> dict[str, str]:
    return {
        "name": settings.APP_NAME,
        "tagline": "One Connected City. Smarter Signals. Faster Emergency Response.",
        "docs": "/docs",
        "api": "/api/v1/health",
    }
