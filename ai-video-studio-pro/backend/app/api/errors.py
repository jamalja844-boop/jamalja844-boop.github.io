from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app import services


def install(app: FastAPI) -> None:
    @app.exception_handler(services.NotFound)
    async def _nf(_: Request, e: services.NotFound):
        return JSONResponse({"detail": str(e)}, status_code=404)

    @app.exception_handler(services.Forbidden)
    async def _fb(_: Request, e: services.Forbidden):
        return JSONResponse({"detail": str(e)}, status_code=403)

    @app.exception_handler(ValueError)
    async def _ve(_: Request, e: ValueError):
        return JSONResponse({"detail": str(e)}, status_code=400)
