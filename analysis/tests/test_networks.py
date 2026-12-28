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

BOTH = ["discussions", "changes"]
CASES = [(seed, networks) for seed in range(40)
         for networks in (BOTH, ["discussions"], ["changes"])]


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


def separate(answer):
    """The network of an answer, directed and not, made only from its edges."""
    directed, both = nx.DiGraph(), nx.Graph()
    for edge in answer["edges"]:
        pair = edge["source"], edge["target"]
        directed.add_edge(*pair)
        both.add_edge(*pair)
        if not edge["directed"]:
            directed.add_edge(*pair[::-1])
    return directed, both


def column(answer, measure, period=0):
    return {name: values[measure] for name, values in
            answer["periods"][period]["people"].items()
            if values["degree"] > 0}


@pytest.mark.parametrize("seed, networks", CASES)
def test_measures(ask, similar, seed, networks):
    data = invent(seed)
    answer = ask(data, networks=networks)
    directed, both = separate(answer)
    found = answer["periods"][0]
    assert found["parts"] == nx.number_connected_components(both)
    assert column(answer, "degree") == dict(both.degree())
    if not both:
        return

    assert column(answer, "betweenness") == pytest.approx(
        nx.betweenness_centrality(directed))
    # The distances one by one, not closeness_centrality again
    others = len(both) - 1
    expected = {}
    for name in both:
        distances = [length for source in both if source != name
                     for length in [nx.shortest_path_length(
                         directed, source, name)
                         if nx.has_path(directed, source, name) else None]
                     if length]
        expected[name] = (len(distances) / sum(distances) * len(distances)
                          / others if distances else 0)
    assert column(answer, "closeness") == pytest.approx(expected)
    # PageRank: its definition, step by step
    assert column(answer, "pagerank") == pytest.approx(
        pagerank(directed), abs=1e-9)

    # What an eigenvector is: the neighbours give the same values, multiplied
    values = column(answer, "eigenvector")
    around = {name: sum(values[each] for each in both[name]) for name in both}
    largest = sum(around[name] * values[name] for name in both)
    assert sum(each ** 2 for each in values.values()) == pytest.approx(1)
    assert around == pytest.approx(
        {name: largest * values[name] for name in both},
        abs=1e-4 * len(both))

    person = sorted(both)[0]
    assert similar(data, person, networks=networks) == pytest.approx({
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


@pytest.mark.parametrize("seed, networks", CASES)
def test_with_scipy(ask, seed, networks):
    """Only where scipy is: requirements-compare.txt, never in the image."""
    pytest.importorskip("scipy")
    answer = ask(invent(seed), networks=networks)
    directed, both = separate(answer)
    if not both:
        return
    assert column(answer, "pagerank") == pytest.approx(
        nx.pagerank(directed, tol=1e-12, max_iter=1000), abs=1e-9)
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
    assert column(answer, "eigenvector") == pytest.approx(
        {**dict.fromkeys(both, 0), **expected}, abs=1e-3)


@pytest.mark.parametrize("seed", range(40))
def test_communities(ask, seed):
    data = invent(seed)
    answer = ask(data)
    assert ask(data) == answer
    found = column(answer, "community")
    if not found:
        return
    sizes = Counter(found.values())
    assert sorted(sizes) == list(range(1, len(sizes) + 1))
    assert [sizes[number] for number in sorted(sizes)] == sorted(
        sizes.values(), reverse=True)

    # As good as those of networkx, with one for each edge as the weight
    weighted = nx.Graph()
    for edge in answer["edges"]:
        pair = edge["source"], edge["target"]
        before = weighted.get_edge_data(*pair, {"weight": 0})["weight"]
        weighted.add_edge(*pair, weight=before + 1)
    groups = [{name for name in found if found[name] == number}
              for number in sizes]
    other = nx.community.louvain_communities(weighted, seed=1)
    assert nx.community.modularity(weighted, groups) >= (
        nx.community.modularity(weighted, other) - 0.05)


def test_resolution_of_gephi(ask):
    """Higher gives larger communities, the opposite of igraph."""
    numbers = [len(set(column(ask(invent(8), resolution=resolution),
                              "community").values()))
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
    for measure in network.MEASURES:
        assert column(one, measure) == pytest.approx(column(other, measure))
