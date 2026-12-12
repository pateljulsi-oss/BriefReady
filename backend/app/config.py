from ipaddress import IPv4Network, IPv6Network, ip_network
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE_PATH = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    max_request_chars: int = 6000
    llm_timeout_seconds: float = 10.0
    total_analysis_budget_seconds: float = 24.0
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    trusted_proxy_ips: str = ""
    trusted_proxy_hops: int = 1

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.allowed_origins.split(",")
            if origin.strip()
        ]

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
                continue
        return networks

    @property
    def has_api_key(self) -> bool:
        return bool(self.gemini_api_key.strip())


settings = Settings()