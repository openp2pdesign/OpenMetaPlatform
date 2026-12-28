"""
The large project, through the web part. To see the times:

    python -m pytest tests/test_large.py -s
"""

import time

import pytest
from fastapi.testclient import TestClient

from analysis_service import network, web
from large import large_project, weeks


def measure(**request):
    """The answer about the large project, and its seconds."""
    started = time.monotonic()
    response = TestClient(web.app).post("/v1/network", json={
        "actions": large_project(), **request})
    seconds = time.monotonic() - started
    assert response.status_code == 200
    answer = response.json()
    assert len(answer["nodes"]) == 500
    for measures in answer["measures"].values():
        assert len(measures["periods"]) == 52
    return answer, seconds


def test_each_week():
    answer, seconds = measure(periods=weeks())
    print("\nEach week: %d edges, %.1f s" % (len(answer["edges"]), seconds))


@pytest.mark.parametrize("measures", [
    *([each] for each in network.MEASURES), network.MEASURES],
    ids=lambda measures: measures[0] if len(measures) == 1 else "all")
def test_from_the_start(measures):
    _, seconds = measure(periods=weeks(cumulative=True), measures=measures,
                         edges=False)
    print("\nFrom the start to each week, %s: %.1f s" % (
        measures[0] if len(measures) == 1 else "all", seconds))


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
