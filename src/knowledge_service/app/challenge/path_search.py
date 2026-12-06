"""Bounded bidirectional BFS over the Wikipedia link graph.

Forward edges come from prop=links (what an article links to), backward edges from list=backlinks (what links to an
article, including links made through one of its redirects). The search always expands the smaller frontier, stops
at the first meeting point(s) and returns a few candidate paths, best-ranked first. It is bounded by max_hops and by
whatever request/time budget the link_graph enforces (it raises budget_exhausted_error).
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Protocol


class link_graph(Protocol):
    def forward(self, title: str) -> list[str]: ...

    def backward(self, title: str) -> tuple[list[str], list[str]]:
        """(titles linking to title, redirect titles of title)"""
        ...


def default_rank(title: str) -> tuple[int, str]:
    """Short titles first: broad topics ('Japan', 'Physics') make natural, findable stepping stones."""
    return (len(title), title)


def _build_path(
    meet: str, parents_f: dict[str, str | None], parents_b: dict[str, str | None], alias_of: dict[str, str]
) -> list[str]:
    forward: list[str] = []
    node: str | None = meet
    while node is not None:
        forward.append(node)
        node = parents_f.get(node)
    forward.reverse()
    backward: list[str] = []
    node = parents_b.get(meet)
    while node is not None:
        backward.append(node)
        node = parents_b.get(node)
    raw = forward + backward
    path: list[str] = []
    for title in raw:
        title = alias_of.get(title, title)
        if not path or path[-1] != title:
            path.append(title)
    return path


def bidirectional_search(
    graph: link_graph,
    start: str,
    target: str,
    max_hops: int,
    max_paths: int = 3,
    rank: Callable[[str], tuple] = default_rank,
    max_expansions_per_level: int = 30,
) -> list[list[str]]:
    """Return up to max_paths paths [start, ..., target] of the shortest length found (empty if none)."""
    if start == target:
        return [[start]]
    parents_f: dict[str, str | None] = {start: None}
    parents_b: dict[str, str | None] = {target: None}
    alias_of: dict[str, str] = {}
    frontier_f = [start]
    frontier_b = [target]
    depth_f = depth_b = 0

    def finish(meets: list[str]) -> list[list[str]]:
        paths: list[list[str]] = []
        for meet in sorted(dict.fromkeys(meets), key=lambda title: rank(alias_of.get(title, title))):
            path = _build_path(meet, parents_f, parents_b, alias_of)
            if path not in paths:
                paths.append(path)
        shortest = min(len(path) for path in paths)
        return [path for path in paths if len(path) == shortest][:max_paths]

    while frontier_f and frontier_b and depth_f + depth_b < max_hops:
        expand_forward = len(frontier_f) < len(frontier_b) or (len(frontier_f) == len(frontier_b) and depth_f <= depth_b)
        if expand_forward:
            next_frontier: list[str] = []
            meets: list[str] = []
            for node in frontier_f[:max_expansions_per_level]:
                for neighbour in graph.forward(node):
                    if neighbour not in parents_f:
                        parents_f[neighbour] = node
                        next_frontier.append(neighbour)
                    if neighbour in parents_b and parents_f.get(neighbour) == node:
                        meets.append(neighbour)
                if meets:
                    return finish(meets)
            frontier_f = sorted(next_frontier, key=rank)
            depth_f += 1
        else:
            next_frontier = []
            meets = []
            for node in frontier_b[:max_expansions_per_level]:
                linkers, aliases = graph.backward(node)
                for alias in aliases:
                    if alias not in parents_b:
                        parents_b[alias] = parents_b[node]
                        alias_of[alias] = node
                        if alias in parents_f:
                            meets.append(alias)
                for linker in linkers:
                    if linker not in parents_b:
                        parents_b[linker] = node
                        next_frontier.append(linker)
                    if linker in parents_f and parents_b.get(linker) == node:
                        meets.append(linker)
                if meets:
                    return finish(meets)
            frontier_b = sorted(next_frontier, key=rank)
            depth_b += 1
    return []
