from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class HealthResponse(BaseModel):
    status: str
    service: str


@router.get("/health", response_model=HealthResponse, tags=["meta"])
async def health_check() -> HealthResponse:
    """Liveness probe — used by load balancers and CI smoke tests."""
    return HealthResponse(status="ok", service="nutrisense-backend-api")
