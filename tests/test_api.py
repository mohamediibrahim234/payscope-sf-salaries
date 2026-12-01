import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.model import normalize_title


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_normalize_title():
    assert normalize_title("POLICE OFFICER III") == normalize_title("Police Officer 3") == "police officer 3"
    assert normalize_title("  Transit   Operator ") == "transit operator"


def test_health(client):
    body = client.get("/health").json()
    assert body["app"] == "PayScope"
    assert body["model_loaded"] is True
    assert body["test_r2"] > 0.6


def test_index_served(client):
    r = client.get("/")
    assert r.status_code == 200
    assert "PayScope" in r.text


def test_meta(client):
    meta = client.get("/api/meta").json()
    assert meta["years"] == [2011, 2012, 2013, 2014]
    # the model must beat the "average pay of the job" baseline
    assert meta["test_metrics"]["r2"] >= meta["baselines"]["job_mean"]["r2"]


def test_job_search(client):
    hits = client.get("/api/jobs", params={"q": "nurse"}).json()
    assert any(h["title"] == "Registered Nurse" for h in hits)
    assert all("nurse" in h["title"].lower() for h in hits[:3])


def test_predict_any_spelling(client):
    a = client.post("/api/predict", json={"job_title": "REGISTERED NURSE", "year": 2014}).json()
    b = client.post("/api/predict", json={"job_title": "registered nurse", "year": 2014}).json()
    assert a["predicted_total_pay"] == b["predicted_total_pay"]
    assert 80_000 < a["predicted_total_pay"] < 160_000
    assert a["range_p25"] <= a["job_median"] <= a["range_p75"]
    assert len(a["similar_jobs"]) == 5


def test_chief_paid_more_than_aide(client):
    chief = client.post("/api/predict", json={"job_title": "Chief of Police", "year": 2014}).json()
    aide = client.post("/api/predict", json={"job_title": "Public Svc Aide-Public Works", "year": 2014}).json()
    assert chief["predicted_total_pay"] > 3 * aide["predicted_total_pay"]


def test_unknown_title_suggests(client):
    r = client.post("/api/predict", json={"job_title": "polise oficer", "year": 2014})
    assert r.status_code == 404
    assert "Police Officer" in r.json()["suggestions"]


@pytest.mark.parametrize("bad", [
    {"job_title": "Firefighter", "year": 2030},
    {"job_title": "x", "year": 2014},
    {"year": 2014},
])
def test_validation(client, bad):
    assert client.post("/api/predict", json=bad).status_code == 422
