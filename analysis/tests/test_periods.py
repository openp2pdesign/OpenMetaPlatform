"""Periods, people without edges, ids of the edges."""

import copy

import pytest

from analysis_service import network

EMPTY = dict.fromkeys(["betweenness", "pagerank", "closeness", "eigenvector"])
NOTHING = {
    "discussions": {"degree": 0, "in_degree": 0, "out_degree": 0, **EMPTY},
    "changes": {"degree": 0, **EMPTY}}


def periods(answer, name="discussions"):
    return answer["measures"][name]["periods"]


def action(number, actor, verb="commented", kind="discussion", **more):
    return {"id": "a%d" % number, "date": "2026-03-01T10:00:00Z",
            "actor": {"kind": "person", "id": actor}, "verb": verb,
            "object": {"kind": kind, "id": "one"}, **more}


def project(*actions):
    return {"format": "openmeta-actions", "formatVersion": "0.1",
            "actions": list(actions)}


def test_cut_after_the_history(ask, example):
    """carla changed on 4 March what anna made on 2 March."""
    answer = ask(example, periods=[
        {"from": "2026-03-04", "to": "2026-03-04"},
        {"from": "2026-03-02", "to": "2026-03-03"},
        {"to": "2026-03-04"}, {"from": "2026-03-05"}])
    for name, person, degree in [
            ("discussions", "ben", 2), ("changes", "carla", 1)]:
        four, before, until, after = periods(answer, name)
        assert four["people"] == until["people"]
        assert four["parts"] == 1
        assert four["people"][person]["degree"] == degree
        assert (four["from"], four["to"]) == ("2026-03-04", "2026-03-04")
        assert (until["from"], until["to"]) == (None, "2026-03-04")
        for each in (before, after):
            assert each["parts"] == 0
            assert list(each["people"]) == ["anna", "ben", "carla"]
            assert all(values == {**NOTHING[name], "community": None}
                       for values in each["people"].values())
    # All the dates
    assert len(answer["edges"]) == 3


@pytest.mark.parametrize("date, day", [
    ("2026-03-04T00:00:00Z", "2026-03-04"),
    ("2026-03-04T23:59:59.999Z", "2026-03-04"),
    # In UTC it is the day after
    ("2026-03-04T23:30:00-02:00", "2026-03-05")])
def test_both_days_count_in_utc(ask, date, day):
    data = project(action(1, "anna", mentions=["ben"], date=date))
    days = ["2026-03-03", "2026-03-04", "2026-03-05"]
    answer = ask(data, periods=[{"from": each, "to": each} for each in days])
    assert [each["people"]["ben"]["degree"] for each in periods(answer)] == [int(each == day) for each in days]
    assert answer["edges"][0]["date"].startswith(day)


def test_date_with_milliseconds(ask):
    data = project(action(1, "anna", mentions=["ben"],
                          date="2026-03-04T10:00:00.250Z"),
                   action(2, "anna", mentions=["ben"],
                          date="2026-03-04T10:00:00.000Z"))
    assert [edge["date"] for edge in ask(data)["edges"]] == [
        "2026-03-04T10:00:00.250Z", "2026-03-04T10:00:00Z"]


def test_everybody_is_a_node(ask):
    data = project(
        action(1, "acts"), action(2, "acts", mentions=["mentioned", None]),
        {**action(3, "acts", "invited"),
         "object": {"kind": "person", "id": "invited"}},
        {**action(4, None, "removed"),
         "object": {"kind": "person", "id": "removed"}},
        {**action(5, "acts", "edited"),
         "actor": {"kind": "system", "id": "platform"}})
    answer = ask(data)
    assert [node["id"] for node in answer["nodes"]] == [
        "acts", "invited", "mentioned", "removed"]
    people = periods(answer)[0]["people"]
    assert people["invited"] == network.without_edges(
        network.MEASURES)
    assert people["mentioned"]["degree"] == 1


def test_no_edges_to_oneself(ask):
    data = project(action(1, "anna", mentions=["anna"]),
                   action(2, "anna", replyTo="a1"),
                   action(3, "anna", "edited", "activity"),
                   action(4, "anna", "edited", "activity"))
    answer = ask(data)
    assert answer["edges"] == []
    for name in network.NETWORKS:
        assert periods(answer, name)[0]["people"]["anna"]["degree"] == 0


def test_highest_is_over_all_the_periods(ask, changed):
    days = [{"from": day, "to": day} for day in (
        "2026-03-04", "2026-03-06", "2026-03-07")]
    highest = ask(changed, periods=[{}, *days])["measures"]["changes"][
        "highest"]
    assert (highest["degree"], highest["betweenness"]) == (2, 1)
    # On each day only two people have edges
    highest = ask(changed, periods=days)["measures"]["changes"]["highest"]
    assert (highest["degree"], highest["betweenness"]) == (1, 0)
    answer = ask(changed, periods=days[2:])
    for name in network.NETWORKS:
        assert answer["measures"][name]["highest"] == NOTHING[name]


def test_empty_project(ask):
    answer = ask(project())
    assert answer["nodes"] == answer["edges"] == []
    for name in network.NETWORKS:
        assert answer["measures"][name] == {
            "periods": [{"from": None, "to": None, "parts": 0, "people": {}}],
            "highest": NOTHING[name]}


def test_similar_in_a_period(similar, changed):
    assert similar(changed, "changes", "ben",
                   period={"from": "2026-03-04"}) == {"anna": 1, "carla": 0}
    assert similar(changed, "changes", "ben",
                   period={"from": "2026-03-05"}) == {"carla": 0}
    # Nobody has edges in this period
    assert similar(changed, "changes", "ben",
                   period={"from": "2026-03-07"}) == {}


def test_similar_without_edges(similar, example):
    """carla has no edges in the discussions: there is nothing to compare."""
    assert similar(example, "discussions", "carla") == {}


def test_ids_are_different(ask, changed):
    """
    One action reaches the same person in more than one way: it answers and
    mentions, or deletes an item and what the platform deletes with it.
    """
    data = copy.deepcopy(changed)
    data["actions"][8]["mentions"] = ["anna", "carla", "carla"]
    data["actions"].insert(6, {
        "id": "both", "date": "2026-03-04T10:00:00Z", "verb": "edited",
        "actor": {"kind": "person", "id": "carla"},
        "object": {"kind": "activity", "id": "act2"}})
    ids = [edge["id"] for edge in ask(data)["edges"]]
    assert "answered/a09/person:anna" in ids
    assert "changes/a11/person:carla" in ids
    assert len(ids) == len(set(ids))
