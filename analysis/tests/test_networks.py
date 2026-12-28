"""
Invented networks, many of them in separate parts: each measure against a
separate calculation in networkx, on a network made here from the edges of the
answer.
"""

import random
from collections import Counter

import networkx as nx
import pytest

from analysis_service import network

CASES = [(seed, name) for seed in range(60) for name in network.NETWORKS]


def invent(seed):
    """People in 1 to 4 groups that never meet."""
    chance = random.Random(seed)
    actions, groups = [], []
    for group in range(1 + seed % 4):
        groups.append(["p%d-%d" % (group, number)
                       for number in range(chance.randint(2, 12))])
    for count in range(chance.randint(5, 90)):
        group = chance.randrange(len(groups))
        action = {"id": "a%d" % count,
                  "date": "2026-03-%02dT10:00:00.000Z" % (1 + count // 4),
                  "actor": {"kind": "person",
                            "id": chance.choice(groups[group])}}
        kind = chance.random()
        if kind < 0.5:
            action.update(verb="commented", object={
                "kind": "discussion", "id": "d%d" % group},
                mentions=chance.sample(groups[group], chance.randint(0, 2)))
            before = [each["id"] for each in actions
                      if each["object"]["id"] == "d%d" % group]
            if before and chance.random() < 0.5:
                action["replyTo"] = chance.choice(before)
        else:
            action.update(verb="edited", object={
                "kind": "activity",
                "id": "i%d-%d" % (group, chance.randrange(5))})
        actions.append(action)
    return {"format": "openmeta-actions", "formatVersion": "0.1",
            "actions": actions}


def separate(answer, name):
    """
    One network, made only from the edges of the answer: as it is, and without
    direction. They are the same for changes.
    """
    pairs = [(edge["source"], edge["target"]) for edge in answer["edges"]
             if edge["network"] == name]
    both = nx.Graph(pairs)
    return (nx.DiGraph(pairs) if name == "discussions" else both), both


def column(answer, name, measure):
    period, = answer["measures"][name]["periods"]
    return {person: values[measure]
            for person, values in period["people"].items()
            if values["degree"] > 0}


@pytest.mark.parametrize("seed, name", CASES)
def test_measures(ask, similar, seed, name):
    data = invent(seed)
    answer = ask(data)
    ids = [edge["id"] for edge in answer["edges"]]
    assert len(ids) == len(set(ids))
    graph, both = separate(answer, name)
    found, = answer["measures"][name]["periods"]
    assert found["parts"] == nx.number_connected_components(both)
    # With a direction, it is in-degree plus out-degree
    assert column(answer, name, "degree") == {
        person: len(set(both[person])) if name == "changes" else
        len(set(graph.pred[person])) + len(set(graph.succ[person]))
        for person in graph}
    if name == "discussions":
        assert column(answer, name, "in_degree") == dict(graph.in_degree())
        assert column(answer, name, "out_degree") == dict(graph.out_degree())
    if not both:
        return

    assert column(answer, name, "betweenness") == pytest.approx(
        nx.betweenness_centrality(graph))
    # The distances one by one, not closeness_centrality again
    expected = {}
    for person in both:
        distances = [
            nx.shortest_path_length(graph, other, person) for other in both
            if other != person and nx.has_path(graph, other, person)]
        reached = len(distances)
        expected[person] = (reached / sum(distances) * reached
                            / (len(both) - 1) if distances else 0)
    assert column(answer, name, "closeness") == pytest.approx(expected)
    # PageRank: its definition, step by step
    assert column(answer, name, "pagerank") == pytest.approx(
        pagerank(graph.to_directed()), abs=1e-9)

    # What an eigenvector is: the neighbours give the same values, multiplied
    values = column(answer, name, "eigenvector")
    around = {person: sum(values[each] for each in both[person])
              for person in both}
    largest = sum(around[person] * values[person] for person in both)
    assert sum(each ** 2 for each in values.values()) == pytest.approx(1)
    assert around == pytest.approx(
        {person: largest * values[person] for person in both},
        abs=1e-4 * len(both))

    person = sorted(both)[0]
    assert similar(data, name, person) == pytest.approx({
        other: value for _, other, value in nx.jaccard_coefficient(
            both, [(person, other) for other in both if other != person])})


def pagerank(graph):
    values = {name: 1 / len(graph) for name in graph}
    for _ in range(300):
        lost = sum(values[name] for name in graph
                   if not graph.out_degree(name))
        values = {name: 0.15 / len(graph) + 0.85 * (
            lost / len(graph) + sum(values[each] / graph.out_degree(each)
                                    for each in graph.predecessors(name)))
            for name in graph}
    return values


@pytest.mark.parametrize("seed, name", CASES)
def test_with_scipy(ask, seed, name):
    """Only where scipy is: requirements-compare.txt, never in the image."""
    pytest.importorskip("scipy")
    answer = ask(invent(seed))
    graph, both = separate(answer, name)
    if not both:
        return
    assert column(answer, name, "pagerank") == pytest.approx(
        nx.pagerank(graph, tol=1e-12, max_iter=1000), abs=1e-9)
    parts = sorted((max(nx.adjacency_spectrum(both.subgraph(part)).real), part)
                   for part in nx.connected_components(both))
    if len(parts) > 1 and parts[-2][0] > parts[-1][0] * 0.95:
        # Two parts almost as strong: the values depend on where it stops
        return
    strongest = both.subgraph(parts[-1][1])
    if len(strongest) == 2:
        expected = dict.fromkeys(strongest, 0.5 ** 0.5)
    else:
        expected = nx.eigenvector_centrality_numpy(strongest)
    assert column(answer, name, "eigenvector") == pytest.approx(
        {**dict.fromkeys(both, 0), **expected}, abs=1e-3)


@pytest.mark.parametrize("seed, name", CASES)
def test_communities(ask, seed, name):
    data = invent(seed)
    answer = ask(data)
    assert ask(data) == answer
    found = column(answer, name, "community")
    if not found:
        return
    sizes = Counter(found.values())
    assert sorted(sizes) == list(range(1, len(sizes) + 1))
    assert [sizes[number] for number in sorted(sizes)] == sorted(
        sizes.values(), reverse=True)

    # As good as those of networkx, with the number of edges as the weight
    weighted = nx.Graph()
    for edge in answer["edges"]:
        if edge["network"] == name:
            pair = edge["source"], edge["target"]
            before = weighted.get_edge_data(*pair, {"weight": 0})["weight"]
            weighted.add_edge(*pair, weight=before + 1)
    groups = [{person for person in found if found[person] == number}
              for number in sizes]
    other = nx.community.louvain_communities(weighted, seed=1)
    assert nx.community.modularity(weighted, groups) >= (
        nx.community.modularity(weighted, other) - 0.05)


def test_resolution_of_gephi(ask):
    """Higher gives larger communities, the opposite of igraph."""
    numbers = [len(set(column(ask(invent(8), resolution=resolution),
                              "discussions", "community").values()))
               for resolution in (0.2, 1, 10)]
    assert numbers[0] > numbers[1] >= numbers[2] == 1


def test_weights_only_for_communities(ask):
    """Many edges between two people change only the communities."""
    data = invent(8)
    again = [{**action, "id": action["id"] + "-again"}
             for action in data["actions"] if action["verb"] == "commented"]
    more = {**data, "actions": data["actions"] + again}
    one, other = ask(data), ask(more)
    assert len(other["edges"]) > len(one["edges"])
    for measure in set(network.MEASURES) - {"community"}:
        assert column(one, "discussions", measure) == pytest.approx(
            column(other, "discussions", measure))
