"""FastAPI application factory for the agent service."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from agent_service.api.routes import router as api_router
from agent_service.providers.llm import LLMProvider, LLMProviderError, create_provider_from_env


def create_app(provider: LLMProvider | None = None) -> FastAPI:
    """Build the app.

    ``provider`` defaults to the env-configured provider (``AGENT_LLM_PROVIDER``,
    default ``mock`` so the service works with zero API keys).

    CORS is intentionally OFF: the browser never talks to this service
    directly, only the NestJS backend does. No CORS middleware is installed.
    """
    app = FastAPI(
        title="agent-service",
        version="1.0.0",
        description=(
            "Bounded LLM reasoning service (Lead Generation, Outreach, Sales Calling,"
            " CRM Integration agents) called by the platform backend."
        ),
    )
    app.state.provider = provider if provider is not None else create_provider_from_env()
    app.include_router(api_router)

    @app.exception_handler(LLMProviderError)
    async def _llm_provider_error(request: Request, exc: LLMProviderError) -> JSONResponse:
        # Provider errors never include credentials (keys are not in messages).
        return JSONResponse(
            status_code=502,
            content={"error": "LLM_PROVIDER_FAILURE", "detail": str(exc)},
        )

    @app.get("/health", tags=["operations"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/ready", tags=["operations"])
    def ready() -> dict[str, str]:
        active: LLMProvider = app.state.provider
        return {"status": "ready", "provider": active.name, "model": active.model}

    return app


app = create_app()
