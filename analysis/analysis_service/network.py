"""
The network of the people of a project, and its measures.

The edges come from platform_analysis, and the measures from networkx and
igraph. This file only chooses, joins and names them.
"""

import datetime
import functools
import json
import math
import random
import re
from importlib import metadata

import igraph
import networkx as nx
from platform_analysis import actions

from . import reading

VERSION = "1"
# The DOI of platform_analysis, for all its versions
CITE = "10.5281/zenodo.598290"
SEED = 1

# The networks, and if they have a direction. They are never measured together
NETWORKS = {"discussions": True, "changes": False}
# The links of the library: their network, and their name in the answer
INTERACTIONS = {
    "replied to": ("discussions", "replied to"),
    "mentioned": ("discussions", "mentioned"),
    actions.CHANGED: ("changes", "changed"),
    "deleted with it": ("changes", "deleted with it")}
# The start of the id of an edge
PREFIXES = {"discussions": "answered", "changes": "changes"}

# The measures, in the order of the answer. People without edges have 0 in the
# degrees and null in the others
MEASURES = ["degree", "in_degree", "out_degree", "betweenness", "pagerank",
            "closeness", "eigenvector", "community"]
DEGREES = MEASURES[:3]
# Only where there is a direction
WITH_DIRECTION = ["in_degree", "out_degree"]
NOT_ACTIONS = ("actions should be the list of actions of a project, in the "
               "format %s, version %s." % (
                   actions.FORMAT, " or ".join(actions.VERSIONS)))
WRONG_ACTION = ("Action number %d cannot be read: something in it is missing "
                "or wrong, or its id is not the only one.")
DAY = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


class Refused(Exception):
    """
    A request that cannot be answered: the status and the reason. The reason
    never repeats a text of the request: it could be an id or a code.
    """

    def __init__(self, status, reason):
        super().__init__(reason)
        self.status = status
        self.reason = reason


# The request

def read_request(body, allowed):
    """The request as a dict, with only the keys allowed."""
    try:
        request = json.loads(body)
    except (ValueError, RecursionError):
        raise Refused(400, "The request is not JSON.") from None
    if not isinstance(request, dict):
        raise Refused(422, "The request should be a JSON object.")
    for key in request:
        if key not in allowed:
            raise Refused(422, "The request has an unknown key. The keys are: "
                          "%s." % ", ".join(allowed))
    return request


def read_networks(request):
    networks = request.get("networks", list(NETWORKS))
    if (not isinstance(networks, list) or not networks or
            any(each not in list(NETWORKS) for each in networks)):
        raise Refused(422, "networks should be a list with discussions, "
                      "changes, or both.")
    return networks


def read_network(request):
    network = request.get("network")
    if network not in list(NETWORKS):
        raise Refused(422, "network should be discussions or changes.")
    return network


def read_measures(request):
    measures = request.get("measures", MEASURES)
    if (not isinstance(measures, list) or not measures or
            any(each not in MEASURES for each in measures)):
        raise Refused(422, "measures should be a list with one or more of: "
                      "%s." % ", ".join(MEASURES))
    return [each for each in MEASURES if each in measures]


def read_resolution(request):
    value = request.get("resolution", 1.0)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise Refused(422, "resolution should be a number above 0.")
    try:
        value = float(value)
        if value > 0 and math.isfinite(value) and math.isfinite(1 / value):
            return value
    except OverflowError:
        pass
    raise Refused(422, "resolution should be a number above 0.")


def read_period(value, name):
    """
    The days of a period, as in the request, and its first and last moment.
    Without a day, the period has no start or no end.
    """
    if not isinstance(value, dict) or set(value) - {"from", "to"}:
        raise Refused(422, "%s should have only from and to." % name)
    days = value.get("from"), value.get("to")
    for day in days:
        if day is not None and not (
                isinstance(day, str) and DAY.fullmatch(day)):
            raise Refused(422, "%s: write the days as 2026-03-31." % name)
    try:
        # Both days count, in UTC: this is the rule of the library
        return days, actions.period(*days)
    except ValueError:
        raise Refused(422, "%s: a day does not exist, or from is after to."
                      % name) from None


def read_periods(request, most):
    periods = request.get("periods")
    if periods is None:
        periods = [{}]
    if not isinstance(periods, list) or not periods:
        raise Refused(422, "periods should be a list of periods, or not be "
                      "there.")
    if len(periods) > most:
        raise Refused(422, "Too many periods: %d. The limit is %d." % (
            len(periods), most))
    return [read_period(each, "Period %d" % number)
            for number, each in enumerate(periods, start=1)]


