from types import SimpleNamespace
from typing import ClassVar

from fastapi.testclient import TestClient

from app.main import app, get_env


class FakeResponse:
    status = 200
    headers: ClassVar[dict[str, str]] = {"content-type": "text/html"}

    async def bytes(self) -> bytes:
        return b"<!doctype html><title>Musee</title>"


class FakeAssets:
    def __init__(self) -> None:
        self.urls: list[str] = []

    async def fetch(self, url: str) -> FakeResponse:
        self.urls.append(url)
        return FakeResponse()


def test_health():
    assert TestClient(app).get("/api/health").json() == {"ok": True}


def test_other_paths_proxy_to_assets():
    assets = FakeAssets()
    app.dependency_overrides[get_env] = lambda: SimpleNamespace(ASSETS=assets)
    try:
        r = TestClient(app).get("/salle/espace")
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 200
    assert r.text.startswith("<!doctype html")
    assert assets.urls == ["http://testserver/salle/espace"]
