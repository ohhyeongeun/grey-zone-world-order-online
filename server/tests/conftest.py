import os
import sys
import tempfile
from pathlib import Path

_tmp = tempfile.mkdtemp(prefix="gz-test-")
os.environ["DATABASE_URL"] = os.environ.get("GREYZONE_TEST_DATABASE_URL") or f"sqlite:///{_tmp}/test.db"
os.environ["GREYZONE_TICK_SECONDS"] = "0"
os.environ["GREYZONE_COLLECT_MINUTES"] = "0"
os.environ["GREYZONE_ADMIN_USERNAME"] = "admin_user"
os.environ["GREYZONE_STATIC"] = "/nonexistent"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core import limiter  # noqa: E402
from app.main import app  # noqa: E402

PW = "correct-horse-1"


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def _reset_rate():
    limiter.reset()
    yield


_n = [0]


def make_user(client, prefix="u", archetype="researcher", country="KR"):
    _n[0] += 1
    name = f"{prefix}{_n[0]}x"
    r = client.post("/api/auth/register", json={"username": name, "password": PW})
    assert r.status_code == 200, r.text
    tok = client.post("/api/auth/login", json={"username": name, "password": PW}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    r = client.post("/api/characters", json={"name": f"C{name}", "archetype": archetype, "country": country}, headers=h)
    assert r.status_code == 200, r.text
    return name, h, tok


@pytest.fixture
def mk(client):
    return lambda **kw: make_user(client, **kw)


@pytest.fixture(scope="session")
def admin(client):
    client.post("/api/auth/register", json={"username": "admin_user", "password": PW})
    tok = client.post("/api/auth/login", json={"username": "admin_user", "password": PW}).json()["token"]
    return {"Authorization": f"Bearer {tok}"}
