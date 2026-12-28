"""Application configuration loaded from environment variables / .env file."""

from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Project root = thakur_hackathon/
BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "UrbanFlow AI"
    APP_ENV: str = "development"

    BACKEND_HOST: str = "127.0.0.1"
    BACKEND_PORT: int = 8000
    FRONTEND_URL: str = "http://localhost:3000"
    CORS_ORIGINS: str = ""

    SUMO_HOME: str = ""
    SUMO_BINARY: str = "sumo"
    SUMO_CONFIG: str = str(PROJECT_ROOT / "simulation" / "city.sumocfg")
    SUMO_NET_FILE: str = str(PROJECT_ROOT / "simulation" / "network" / "city.net.xml")
    GEO_TRANSFORM_FILE: str = str(PROJECT_ROOT / "simulation" / "network" / "geo_transform.json")
    SCENARIOS_DIR: str = str(PROJECT_ROOT / "simulation" / "scenarios")
    FRONTEND_DATA_DIR: str = str(PROJECT_ROOT / "frontend" / "public" / "data")
    ROUTES_DIR: str = str(PROJECT_ROOT / "simulation" / "routes")

    SUMO_STEP_LENGTH: float = 1.0
    DATABASE_URL: str = f"sqlite:///{(BACKEND_DIR / 'urbanflow.db').as_posix()}"

    SIMULATION_UPDATE_HZ: float = 1.0
    TRAFFIC_ANALYSIS_INTERVAL: int = 5
    METRIC_SAVE_INTERVAL: int = 10

    CONGESTION_MODEL_PATH: str = str(PROJECT_ROOT / "ml" / "models" / "congestion_model.pkl")

    DEFAULT_VEHICLES: int = 100
    MAX_VEHICLES: int = 200

    SIGNAL_MIN_GREEN: int = 10
    SIGNAL_MAX_GREEN: int = 45
    SIGNAL_DECISION_INTERVAL: int = 5
    FORECAST_HORIZON: int = 45
    CONGESTION_MODERATE_THRESHOLD: float = 0.35
    CONGESTION_HIGH_THRESHOLD: float = 0.65


settings = Settings()
