from ipaddress import IPv4Network, IPv6Network, ip_network
import logging
from pathlib import Path
import re

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE_PATH = Path(__file__).resolve().parent.parent / ".env"
_MODEL_NAME_PATTERN = re.compile(r"^[a-zA-Z0-9._-]+$")
_logger = logging.getLogger("briefready")


class Settings(BaseSettings):
    gemini_api_key: str = Field(default="", repr=False)
    gemini_model: str = "gemini-3.5-flash-lite"
    max_request_chars: int = Field(default=6000, ge=100, le=50000)
    max_request_body_bytes: int = Field(default=1_048_576, ge=16_384, le=10_485_760)
    llm_timeout_seconds: float = Field(default=10.0, gt=0.0, le=120.0)
    total_analysis_budget_seconds: float = Field(default=24.0, gt=0.0, le=300.0)
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    trusted_proxy_ips: str = ""
    trusted_proxy_hops: int = Field(default=1, ge=1, le=20)

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("gemini_api_key")
    @classmethod
    def _clean_api_key(cls, value: str) -> str:
        return value.strip()

    @field_validator("gemini_model")
    @classmethod
    def _validate_model_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned or not _MODEL_NAME_PATTERN.fullmatch(cleaned):
            raise ValueError(
                "GEMINI_MODEL must contain only alphanumeric characters, dots, underscores, or hyphens."
            )
        return cleaned

    @property
    def cors_origins(self) -> list[str]:
        origins: list[str] = []
        for entry in self.allowed_origins.split(","):
            cleaned = entry.strip().rstrip("/")
            if not cleaned:
                continue
            if cleaned == "*":
                _logger.warning(
                    "Ignoring wildcard '*' in ALLOWED_ORIGINS; specify explicit http(s) origins."
                )
                continue
            if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
                _logger.warning(
                    "Ignoring invalid CORS origin entry without http(s) scheme."
                )
                continue
            if cleaned not in origins:
                origins.append(cleaned)
        return origins

    @property
    def trusted_proxy_networks(self) -> list[IPv4Network | IPv6Network]:
        networks: list[IPv4Network | IPv6Network] = []
        for entry in self.trusted_proxy_ips.split(","):
            cleaned = entry.strip()
            if not cleaned:
                continue
            try:
                networks.append(ip_network(cleaned, strict=False))
            except ValueError:
                _logger.warning("Ignoring invalid TRUSTED_PROXY_IPS entry.")
                continue
        return networks

    @property
    def has_api_key(self) -> bool:
        return bool(self.gemini_api_key.strip())


settings = Settings()