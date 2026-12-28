"""The example of the platform, with numbers calculated outside this repo."""

import json
import re
from importlib import metadata
from pathlib import Path

import pytest

from analysis_service import network

# Degree, betweenness, PageRank, closeness, eigenvector
EXPECTED = {"anna": (2, 1, 0.486, 1, 0.707),
            "ben": (1, 0, 0.257, 0.667, 0.5),
            "carla": (1, 0, 0.257, 0.667, 0.5)}


def values(answer, period=0):
    return {name: tuple(found[measure] for measure in network.MEASURES)
            for name, found in answer["periods"][period]["people"].items()}


def close(numbers):
    return pytest.approx(numbers, abs=0.0006)


def test_measures(ask, example):
    answer = ask(example)
    found = values(answer)
    assert found.keys() == EXPECTED.keys()
    for name in EXPECTED:
        assert found[name] == close(EXPECTED[name])
    assert answer["periods"][0]["parts"] == 1
    assert tuple(answer["highest"].values()) == close(EXPECTED["anna"])


def test_edges(ask, example):
    answer = ask(example)
    assert answer["nodes"] == [{"id": "anna"}, {"id": "ben"}, {"id": "carla"}]
    assert answer["edges"] == [
        {"id": "changes/a07/person:anna", "source": "carla", "target": "anna",
         "directed": False, "network": "changes", "interaction": "changed",
         "date": "2026-03-04T15:30:00Z"},
        {"id": "answered/a08/person:ben", "source": "anna", "target": "ben",
         "directed": True, "network": "discussions",
         "interaction": "mentioned", "date": "2026-03-04T16:00:00Z"},
        {"id": "answered/a09/person:anna", "source": "ben", "target": "anna",
         "directed": True, "network": "discussions",
         "interaction": "replied to", "date": "2026-03-04T16:20:00Z"}]


def test_similar(similar, example):
    assert similar(example, "ben") == {"anna": 0, "carla": 1}
    assert similar(example, "carla") == {"anna": 0, "ben": 1}
    assert similar(example, "anna") == {"ben": 0, "carla": 0}


def test_changed(ask, similar, changed):
    answer = ask(changed)
    assert len(answer["edges"]) == 4
    edge = answer["edges"][-1]
    assert edge["id"] == "changes/a11/person:carla"
    assert (edge["source"], edge["target"]) == ("ben", "carla")
    assert edge["interaction"] == "deleted with it"
    assert edge["directed"] is False
    for found in values(answer).values():
        assert found == close((2, 0, 0.333, 1, 0.577))
    for name in EXPECTED:
        assert list(similar(changed, name).values()) == close([0.333, 0.333])


def test_codes(ask, example, codes):
    names, coded = ask(example), ask(codes)
    assert len(coded["edges"]) == 3
    # The two files have the same actions in the same order
    code = {}
    for one, other in zip(example["actions"], codes["actions"]):
        if one["actor"]["kind"] == "person":
            code[one["actor"]["id"]] = other["actor"]["id"]
    assert len(code) == 3 and all(each.startswith("P")
                                  for each in code.values())
    for name in EXPECTED:
        assert values(coded)[code[name]] == pytest.approx(values(names)[name])


def test_one_network(ask, example):
    discussions = ask(example, networks=["discussions"])
    assert {edge["network"] for edge in discussions["edges"]} == {
        "discussions"}
    assert discussions["periods"][0]["people"]["carla"] == (
        network.WITHOUT_EDGES)
    # Two people, with a link both ways
    assert values(discussions)["anna"] == close((1, 0, 0.5, 1, 0.707))
    changes = ask(example, networks=["changes"])
    assert [edge["id"] for edge in changes["edges"]] == [
        "changes/a07/person:anna"]
    assert values(changes)["anna"] == close((1, 0, 0.5, 1, 0.707))


def test_only_measures(ask, example):
    answer = ask(example, edges=False)
    assert "edges" not in answer
    assert answer["periods"] == ask(example)["periods"]


def test_versions(ask, example):
    made_with = ask(example)["made_with"]
    lines = (Path(network.__file__).parent.parent / "requirements.txt"
             ).read_text().splitlines()
    assert "igraph==" + made_with["igraph"] in lines
    assert "networkx==" + made_with["networkx"] in lines
    # What is installed, not only what is asked for
    url = json.loads(metadata.distribution("platform_analysis").read_text(
        "direct_url.json"))["url"]
    assert url in lines
    assert re.search(r"/(\w+)\.zip$", url)[1] == made_with[
        "platform_analysis"]
