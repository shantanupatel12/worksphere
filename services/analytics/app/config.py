import os
from functools import lru_cache

LOCAL_DEV_ENVS = {"development", "local"}
LOCAL_DEV_FALLBACK_KEY = "worksphere-local-dev-analytics-key"


def get_analytics_env() -> str:
    return os.getenv("ANALYTICS_ENV", os.getenv("ENVIRONMENT", "production")).strip().lower()


def is_explicit_local_dev() -> bool:
    return get_analytics_env() in LOCAL_DEV_ENVS


def _read_configured_key() -> str:
    key = os.getenv("ANALYTICS_SERVICE_KEY", "").strip()
    if not key or "replace-with" in key.lower():
        return ""
    return key


@lru_cache(maxsize=1)
def get_service_key() -> str | None:
    configured = _read_configured_key()
    if configured:
        return configured

    # Fail closed outside explicitly identified local development
    if is_explicit_local_dev():
        return LOCAL_DEV_FALLBACK_KEY

    return None


def is_service_key_configured() -> bool:
    return bool(_read_configured_key())
