import pytest

from app.challenge.path_search import bidirectional_search
from app.wiki.wikipedia_client import budget_exhausted_error


class fake_graph:
    def __init__(self, edges, aliases=None, budget=None):
        self.edges = edges
        self.aliases = aliases or {}
        self.calls = []
        self.budget = budget

    def _spend(self):
        if self.budget is not None:
            if self.budget <= 0:
                raise budget_exhausted_error("out of requests")
            self.budget -= 1

    def forward(self, title):
        self._spend()
        self.calls.append(("forward", title))
        return list(self.edges.get(title, []))

    def backward(self, title):
        self._spend()
        self.calls.append(("backward", title))
        canonical_aliases = [alias for alias, target in self.aliases.items() if target == title]
        names = {title, *canonical_aliases}
        linkers = sorted(source for source, targets in self.edges.items() if names & set(targets))
        return linkers, canonical_aliases


edges = {
    "A": ["B", "C", "Hub"],
    "B": ["D"],
    "C": ["D", "E"],
    "Hub": ["E", "F"],
    "D": ["T"],
    "E": ["G"],
    "F": ["T"],
    "G": [],
}


def test_finds_shortest_path_and_prefers_short_titles():
    paths = bidirectional_search(fake_graph(edges), "A", "T", max_hops=4)
    assert paths
    assert all(len(path) == 4 for path in paths)  # A -> x -> y -> T, 3 hops
    assert {tuple(path) for path in paths} <= {("A", "B", "D", "T"), ("A", "C", "D", "T"), ("A", "Hub", "F", "T")}
    assert paths[0][0] == "A" and paths[0][-1] == "T"


def test_direct_link_is_one_hop():
    graph = fake_graph({"A": ["T", "B"], "B": ["T"]})
    assert bidirectional_search(graph, "A", "T", max_hops=4)[0] == ["A", "T"]


def test_respects_max_hops():
    chain = {"A": ["B"], "B": ["C"], "C": ["D"], "D": ["T"]}
    assert bidirectional_search(fake_graph(chain), "A", "T", max_hops=3) == []
    assert bidirectional_search(fake_graph(chain), "A", "T", max_hops=4) == [["A", "B", "C", "D", "T"]]


def test_unreachable_returns_empty():
    assert bidirectional_search(fake_graph({"A": ["B"], "X": ["T"]}), "A", "T", max_hops=4) == []


def test_links_through_redirects_collapse_to_the_canonical_title():
    graph = fake_graph({"A": ["UK"], "UK": []}, aliases={"UK": "United Kingdom"})
    assert bidirectional_search(graph, "A", "United Kingdom", max_hops=3) == [["A", "United Kingdom"]]
    graph = fake_graph({"A": ["B"], "B": ["UK"]}, aliases={"UK": "United Kingdom"})
    assert bidirectional_search(graph, "A", "United Kingdom", max_hops=3) == [["A", "B", "United Kingdom"]]


def test_expands_smaller_frontier_first():
    graph = fake_graph(edges)
    bidirectional_search(graph, "A", "T", max_hops=4)
    assert graph.calls[0] == ("forward", "A")
    assert graph.calls[1] == ("backward", "T")


def test_budget_exhaustion_propagates():
    with pytest.raises(budget_exhausted_error):
        bidirectional_search(fake_graph(edges, budget=1), "A", "T", max_hops=4)


def test_same_start_and_target():
    assert bidirectional_search(fake_graph({}), "A", "A", max_hops=2) == [["A"]]


def test_deterministic():
    first = bidirectional_search(fake_graph(edges), "A", "T", max_hops=4)
    second = bidirectional_search(fake_graph(edges), "A", "T", max_hops=4)
    assert first == second
