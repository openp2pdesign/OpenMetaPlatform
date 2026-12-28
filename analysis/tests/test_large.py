"""
The large project, through the web part. To see the times:

    python -m pytest tests/test_large.py -s
"""

import time

import pytest
from fastapi.testclient import TestClient

from analysis_service import web
from large import large_project, weeks


@pytest.mark.parametrize("cumulative", [False, True])
def test_large(cumulative):
    data = large_project()
    started = time.monotonic()
    response = TestClient(web.app).post("/v1/network", json={
        "actions": data, "periods": weeks(cumulative)})
    seconds = time.monotonic() - started
    assert response.status_code == 200
    answer = response.json()
    assert len(answer["nodes"]) == 500
    for measures in answer["measures"].values():
        assert len(measures["periods"]) == 52
    print("\n%s: %d edges, %.1f s" % (
        "From the start to each week" if cumulative else "Each week",
        len(answer["edges"]), seconds))


def test_large_similar():
    data = large_project()
    started = time.monotonic()
    response = TestClient(web.app).post("/v1/similar", json={
        "actions": data, "network": "discussions",
        "person": data["actions"][0]["actor"]["id"]})
    seconds = time.monotonic() - started
    assert response.status_code == 200
    assert len(response.json()["people"]) > 300
    print("\nSimilar to one person: %.1f s" % seconds)