def read_actions(request):
    """The actions, checked, with their dates in UTC."""
    data = request.get("actions")
    if not isinstance(data, dict):
        raise Refused(422, NOT_ACTIONS)
    try:
        # The usernames of a full list are not needed
        data = reading.load({key: value for key, value in data.items()
                             if key != "people"})
    except reading.WrongActions as error:
        raise Refused(422, NOT_ACTIONS if error.number is None
                      else WRONG_ACTION % error.number) from None

    # What the library does not check, and would stop it later
    for number, action in enumerate(data["actions"], start=1):
        texts = [action.get("replyTo"), action.get("causedBy"),
                 *action["mentions"]]
        if any(not isinstance(text, (str, type(None))) for text in texts):
            raise Refused(422, WRONG_ACTION % number)
        try:
            action["date"] = action["date"].astimezone(datetime.timezone.utc)
        except OverflowError:
            raise Refused(422, WRONG_ACTION % number) from None
    return data


# People and edges

def list_people(data):
    """Everybody in the actions: who acts, is mentioned, invited, removed."""
    people = set()
    for action in data["actions"]:
        for thing in (action["actor"], action["object"]):
            if thing["kind"] == "person":
                people.add(thing["id"])
        people.update(action["mentions"])
    # Someone the platform does not know
    people.discard(None)
    return sorted(people)


def person(node):
    """The id of a person, from the name of a node of the library."""
    return node.split(":", 1)[1]


def list_edges(data, networks):
    """
    The edges of the chosen networks, on the whole history, without those to
    oneself. Each one has its moment, for the periods.
    """
    graph = actions.people_network(data, network="answered")
    edges = []
    # The key says the order in which the library made them
    for source, target, _, link in sorted(
            graph.edges(keys=True, data=True), key=lambda edge: edge[2]):
        network, interaction = INTERACTIONS[link["type"]]
        if source == target or network not in networks:
            continue
        edges.append((link["start"], {
            "id": "%s/%s/%s" % (PREFIXES[network], link["node"], target),
            "source": person(source), "target": person(target),
            "directed": NETWORKS[network],
            "network": network, "interaction": interaction,
            "date": write_date(link["start"])}))
    return edges


def write_date(moment):
    """A moment as 2026-03-04T16:20:00Z, with milliseconds only if any."""
    precision = "milliseconds" if moment.microsecond else "seconds"
    return moment.isoformat(timespec=precision).replace("+00:00", "Z")


def cut(edges, network, moments):
    """The edges of one network, in a period."""
    first, last = moments
    return [edge for moment, edge in edges
            if edge["network"] == network and first <= moment <= last]


# The measures

def measures_of(network, chosen):
    """The chosen measures that a network can have."""
    return [each for each in chosen
            if NETWORKS[network] or each not in WITH_DIRECTION]


def without_edges(measures):
    """The values of the people without edges."""
    return {each: 0 if each in DEGREES else None for each in measures}


