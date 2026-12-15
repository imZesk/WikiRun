"""Themed daily challenges: the static theme catalog (same ids in every service) and its candidate categories.

`general` uses the whole candidate pool. Every other theme draws BOTH the start and the target from the candidates
whose Wikidata category belongs to the theme (see app/importer/candidate_importer.py for the categories).
"""

from __future__ import annotations

from dataclasses import dataclass

default_theme = "general"


@dataclass(frozen=True, slots=True)
class theme_def:
    theme: str
    label: str
    description: str
    categories: frozenset[str]  # empty = the whole pool


themes: tuple[theme_def, ...] = (
    theme_def("general", "General", "Anything goes: the classic daily race", frozenset()),
    theme_def(
        "video_games",
        "Video games",
        "Consoles, studios, characters and the games themselves",
        frozenset({"video_game", "video_game_console", "video_game_company", "video_game_character", "video_game_series"}),
    ),
    theme_def(
        "pop_culture",
        "Pop culture",
        "Films, TV, music and the people behind them",
        frozenset({"film", "tv_series", "musical_group", "musician", "actor", "film_director", "anime_manga", "superhero"}),
    ),
    theme_def(
        "science_nature",
        "Science & nature",
        "Animals, plants, physics, space and inventions",
        frozenset(
            {"animal_taxon", "plant", "scientific_concept", "scientist", "chemical_element", "astronomical_object",
             "disease", "invention"}
        ),
    ),
    theme_def(
        "history_geography",
        "History & geography",
        "Countries, cities, empires and the people who shaped them",
        frozenset({"country", "city", "landmark", "historical_state", "war", "historical_figure", "philosopher", "natural_feature"}),
    ),
)

theme_ids: tuple[str, ...] = tuple(item.theme for item in themes)
theme_by_id: dict[str, theme_def] = {item.theme: item for item in themes}


def is_theme(value: str | None) -> bool:
    return value in theme_by_id


def theme_of_category(category: str) -> list[str]:
    """Non-general themes a candidate category belongs to."""
    return [item.theme for item in themes if category in item.categories]


def in_theme(theme: str, category: str) -> bool:
    definition = theme_by_id[theme]
    return not definition.categories or category in definition.categories
