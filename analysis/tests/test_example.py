"""The example of the platform, with numbers calculated outside this repo."""

import json
import re
from importlib import metadata
from pathlib import Path

import pytest

from analysis_service import network

# Degree, betweenness, PageRank, closeness, eigenvector
TALK = (2, 0, 0.5, 1, 0.707)
TWO = (1, 0, 0.5, 1, 0.707)
MIDDLE = (2, 1, 0.486, 1, 0.707)
END = (1, 0, 0.257, 0.667, 0.5)
NOBODY = (0, None, None, None, None)


def check(answer, network_name, expected):
    """The values of each person, and the highest ones."""
    found = answer["measures"][network_name]
    period, = found["periods"]
    assert period["parts"] == 1
    assert period["people"].keys() == expected.keys()
    names = ["degree", "betweenness", "pagerank", "closeness", "eigenvector"]
    for person, values in expected.items():
        values = [value if value is None else pytest.approx(value, abs=6e-4)
                  for value in values]
        assert [period["people"][person][name] for name in names] == values
    highest = [max(value for value in column if value is not None)
               for column in zip(*expected.values())]
    assert [found["highest"][name] for name in names] == pytest.approx(
        highest, abs=6e-4)


def test_measures(ask, example):
    answer = ask(example)
    assert list(answer["measures"]) == ["discussions", "changes"]
    check(answer, "discussions", {"anna": TALK, "ben": TALK, "carla": NOBODY})
    check(answer, "changes", {"anna": TWO, "ben": NOBODY, "carla": TWO})


def test_in_and_out_degree(ask, example):
    """Only discussions have a direction."""
    example["actions"][8]["mentions"] = ["carla"]
    measures = ask(example)["measures"]
    people = measures["discussions"]["periods"][0]["people"]
    assert {name: (each["degree"], each["in_degree"], each["out_degree"])
            for name, each in people.items()} == {
        "anna": (2, 1, 1), "ben": (3, 1, 2), "carla": (1, 1, 0)}
    assert measures["discussions"]["highest"]["out_degree"] == 2
    assert "in_degree" not in measures["changes"]["highest"]
    for each in measures["changes"]["periods"][0]["people"].values():
        assert "in_degree" not in each and "out_degree" not in each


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
    assert similar(example, "discussions", "anna") == {"ben": 0}
    assert similar(example, "changes", "anna") == {"carla": 0}


def test_changed(ask, similar, example, changed):
    answer = ask(changed)
    assert len(answer["edges"]) == 4
    edge = answer["edges"][-1]
    assert edge["id"] == "changes/a11/person:carla"
    assert (edge["source"], edge["target"]) == ("ben", "carla")
    assert edge["interaction"] == "deleted with it"
    assert edge["directed"] is False
    assert answer["measures"]["discussions"] == (
        ask(example)["measures"]["discussions"])
    check(answer, "changes", {"anna": END, "ben": END, "carla": MIDDLE})
    assert similar(changed, "changes", "anna") == {"ben": 1, "carla": 0}
    assert similar(changed, "changes", "ben") == {"anna": 1, "carla": 0}
    assert similar(changed, "changes", "carla") == {"anna": 0, "ben": 0}


def test_codes(ask, example, codes):
    # The two files have the same actions in the same order
    code = {}
    for one, other in zip(example["actions"], codes["actions"]):
        if one["actor"]["kind"] == "person":
            code[one["actor"]["id"]] = other["actor"]["id"]
    assert len(code) == 3 and all(each.startswith("P")
                                  for each in code.values())
    answer = ask(codes)
    assert len(answer["edges"]) == 3
    check(answer, "discussions", {
        code["anna"]: TALK, code["ben"]: TALK, code["carla"]: NOBODY})
    check(answer, "changes", {
        code["anna"]: TWO, code["ben"]: NOBODY, code["carla"]: TWO})


@pytest.mark.parametrize("name, number", [("discussions", 2), ("changes", 1)])
def test_one_network(ask, example, name, number):
    both, one = ask(example), ask(example, networks=[name])
    assert one["measures"] == {name: both["measures"][name]}
    assert [edge["network"] for edge in one["edges"]] == [name] * number
    assert one["nodes"] == both["nodes"]


@pytest.mark.parametrize("chosen", [
    *([each] for each in network.MEASURES), ["community", "degree", "degree"]])
def test_chosen_measures(ask, example, monkeypatch, chosen):
    """The same values as with all of them, and no other is calculated."""
    everything = ask(example)["measures"]

    def not_asked(*_):
        raise AssertionError("This measure was not asked")
    for name in set(network.MEASURES) - set(chosen):
        monkeypatch.setattr(network.Period, name, not_asked)
    some = ask(example, measures=chosen)["measures"]
    for name, all_of_them in everything.items():
        one, = some[name]["periods"]
        other, = all_of_them["periods"]
        kept = [each for each in network.MEASURES if each in chosen
                and each in other["people"]["anna"]]
        assert one == {**other, "people": {
            person: {each: values[each] for each in kept}
            for person, values in other["people"].items()}}
        assert some[name]["highest"] == {
            each: all_of_them["highest"][each]
            for each in kept if each != "community"}


def test_direction_is_left_out_in_changes(ask, example):
    changes = ask(example, measures=["in_degree"])["measures"]["changes"]
    assert changes["highest"] == {}
    assert changes["periods"][0]["people"] == {
        "anna": {}, "ben": {}, "carla": {}}


def test_only_measures(ask, example):
    answer = ask(example, edges=False)
    assert "edges" not in answer
    assert answer["measures"] == ask(example)["measures"]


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
    assert made_with["platform_analysis"] == "%s (%s)" % (
        metadata.version("platform_analysis"),
        re.search(r"/(\w+)\.zip$", url)[1])