class Period:
    """
    One network in one period, with the people who have edges. For the measures
    each pair of people counts once, also with many edges.
    """

    def __init__(self, edges, network):
        self.directed = NETWORKS[network]
        self.people = sorted({edge[end] for edge in edges
                              for end in ("source", "target")})
        self.numbers = {name: number
                        for number, name in enumerate(self.people)}
        arcs, self.weights = set(), {}
        for edge in edges:
            pair = self.numbers[edge["source"]], self.numbers[edge["target"]]
            arcs.add(pair)
            pair = min(pair), max(pair)
            self.weights[pair] = self.weights.get(pair, 0) + 1
        # Without direction, and with it
        self.pairs = sorted(self.weights)
        self.arcs = sorted(arcs) if self.directed else self.pairs

    def in_igraph(self, directed):
        return igraph.Graph(
            n=len(self.people), edges=self.arcs if directed else self.pairs,
            directed=directed)

    @functools.cached_property
    def graph(self):
        """In networkx, as the network is: directed or not."""
        return self.in_networkx(self.directed)

    @functools.cached_property
    def both(self):
        """In networkx, without direction."""
        return self.in_networkx(False)

    def in_networkx(self, directed):
        graph = nx.DiGraph() if directed else nx.Graph()
        graph.add_nodes_from(range(len(self.people)))
        graph.add_edges_from(self.arcs if directed else self.pairs)
        return graph

    def in_order(self, values):
        """The values of networkx, as a list."""
        return [values[number] for number in range(len(self.people))]

    def degree(self):
        """
        With a direction, in-degree plus out-degree. Without, the number of
        different people.
        """
        return self.in_order(self.graph.degree())

    def in_degree(self):
        return self.in_order(self.graph.in_degree())

    def out_degree(self):
        return self.in_order(self.graph.out_degree())

    def betweenness(self):
        values = self.in_igraph(self.directed).betweenness(
            directed=self.directed)
        # From 0 to 1: divided by the number of pairs of other people
        number = len(self.people)
        pairs = (number - 1) * (number - 2) / (1 if self.directed else 2)
        return [value / pairs if pairs else 0 for value in values]

    def pagerank(self):
        return self.in_igraph(self.directed).pagerank(directed=self.directed)

    def closeness(self):
        return self.in_order(nx.closeness_centrality(self.graph))

    def eigenvector(self):
        return self.in_order(
            nx.eigenvector_centrality(self.both, max_iter=10000))

    def community(self, resolution):
        """The community of each person. 1 is the largest."""
        # igraph takes its random numbers from here
        random.seed(SEED)
        found = self.in_igraph(False).community_multilevel(
            weights=[self.weights[pair] for pair in self.pairs],
            # As in Gephi: a higher number gives larger communities
            resolution=1 / resolution)
        # Of two with the same size, the one with the first id
        groups = sorted(found, key=lambda group: (-len(group), min(group)))
        numbers = {member: number
                   for number, group in enumerate(groups, start=1)
                   for member in group}
        return self.in_order(numbers)

    def parts(self):
        """The number of separate parts."""
        return nx.number_connected_components(self.both)

    def values(self, measures, resolution):
        """The chosen measures of each person. Only these are calculated."""
        columns = [
            self.community(resolution) if measure == "community"
            else getattr(self, measure)() for measure in measures]
        return {name: {measure: column[number]
                       for measure, column in zip(measures, columns)}
                for name, number in self.numbers.items()}

    def similar(self, name):
        """How similar the others are to a person (Jaccard)."""
        if name not in self.numbers:
            return {}
        others = [other for other in self.people if other != name]
        values = self.in_igraph(False).similarity_jaccard(
            pairs=[(self.numbers[name], self.numbers[other])
                   for other in others], loops=False)
        return dict(zip(others, values))


# The answers

def made_with():
    return {"platform_analysis": metadata.version("platform_analysis"),
            "igraph": igraph.__version__, "networkx": nx.__version__}


def measure(people, edges, network, periods, measures, resolution):
    """The chosen measures of one network, in all the periods."""
    measures = measures_of(network, measures)
    nothing, answers = without_edges(measures), []
    for (first, last), moments in periods:
        period = Period(cut(edges, network, moments), network)
        found = period.values(measures, resolution) if period.people else {}
        answers.append({
            "from": first, "to": last,
            "parts": period.parts() if period.people else 0,
            "people": {name: found.get(name, nothing) for name in people}})
    return {"periods": answers, "highest": {
        name: max((values[name] for period in answers
                   for values in period["people"].values()
                   if values[name] is not None), default=nothing[name])
        for name in measures if name != "community"}}


def answer_network(body, most_periods):
    """POST /v1/network"""
    request = read_request(
        body, ["actions", "networks", "measures", "resolution", "periods",
               "edges"])
    networks = read_networks(request)
    measures = read_measures(request)
    resolution = read_resolution(request)
    periods = read_periods(request, most_periods)
    with_edges = request.get("edges", True)
    if not isinstance(with_edges, bool):
        raise Refused(422, "edges should be true or false.")
    data = read_actions(request)

    people, edges = list_people(data), list_edges(data, networks)
    answer = {"version": VERSION, "nodes": [{"id": name} for name in people]}
    if with_edges:
        answer["edges"] = [edge for _, edge in edges]
    answer["measures"] = {
        network: measure(
            people, edges, network, periods, measures, resolution)
        for network in networks}
    answer["made_with"] = made_with()
    answer["cite"] = CITE
    return answer


def answer_similar(body, most_periods):
    """POST /v1/similar"""
    request = read_request(body, ["actions", "network", "period", "person"])
    network = read_network(request)
    period = request.get("period")
    days, moments = read_period({} if period is None else period,
                                "The period")
    name = request.get("person")
    if not isinstance(name, str):
        raise Refused(422, "person should be the id or the code of a person.")
    data = read_actions(request)
    if name not in list_people(data):
        raise Refused(422, "This person is not in the actions.")
    return {
        "version": VERSION, "network": network, "person": name,
        "from": days[0], "to": days[1],
        "people": Period(cut(list_edges(data, [network]), network, moments),
                         network).similar(name),
        "made_with": made_with(), "cite": CITE}
