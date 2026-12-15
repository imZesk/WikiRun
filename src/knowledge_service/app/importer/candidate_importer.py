"""Builds the candidate pool of well-known topics from the Wikidata SPARQL endpoint (the Web of Data source).

Each category is a small SPARQL pattern; every query keeps only items with an English Wikipedia article and at least
`min_sitelinks` sitelinks, ranked by sitelinks. A category whose query fails or times out is skipped (logged), the
pool is deduplicated by qid and by enwiki title, and labels/descriptions are fetched in batches.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from app.importer.sparql_client import sparql_client, sparql_error
from app.wiki.titles import is_article_title, normalise_title

logger = logging.getLogger("knowledge_service.candidate_importer")

entity_prefix = "http://www.wikidata.org/entity/"
qid_pattern = re.compile(r"^Q\d+$")
values_batch_size = 150


@dataclass(frozen=True, slots=True)
class category_query:
    category: str
    pattern: str  # SPARQL triple patterns binding ?item and ?links
    limit: int
    min_sitelinks: int = 50
    # curated lists keep their own sitelink threshold (CANDIDATE_MIN_SITELINKS only raises class queries)
    curated: bool = False

    def threshold(self, global_min_sitelinks: int) -> int:
        return self.min_sitelinks if self.curated else max(self.min_sitelinks, global_min_sitelinks)


def curated(category: str, titles: list[str], limit: int | None = None, min_sitelinks: int = 30) -> category_query:
    """A category given as a hand-picked list of English Wikipedia titles, still resolved through Wikidata (qid,
    sitelinks, labels): used where class/occupation queries are too noisy (e.g. "actor" also returns presidents) or
    too thin (consoles, characters, planets). Titles that do not match an enwiki article are simply not returned."""
    values = " ".join(json.dumps(title, ensure_ascii=False) + "@en" for title in titles)
    pattern = f"VALUES ?title {{ {values} }} ?item wikibase:sitelinks ?links ."
    return category_query(category, pattern, limit or len(titles), min_sitelinks, curated=True)


# Order matters: a topic is kept in the FIRST category that returns it (dedup by qid and by title).
# Themes (app/challenge/themes.py) group these categories; `general` uses all of them.
category_queries: list[category_query] = [
    # ---- history & geography
    category_query("country", "?item wdt:P31 wd:Q6256 ; wikibase:sitelinks ?links .", 70, 100),
    category_query("city", "?item wdt:P31 wd:Q1549591 ; wikibase:sitelinks ?links .", 70, 100),
    category_query("historical_state", "?item wdt:P31 wd:Q3024240 ; wikibase:sitelinks ?links .", 30, 80),
    curated("historical_state", ["Roman Empire", "Ottoman Empire", "Byzantine Empire", "Mongol Empire", "British Empire",
                                 "Holy Roman Empire", "Ancient Egypt", "Aztec Empire", "Inca Empire", "Mughal Empire",
                                 "Achaemenid Empire", "Spanish Empire"]),
    category_query("war", "?item wdt:P31 wd:Q198 ; wikibase:sitelinks ?links .", 25, 60),
    curated("war", ["World War I", "World War II", "Cold War", "American Civil War", "Napoleonic Wars", "Vietnam War",
                    "American Revolutionary War", "French Revolution", "Thirty Years' War", "Battle of Waterloo",
                    "Crusades", "Spanish Civil War", "Peloponnesian War", "Punic Wars"]),
    category_query("historical_figure", "?item wdt:P106 wd:Q116 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    curated("historical_figure", ["Napoleon", "Julius Caesar", "Augustus", "Abraham Lincoln", "George Washington",
                                  "Winston Churchill", "Mahatma Gandhi", "Nelson Mandela", "Martin Luther King Jr.",
                                  "Joan of Arc", "Christopher Columbus", "Karl Marx", "Joseph Stalin", "Vladimir Lenin",
                                  "Mao Zedong", "Charles de Gaulle", "Simón Bolívar", "Che Guevara", "Marco Polo",
                                  "Ferdinand Magellan", "Hannibal", "Attila", "Saladin", "Peter the Great",
                                  "Otto von Bismarck"]),
    category_query("philosopher", "?item wdt:P106 wd:Q4964182 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    category_query("landmark", "?item wdt:P1435 wd:Q9259 ; wikibase:sitelinks ?links .", 50, 70),
    curated("natural_feature", ["Nile", "Amazon River", "Danube", "Rhine", "Volga", "Mississippi River", "Ganges",
                                "Yangtze", "Mount Everest", "Mount Fuji", "Mont Blanc", "Mount Kilimanjaro", "Matterhorn",
                                "Sahara", "Amazon rainforest", "Grand Canyon", "Great Barrier Reef", "Dead Sea",
                                "Lake Baikal", "Victoria Falls", "Niagara Falls", "Alps", "Andes", "Himalayas",
                                "Rocky Mountains", "Mediterranean Sea", "Pacific Ocean", "Atlantic Ocean", "Caspian Sea",
                                "Gobi Desert"]),
    # ---- science & nature
    category_query("scientist", "?item wdt:P106 wd:Q169470 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    curated("scientist", ["Charles Darwin", "Marie Curie", "Louis Pasteur", "Gregor Mendel", "Carl Linnaeus",
                          "Alexander Fleming", "Dmitri Mendeleev", "Rosalind Franklin", "Ada Lovelace", "Alan Turing",
                          "Nikola Tesla", "Antoine Lavoisier", "Edwin Hubble", "Jane Goodall"]),
    category_query("animal_taxon", "?item wdt:P31 wd:Q55983715 ; wikibase:sitelinks ?links .", 40, 80),
    category_query(
        "animal_taxon",
        "?item wdt:P171/wdt:P171/wdt:P171? wd:Q7377 . ?item wdt:P31 wd:Q16521 ; wikibase:sitelinks ?links .",
        25,
        70,
    ),
    curated("plant", ["Rose", "Tulip", "Oak", "Maize", "Rice", "Wheat", "Potato", "Tomato", "Banana", "Apple", "Cactus",
                      "Bamboo", "Orchid", "Olive", "Grape", "Cannabis", "Tobacco", "Cotton", "Pine", "Maple", "Fern",
                      "Moss", "Ginkgo biloba", "Coconut", "Sugarcane", "Soybean", "Garlic", "Onion", "Sequoiadendron giganteum",
                      "Common sunflower"]),
    category_query("scientific_concept", "?item wdt:P31 wd:Q11862829 ; wikibase:sitelinks ?links .", 60, 70),
    category_query("scientific_concept", "?item wdt:P31 wd:Q17737 ; wikibase:sitelinks ?links .", 20),
    category_query("chemical_element", "?item wdt:P31 wd:Q11344 ; wikibase:sitelinks ?links .", 30, 100),
    curated("astronomical_object", ["Sun", "Moon", "Mercury (planet)", "Venus", "Earth", "Mars", "Jupiter", "Saturn",
                                    "Uranus", "Neptune", "Pluto", "Milky Way", "Andromeda Galaxy", "Halley's Comet",
                                    "Sirius", "Polaris", "Betelgeuse", "Solar System", "Asteroid belt", "Black hole"]),
    category_query("astronomical_object", "?item wdt:P31 wd:Q8928 ; wikibase:sitelinks ?links .", 15, 60),
    category_query("disease", "?item wdt:P31 wd:Q112193867 ; wikibase:sitelinks ?links .", 20, 80),
    category_query(
        "invention",
        "?item wdt:P61 ?inventor ; wikibase:sitelinks ?links . FILTER NOT EXISTS { ?item wdt:P625 ?coordinates } "
        "FILTER NOT EXISTS { ?item wdt:P397 ?parent_body } FILTER NOT EXISTS { ?item wdt:P31 wd:Q11344 }",
        50,
        70,
    ),
    # ---- video games
    category_query("video_game", "?item wdt:P31 wd:Q7889 ; wikibase:sitelinks ?links .", 50),
    curated("video_game_console", ["Nintendo Entertainment System", "Super Nintendo Entertainment System", "Nintendo 64",
                                   "GameCube", "Wii", "Wii U", "Nintendo Switch", "Game Boy", "Game Boy Advance",
                                   "Nintendo DS", "Nintendo 3DS", "PlayStation (console)", "PlayStation 2", "PlayStation 3",
                                   "PlayStation 4", "PlayStation 5", "PlayStation Portable", "PlayStation Vita",
                                   "Xbox (console)", "Xbox 360", "Xbox One", "Xbox Series X and Series S", "Sega Genesis",
                                   "Sega Saturn", "Dreamcast", "Master System", "Atari 2600", "Game Gear", "Steam Deck"],
            min_sitelinks=20),
    category_query("video_game_company", "?item wdt:P31 wd:Q210167 ; wikibase:sitelinks ?links .", 30, 40),
    curated("video_game_company", ["Nintendo", "Sony Interactive Entertainment", "Square Enix", "Bandai Namco Entertainment",
                                   "Riot Games", "Naughty Dog", "Bethesda Softworks", "Atari", "Game Freak",
                                   "CD Projekt", "FromSoftware", "Bungie"], min_sitelinks=20),
    curated("video_game_character", ["Mario", "Luigi", "Princess Peach", "Bowser (character)", "Donkey Kong (character)",
                                     "Link (The Legend of Zelda)", "Princess Zelda", "Samus Aran", "Kirby (character)",
                                     "Pikachu", "Sonic the Hedgehog (character)", "Lara Croft", "Master Chief (Halo)",
                                     "Kratos (God of War)", "Solid Snake", "Mega Man (character)", "Ryu (Street Fighter)",
                                     "Crash Bandicoot (character)", "Cloud Strife", "Yoshi", "Wario", "Fox McCloud",
                                     "Ganon", "Steve (Minecraft)", "Pac-Man (character)"], min_sitelinks=15),
    curated("video_game_series", ["Super Mario", "The Legend of Zelda", "Pokémon", "Final Fantasy", "Call of Duty",
                                  "Halo (franchise)", "Grand Theft Auto", "The Sims", "Street Fighter", "Metroid",
                                  "Sonic the Hedgehog", "Resident Evil", "Mortal Kombat", "Assassin's Creed",
                                  "Need for Speed", "Age of Empires", "Kirby (series)", "Donkey Kong", "Mega Man",
                                  "Metal Gear", "Fallout (series)", "The Elder Scrolls", "Civilization (series)", "Warcraft",
                                  "StarCraft", "Half-Life (series)", "Tomb Raider", "Final Fantasy VII", "Mario Kart",
                                  "Super Smash Bros."], min_sitelinks=20),
    # ---- pop culture
    category_query("film", "?item wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links .", 60),
    category_query("tv_series", "?item wdt:P31 wd:Q5398426 ; wikibase:sitelinks ?links .", 40, 60),
    category_query("musical_group", "?item wdt:P31 wd:Q215380 ; wikibase:sitelinks ?links .", 50),
    curated("musician", ["Michael Jackson", "Madonna", "Elvis Presley", "Lady Gaga", "Taylor Swift", "Beyoncé", "Rihanna",
                         "Shakira", "Britney Spears", "Whitney Houston", "Frank Sinatra", "Bob Dylan", "John Lennon",
                         "Paul McCartney", "David Bowie", "Freddie Mercury", "Elton John", "Prince (musician)", "Adele",
                         "Ed Sheeran", "Justin Bieber", "Eminem", "Kanye West", "Bob Marley", "Jimi Hendrix", "Kurt Cobain",
                         "Mariah Carey", "Celine Dion", "Billie Eilish", "Bruno Mars", "Ariana Grande", "Katy Perry",
                         "Drake (musician)", "Dolly Parton", "Stevie Wonder", "Aretha Franklin", "Tina Turner", "Cher",
                         "Louis Armstrong", "Johnny Cash"]),
    curated("actor", ["Marilyn Monroe", "Charlie Chaplin", "Audrey Hepburn", "Leonardo DiCaprio", "Tom Hanks", "Meryl Streep",
                      "Brad Pitt", "Angelina Jolie", "Johnny Depp", "Tom Cruise", "Robert De Niro", "Al Pacino",
                      "Marlon Brando", "Morgan Freeman", "Denzel Washington", "Scarlett Johansson", "Jennifer Lawrence",
                      "Will Smith", "Arnold Schwarzenegger", "Keanu Reeves", "Bruce Lee", "Jackie Chan", "Robin Williams",
                      "Harrison Ford", "Natalie Portman", "Nicole Kidman", "Julia Roberts", "Clint Eastwood",
                      "Humphrey Bogart", "James Dean", "Grace Kelly", "Elizabeth Taylor", "Sean Connery",
                      "Daniel Radcliffe", "Emma Watson", "Robert Downey Jr.", "Dwayne Johnson", "Sylvester Stallone",
                      "Jim Carrey", "Heath Ledger"]),
    curated("film_director", ["Steven Spielberg", "Alfred Hitchcock", "Stanley Kubrick", "Martin Scorsese",
                              "Quentin Tarantino", "Christopher Nolan", "Francis Ford Coppola", "George Lucas",
                              "James Cameron", "Akira Kurosawa", "Ingmar Bergman", "Federico Fellini", "Hayao Miyazaki",
                              "Tim Burton", "Ridley Scott", "Peter Jackson", "Pedro Almodóvar", "Woody Allen", "Orson Welles",
                              "Sergio Leone", "David Lynch", "Wes Anderson", "Guillermo del Toro", "Walt Disney"]),
    category_query("anime_manga", "?item wdt:P31 wd:Q21198342 ; wikibase:sitelinks ?links .", 25, 40),
    curated("anime_manga", ["Dragon Ball", "Dragon Ball Z", "Neon Genesis Evangelion", "Cowboy Bebop", "Spirited Away",
                            "My Neighbor Totoro", "Princess Mononoke", "Akira (1988 film)", "Astro Boy", "Bleach (manga)",
                            "Pokémon (TV series)", "Studio Ghibli", "Your Name"]),
    curated("superhero", ["Spider-Man", "Batman", "Superman", "Wonder Woman", "Iron Man", "Captain America", "Hulk",
                          "Thor (Marvel Comics)", "Wolverine (character)", "Black Panther (character)", "Deadpool",
                          "Aquaman", "Flash (DC Comics character)", "Green Lantern", "Doctor Strange", "Joker (character)",
                          "Catwoman", "Harley Quinn", "Thanos", "Avengers (comics)", "Justice League", "X-Men",
                          "Captain Marvel (DC Comics)", "Black Widow (Natasha Romanova)"]),
    # ---- other well-known topics (general theme only)
    category_query("painter", "?item wdt:P106 wd:Q1028181 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    category_query("composer", "?item wdt:P106 wd:Q36834 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    category_query("novel", "?item wdt:P31 wd:Q7725634 ; wdt:P7937 wd:Q8261 ; wikibase:sitelinks ?links .", 50),
    category_query("sport", "?item wdt:P31 wd:Q31629 ; wikibase:sitelinks ?links .", 50),
    category_query("company", "?item wdt:P31 wd:Q891723 ; wikibase:sitelinks ?links .", 50),
]


def source_query_hash(min_sitelinks: int) -> str:
    text = ";".join(f"{q.category}:{q.pattern}:{q.limit}:{q.threshold(min_sitelinks)}" for q in category_queries)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _qid(uri: str) -> str | None:
    if not uri.startswith(entity_prefix):
        return None
    value = uri[len(entity_prefix):]
    return value if qid_pattern.match(value) else None


def build_category_query(query: category_query, min_sitelinks: int) -> str:
    threshold = query.threshold(min_sitelinks)
    return f"""SELECT DISTINCT ?item ?title ?links WHERE {{
  {query.pattern}
  FILTER(?links >= {threshold})
  ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
}} ORDER BY DESC(?links) LIMIT {query.limit}"""


def fetch_labels(client: sparql_client, qids: list[str]) -> dict[str, dict]:
    labels: dict[str, dict] = {}
    for start in range(0, len(qids), values_batch_size):
        batch = qids[start : start + values_batch_size]
        query = f"""SELECT ?item ?label ?desc WHERE {{
  VALUES ?item {{ {" ".join(f"wd:{qid}" for qid in batch)} }}
  OPTIONAL {{ ?item rdfs:label ?label . FILTER(LANG(?label) = "en") }}
  OPTIONAL {{ ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }}
}}"""
        for row in client.select(query):
            qid = _qid(row["item"])
            if qid and qid not in labels:
                labels[qid] = {"label_en": row.get("label"), "description_en": row.get("desc")}
    return labels


def build_candidates(client: sparql_client, min_sitelinks: int = 50) -> list[dict]:
    candidates: dict[str, dict] = {}
    seen_titles: set[str] = set()
    for query in category_queries:
        try:
            rows = client.select(build_category_query(query, min_sitelinks))
        except sparql_error as error:
            logger.warning("category_query_failed", extra={"category": query.category, "error": str(error)[:200]})
            continue
        added = 0
        for row in rows:
            qid = _qid(row["item"])
            title = normalise_title(row.get("title"))
            if not qid or title is None or not is_article_title(title):
                continue
            if qid in candidates or title in seen_titles:
                continue
            candidates[qid] = {
                "qid": qid,
                "enwiki_title": title,
                "label_en": None,
                "description_en": None,
                "sitelinks": int(row["links"]),
                "category": query.category,
            }
            seen_titles.add(title)
            added += 1
        logger.info("category_loaded", extra={"category": query.category, "added": added})
    labels = fetch_labels(client, list(candidates))
    for qid, row in candidates.items():
        label = labels.get(qid, {})
        row["label_en"] = (label.get("label_en") or row["enwiki_title"]).strip()
        row["description_en"] = label.get("description_en")
    return sorted(candidates.values(), key=lambda row: (row["category"], -row["sitelinks"], row["qid"]))


def write_pool_file(path: Path, candidates: list[dict], query_hash: str) -> None:
    lines = [
        "{",
        f'"generated_at": {json.dumps(datetime.now(timezone.utc).isoformat())},',
        '"source": "wikidata",',
        f'"source_query_hash": {json.dumps(query_hash)},',
        f'"candidate_count": {len(candidates)},',
        '"candidates": [',
        ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in candidates),
        "]",
        "}",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def read_pool_file(path: Path) -> tuple[str, list[dict]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("source_query_hash", "seed"), payload["candidates"]
