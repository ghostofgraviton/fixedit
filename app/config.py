import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    env: str
    pepper: str
    db_path: str
    session_days: int

    @property
    def is_prod(self) -> bool:
        return self.env == "prod"


def load_settings() -> Settings:
    env = os.environ.get("FIXIT_ENV", "dev").strip().lower()
    if env not in {"dev", "test", "prod"}:
        raise RuntimeError(f"Invalid FIXIT_ENV: {env}")

    raw_pepper = os.environ.get("FIXIT_PEPPER", "").strip()
    if not raw_pepper:
        if env == "prod":
            raise RuntimeError("FIXIT_PEPPER must be set when FIXIT_ENV=prod")
        raw_pepper = "fixitdesk-dev-pepper"

    db_path = os.environ.get("FIXIT_DB_PATH", "data/fixedit.db").strip() or "data/fixedit.db"

    try:
        session_days = int(os.environ.get("FIXIT_SESSION_DAYS", "7"))
    except ValueError as exc:
        raise RuntimeError("FIXIT_SESSION_DAYS must be an integer") from exc

    if session_days < 1:
        raise RuntimeError("FIXIT_SESSION_DAYS must be at least 1")

    return Settings(
        env=env,
        pepper=raw_pepper,
        db_path=db_path,
        session_days=session_days,
    )


settings = load_settings()
