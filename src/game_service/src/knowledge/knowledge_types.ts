// Shapes of the private knowledge_service REST API (SPEC v2).
export interface knowledge_article {
  title: string;
  display_title: string;
  revision_id: number;
  html: string;
  link_count?: number;
  source_url: string;
  license: string;
}

export interface knowledge_summary {
  title: string;
  display_title: string;
  description: string | null;
  extract: string | null;
  thumbnail_url: string | null;
}

export interface validate_link_result {
  valid: boolean;
  reason?: string | null;
  canonical_title?: string | null;
  display_title?: string | null;
}

export interface generated_challenge {
  start_title: string;
  target_title: string;
  shortest_hops: number;
  shortest_path: string[];
  source: 'wikidata' | 'seed';
  theme?: string;
}

export interface hint_result {
  hint_text: string;
  source: 'llm' | 'heuristic';
}

export interface arena_pair {
  start_title: string;
  target_title: string;
  shortest_hops: number;
  shortest_path: string[];
  theme: string;
}

export interface arena_bot_move {
  choice: string;
  reason: string;
  source: 'llm' | 'fallback' | 'direct';
}

export interface knowledge_health {
  status: string;
  candidate_count?: number;
  cached_articles?: number;
  wikipedia_reachable?: boolean;
}
