from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request, Response

app = FastAPI()


def get_env(request: Request) -> Any:
    return request.scope["env"]


@app.get("/api/health")
async def health() -> dict[str, bool]:
    return {"ok": True}


@app.get("/{path:path}", include_in_schema=False)
async def assets(request: Request, env: Annotated[Any, Depends(get_env)]) -> Response:
    resp = await env.ASSETS.fetch(str(request.url))
    return Response(
        content=await resp.bytes(),
        status_code=resp.status,
        media_type=resp.headers.get("content-type"),
    )
