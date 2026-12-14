import asyncio
from unittest.mock import patch

import pytest

from routers import jobs


@pytest.mark.asyncio
async def test_health_reports_capabilities(client):
    res = await client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert "xtb_available" in data
    assert data["rdkit_available"] is True
    assert data["max_jobs"] >= 1


@pytest.mark.asyncio
async def test_cp_estimate_verified_and_custom_smiles(client):
    res = await client.post("/api/cp-estimate", json={"smiles": "O=C(O)c1ccc(cc1)C(=O)O", "temperature_c": 120.0})
    assert res.status_code == 200
    data = res.json()
    assert data["cp_final_j_mol_k"] == pytest.approx(147.90, rel=1e-4)
    assert data["linker_mw"] > 100.0

    custom = await client.post("/api/cp-estimate", json={"smiles": "CC(=O)Oc1ccccc1C(=O)O", "temperature_c": 85.0})
    assert custom.status_code == 200
    assert custom.json()["cp_final_j_mol_k"] > 0

    bad = await client.post("/api/cp-estimate", json={"smiles": "-"})
    assert bad.status_code == 400


@pytest.mark.asyncio
async def test_gateway_secret_guard(client, monkeypatch):
    monkeypatch.setenv("GATEWAY_SECRET", "super-secret-token")

    # /health stays open for probes
    assert (await client.get("/health")).status_code == 200

    # Protected route rejects missing/wrong secret
    res_no_secret = await client.post("/api/cp-estimate", json={"smiles": "C(=O)O"})
    assert res_no_secret.status_code == 403

    res_ok = await client.post(
        "/api/cp-estimate",
        json={"smiles": "C(=O)O"},
        headers={"X-Gateway-Secret": "super-secret-token"},
    )
    assert res_ok.status_code == 200


@pytest.mark.asyncio
async def test_xtb_job_unavailable_and_mocked_async_lifecycle(client):
    jobs._JOBS.clear()

    with patch.object(jobs.xtb_runner, "XTB_AVAILABLE", False):
        res_503 = await client.post(
            "/api/jobs/xtb",
            files={"file_embedded": ("linker.xyz", b"2\n\nC 0 0 0\nO 0 0 1.2\n", "text/plain")},
        )
        assert res_503.status_code == 503

    fake_analysis = {
        "success": True,
        "conformational_energy_kcal": 42.5,
        "rmsd_final_angstrom": 0.18,
        "me_delta_length_angstrom": 0.01,
        "me_delta_angle_deg": 0.5,
        "embedded_energy_kcal": -1000.0,
        "free_energy_kcal": -1042.5,
        "free_structure": {"atoms": ["C"], "coords": [[0, 0, 0]]},
        "embedded_structure": {"atoms": ["C"], "coords": [[0, 0, 0.1]]},
    }

    with (
        patch.object(jobs.xtb_runner, "XTB_AVAILABLE", True),
        patch.object(jobs.xtb_runner, "analyze_two_xyz_files", return_value=fake_analysis),
    ):
        submit = await client.post(
            "/api/jobs/xtb",
            files={
                "file_free": ("../../evil_free.xyz", b"1\n\nC 0 0 0\n", "text/plain"),
                "file_embedded": ("embedded.xyz", b"1\n\nC 0 0 0.1\n", "text/plain"),
            },
        )
        assert submit.status_code == 202
        job_id = submit.json()["job_id"]

        for _ in range(25):
            poll = await client.get(f"/api/jobs/{job_id}")
            assert poll.status_code == 200
            body = poll.json()
            if body["status"] == "done":
                assert body["results"]["conformational_energy_kcal"] == pytest.approx(42.5)
                assert body["results"]["stability_score"] == "Very Stable"
                assert body["results"]["upload_mode"] == "two_xyz"
                break
            await asyncio.sleep(0.05)
        else:
            pytest.fail("xTB job did not reach 'done' state")


@pytest.mark.asyncio
async def test_xtb_job_queue_backpressure_429(client):
    jobs._JOBS.clear()
    jobs._JOBS["busy1"] = {"status": "running", "results": None, "error": None, "updated_at": 9999999999.0}
    jobs._JOBS["busy2"] = {"status": "queued", "results": None, "error": None, "updated_at": 9999999999.0}
    try:
        with patch.object(jobs.xtb_runner, "XTB_AVAILABLE", True):
            res = await client.post(
                "/api/jobs/xtb",
                files={"file_embedded": ("a.xyz", b"1\n\nC 0 0 0\n", "text/plain")},
            )
            assert res.status_code == 429
    finally:
        jobs._JOBS.clear()
