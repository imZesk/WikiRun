#!/usr/bin/env bash
# WikiRun v3 end-to-end smoke test (Wikipedia race + social layer). Talks to the PUBLIC API only.
# Exceptions: the oracle (the short route stored with today's challenge is read from game_db with
# "docker compose exec" so the script knows which links win the race) and the outbox drill, which
# stops/starts social_service and inspects game_db.outbox_event / social_db.race_result.
#
# Usage (from src/, with the stack running):
#   ./scripts/e2e_smoke.sh                       # via nginx: http://localhost:8080/api
#   BASE_URL=http://localhost:3000/api ./scripts/e2e_smoke.sh
#   WITH_OUTAGE=0 ./scripts/e2e_smoke.sh         # skip the Wikipedia outage drill (it restarts knowledge_service)
#   WITH_OUTBOX_DRILL=0 ./scripts/e2e_smoke.sh   # skip the outbox drill (it stops/starts social_service)
# Requires: bash, curl, jq, python3 and docker compose.
#
# Note: each user gets ONE daily attempt per UTC day, so every run registers fresh users.
# Wikimedia throttles uncached anonymous requests, so the daily route is played first
# (before practice generation spends the request budget).

set -uo pipefail

base_url="${BASE_URL:-http://localhost:8080/api}"
with_outage="${WITH_OUTAGE:-1}"
with_outbox_drill="${WITH_OUTBOX_DRILL:-1}"
origin="${base_url%/api}"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
script_dir="$(cd "$(dirname "$0")" && pwd)"
compose_dir="$(dirname "$script_dir")"

pass_count=0
fail_count=0
warn_count=0
last_status=""
last_body=""

green() { printf '\033[32m%s\033[0m\n' "$1"; }
red() { printf '\033[31m%s\033[0m\n' "$1"; }
yellow() { printf '\033[33m%s\033[0m\n' "$1"; }

check() { # check <description> <condition-exit-code>
  if [ "$2" -eq 0 ]; then pass_count=$((pass_count + 1)); green "PASS  $1"; else fail_count=$((fail_count + 1)); red "FAIL  $1"; echo "      status=$last_status body=${last_body:0:400}"; fi
}

warn() { warn_count=$((warn_count + 1)); yellow "WARN  $1"; }

expect_status() { # expect_status <description> <expected>
  [ "$last_status" = "$2" ]; check "$1 (HTTP $last_status, expected $2)" $?
}

api() { # api <method> <path> [token] [json_body]
  local method="$1" path="$2" token="${3:-}" body="${4:-}" response
  local args=(-s --compressed --max-time 90 -w '\n%{http_code}' -X "$method" "$base_url$path" -H 'Content-Type: application/json')
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$body" ] && args+=(--data "$body")
  for _ in 1 2 3 4 5 6 7 8; do
    response="$(curl -D "$tmp_dir/headers" "${args[@]}")"
    last_status="${response##*$'\n'}"
    last_body="${response%$'\n'*}"
    [ "$last_status" = "429" ] || break
    backoff_429
  done
}

backoff_429() { # the gateway rate-limits per client (auth bucket 10/min): wait as told by Retry-After, then retry
  local wait_s
  wait_s="$(grep -i '^retry-after:' "$tmp_dir/headers" | tr -dc '0-9')"
  wait_s="${wait_s:-10}"
  yellow "      (429 rate limited, waiting ${wait_s}s as the gateway asks)"
  sleep "$wait_s"
}

compose() { (cd "$compose_dir" && docker compose "$@"); }

sql_game() { compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d game_db -Atc "$1"' _ "$1"; }
sql_social() { compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d social_db -Atc "$1"' _ "$1"; }

upload() { # upload <path> <token> <file> <content_type>  (multipart field "file")
  local args=(-s --max-time 60 -w '\n%{http_code}' -X POST "$base_url$1" -F "file=@$3;type=$4") response
  [ -n "$2" ] && args+=(-H "Authorization: Bearer $2")
  for _ in 1 2 3 4 5 6; do
    response="$(curl -D "$tmp_dir/headers" "${args[@]}")"
    last_status="${response##*$'\n'}"
    last_body="${response%$'\n'*}"
    [ "$last_status" = "429" ] || break
    backoff_429
  done
}

wait_json() { # wait_json <path> <token> <jq condition>: poll a GET for up to ~20 s (the outbox is asynchronous)
  for _ in $(seq 1 40); do
    api GET "$1" "$2"
    [ "$last_status" = "200" ] && jq -e "$3" <<<"$last_body" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  return 1
}

new_uuid() { uuidgen 2>/dev/null | tr 'A-Z' 'a-z' || cat /proc/sys/kernel/random/uuid; }

json_str() { jq -Rn --arg v "$1" '$v'; }

move_body() { # move_body <to_title> <request_id> <expected_version>
  jq -cn --arg t "$1" --arg r "$2" --argjson v "$3" '{to_title: $t, request_id: $r, expected_version: $v}'
}

# html helpers (python3, stdin = article json)
html_link_targets() { python3 -c '
import json, re, sys, html
doc = json.load(sys.stdin)
for m in re.finditer(r"<a\b[^>]*\bdata-wr_target=\"([^\"]*)\"", doc["html"]):
    print(html.unescape(m.group(1)))
' | sort -u; }

html_has_target() { # html_has_target <title> (stdin = article json)
  python3 -c '
import json, re, sys, html
doc = json.load(sys.stdin)
want = sys.argv[1].replace("_", " ")
found = {html.unescape(m).replace("_", " ") for m in re.findall(r"<a\b[^>]*\bdata-wr_target=\"([^\"]*)\"", doc["html"])}
sys.exit(0 if want in found or (want[:1].upper() + want[1:]) in found else 1)
' "$1"
}

echo "== WikiRun v3 e2e smoke against $base_url"

# ---------------------------------------------------------------- health & docs
api GET /health
expect_status "GET /health" 200
[ "$(jq -r .status <<<"$last_body")" = "ok" ]; check "health status ok: $last_body" $?
[ "$(jq -r .services.social_service <<<"$last_body")" = "up" ]; check "health reports social_service up" $?
docs_status="$(curl -s -o /dev/null -w '%{http_code}' "$base_url/docs")"
[ "$docs_status" = "200" ]; check "GET /docs (Swagger UI) -> $docs_status" $?
openapi="$(curl -s "$base_url/docs/openapi.json")"
jq -e '.paths | has("/api/attempts/{attempt_id}/article") and has("/api/attempts/{attempt_id}/abandon")' <<<"$openapi" >/dev/null 2>&1 \
  || jq -e '.paths | keys | map(test("article")) | any' <<<"$openapi" >/dev/null 2>&1
check "OpenAPI lists $(jq -r '.paths | keys | length' <<<"$openapi" 2>/dev/null) paths incl. the article route" $?

# ---------------------------------------------------------------- auth
suffix="$(date +%s | tail -c 7)$RANDOM"
nick_a="e2e_a_${suffix:0:12}"
nick_b="e2e_b_${suffix:0:12}"
nick_c="e2e_c_${suffix:0:12}"
password="correct_horse_42"

register_body() { # register_body <nickname> <country_code|null> [region_code|null]
  jq -cn --arg n "$1" --arg p "$password" --arg c "$2" --arg r "${3:-null}" \
    '{nickname: $n, password: $p, country_code: (if $c == "null" then null else $c end), region_code: (if $r == "null" then null else $r end)}'
}

# v3: "where are you from" (country_code ISO 3166-1 alpha-2; region_code required iff ES, one of the 19 ES-xx codes)
api POST /auth/register "" "$(register_body "$nick_a" FR)"
expect_status "register $nick_a from France (FR)" 201
token_a="$(jq -r .access_token <<<"$last_body")"
api POST /auth/register "" "$(register_body "$nick_b" ES ES-CE)"
expect_status "register $nick_b from Spain, Ceuta (ES + ES-CE)" 201
token_b="$(jq -r .access_token <<<"$last_body")"
api POST /auth/register "" "$(register_body "$nick_c" de)"
expect_status "register $nick_c from Germany (lower-case 'de' is normalised)" 201
token_c="$(jq -r .access_token <<<"$last_body")"
api POST /auth/register "" "$(register_body "$nick_b" ES ES-CE)"
expect_status "duplicate nickname" 409
api POST /auth/register "" '{"nickname":"Bad Name","password":"x"}'
expect_status "invalid register body" 400
api POST /auth/register "" "$(register_body "e2e_x_${suffix:0:12}" ES)"
expect_status "ES without region_code" 400
api POST /auth/register "" "$(register_body "e2e_x_${suffix:0:12}" FR ES-AN)"
expect_status "FR with a region_code" 400
api POST /auth/register "" "$(register_body "e2e_x_${suffix:0:12}" ES ES-ZZ)"
expect_status "ES with an unknown region (ES-ZZ)" 400
api POST /auth/register "" "$(register_body "e2e_x_${suffix:0:12}" ZZ)"
expect_status "unknown country code (ZZ)" 400
api POST /auth/register "" "$(register_body "e2e_x_${suffix:0:12}" null)"
expect_status "missing country_code" 400

api POST /auth/login "" "{\"nickname\":\"$nick_a\",\"password\":\"$password\"}"
expect_status "login $nick_a" 200
token_a="$(jq -r .access_token <<<"$last_body")"
api POST /auth/login "" "{\"nickname\":\"$nick_a\",\"password\":\"wrong_password\"}"
expect_status "login with wrong password" 401

api GET /auth/me "$token_a"
expect_status "GET /auth/me" 200
[ "$(jq -r .nickname <<<"$last_body")" = "$nick_a" ]; check "me.nickname == $nick_a" $?
api GET /auth/me "$token_b"
[ "$(jq -r .country_code <<<"$last_body")" = "ES" ] && [ "$(jq -r .region_code <<<"$last_body")" = "ES-CE" ]; check "me ($nick_b) has country_code ES and region_code ES-CE" $?
api GET /auth/me
expect_status "GET /auth/me without token" 401
api GET /auth/me "not.a.jwt"
expect_status "GET /auth/me with forged token" 401

# ---------------------------------------------------------------- today's challenge
api GET /challenges/today "$token_a"
expect_status "GET /challenges/today" 200
today="$last_body"
challenge_id="$(jq -r .challenge_id <<<"$today")"
utc_date="$(jq -r .utc_date <<<"$today")"
echo "      today: $(jq -c '{utc_date, start: .start.title, target: .target.title, duration_s, rules_version, already_played}' <<<"$today")"
[ "$(jq -r .already_played <<<"$today")" = "false" ]; check "already_played is false before playing" $?
[ "$(jq -r .duration_s <<<"$today")" = "300" ] && [ "$(jq -r .rules_version <<<"$today")" = "2" ]; check "duration_s 300 and rules_version 2" $?
[ -n "$(jq -r '.start.extract // empty' <<<"$today")" ] && [ -n "$(jq -r '.target.extract // empty' <<<"$today")" ]
check "start/target cards carry Wikipedia extracts" $?

# ---------------------------------------------------------------- daily attempt
api POST /attempts "$token_a" '{"mode":"daily"}'
expect_status "start daily attempt" 201
attempt_id="$(jq -r .attempt_id <<<"$last_body")"
remaining_1="$(jq -r .remaining_ms <<<"$last_body")"
version="$(jq -r .version <<<"$last_body")"
start_title="$(jq -r .challenge.start.title <<<"$last_body")"
target_title="$(jq -r .challenge.target.title <<<"$last_body")"
[ "$(jq -r .current.title <<<"$last_body")" = "$start_title" ]; check "attempt starts on the start article ($start_title)" $?

sleep 1.5
api GET "/attempts/$attempt_id" "$token_a"
expect_status "GET attempt state (refresh)" 200
remaining_2="$(jq -r .remaining_ms <<<"$last_body")"
[ "$remaining_2" -lt "$remaining_1" ]; check "remaining_ms decreases server-side ($remaining_1 -> $remaining_2)" $?

api GET "/attempts/$attempt_id/article" "$token_a"
expect_status "GET current article" 200
article="$last_body"
link_total="$(html_link_targets <<<"$article" | wc -l | tr -d ' ')"
article_html="$(jq -r .html <<<"$article")"
html_bytes="$(jq -r '.html | length' <<<"$article")"
[ "$link_total" -ge 20 ]; check "article html ($html_bytes chars, revision $(jq -r .revision_id <<<"$article")) has $link_total wr_link targets" $?
! grep -qi '<script' <<<"$article_html"; check "article html contains no <script>" $?
! grep -qiE ' on[a-z]+=|javascript:' <<<"$article_html"; check "article html contains no on* handlers or javascript: urls" $?
grep -q 'class="wr_inert"' <<<"$article_html"; check "article html keeps inert links as span.wr_inert" $?
[ "$(jq -r .license <<<"$article")" = "CC BY-SA 4.0" ] && [[ "$(jq -r .source_url <<<"$article")" == *wikipedia.org* ]]
check "article carries license ($(jq -r .license <<<"$article")) and source_url" $?

api GET "/attempts/$attempt_id" "$token_b"
expect_status "another user cannot read the attempt" 404
api GET "/attempts/$attempt_id/article" "$token_b"
expect_status "another user cannot read the attempt article" 404
api POST /attempts "$token_a" '{"mode":"daily"}'
expect_status "second daily attempt" 409
api POST "/attempts/$attempt_id/hint" "$token_a" '{}'
expect_status "hint on a daily attempt" 403
api GET "/attempts/$attempt_id/result" "$token_a"
expect_status "result while active" 409

# oracle: short route stored with today's challenge (game_db)
oracle="$(sql_game "select shortest_path::text from challenge where challenge_id = '$challenge_id'")"
route=()
while IFS= read -r t; do route+=("$t"); done < <(jq -r '.[1:][]' <<<"$oracle")
[ "${#route[@]}" -ge 1 ]; check "oracle route: $(jq -r 'join(" -> ")' <<<"$oracle")" $?

# a real article title that is not linked from the start article
not_linked=""
for candidate in "Photosynthesis" "Mitochondrion" "Sonnet" "Trigonometry" "Baroque music"; do
  if ! html_has_target "$candidate" <<<"$article"; then not_linked="$candidate"; break; fi
done

api POST "/attempts/$attempt_id/moves" "$token_a" "$(move_body "$not_linked" "$(new_uuid)" "$version")"
expect_status "link not in current article ($not_linked)" 422
api POST "/attempts/$attempt_id/moves" "$token_a" "$(move_body "Category:Living people" "$(new_uuid)" "$version")"
expect_status "non-article title (Category:)" 422
api POST "/attempts/$attempt_id/moves" "$token_a" "$(move_body "Special:Random" "$(new_uuid)" "$version")"
expect_status "non-article title (Special:)" 422
api POST "/attempts/$attempt_id/moves" "$token_a" "$(move_body "${route[0]}" "$(new_uuid)" "$((version + 7))")"
expect_status "stale expected_version" 409
api POST "/attempts/$attempt_id/moves" "$token_a" '{"edge_id":"Q1_P1_Q2","request_id":"not-a-uuid","expected_version":0}'
expect_status "malformed (v1-style) move body" 400

step=0
state=""
current_article="$article"
for title in "${route[@]}"; do
  html_has_target "$title" <<<"$current_article"; check "step $((step + 1)): \"$title\" is a wr_link in the rendered article" $?
  request_id="$(new_uuid)"
  api POST "/attempts/$attempt_id/moves" "$token_a" "$(move_body "$title" "$request_id" "$version")"
  expect_status "move $((step + 1)) -> $title" 200
  state="$last_body"
  if [ "$step" -eq 0 ]; then
    api POST "/attempts/$attempt_id/moves" "$token_a" "$(move_body "$title" "$request_id" "$version")"
    expect_status "replay same request_id (idempotent)" 200
    [ "$(jq -r .hops <<<"$last_body")" = "$(jq -r .hops <<<"$state")" ] && [ "$(jq -r .version <<<"$last_body")" = "$(jq -r .version <<<"$state")" ]
    check "replay did not double-apply (hops=$(jq -r .hops <<<"$last_body"), version=$(jq -r .version <<<"$last_body"))" $?
  fi
  version="$(jq -r .version <<<"$state")"
  step=$((step + 1))
  if [ "$(jq -r .status <<<"$state")" = "active" ]; then
    api GET "/attempts/$attempt_id/article" "$token_a"
    expect_status "GET article after move ($(jq -r .current.title <<<"$state"))" 200
    current_article="$last_body"
  fi
done

[ "$(jq -r .status <<<"$state")" = "won" ]; check "attempt status is won" $?
api GET "/attempts/$attempt_id/result" "$token_a"
expect_status "GET result" 200
result="$last_body"
echo "      result: $(jq -c '{status, score, hops, elapsed_ms, shortest_hops}' <<<"$result")"
expected_score="$(jq -r '[0, 1000 - 50 * .hops - ((.elapsed_ms / 1000) | floor)] | max' <<<"$result")"
[ "$(jq -r .score <<<"$result")" = "$expected_score" ]; check "score == max(0, 1000 - 50*hops - floor(s)) = $expected_score" $?
[ "$(jq -r '.route | length' <<<"$result")" -eq $((${#route[@]} + 1)) ] && [ "$(jq -r '.shortest_route | length' <<<"$result")" -ge 2 ]
check "result has route ($(jq -r '[.route[].title] | join(" -> ")' <<<"$result")) and shortest_route ($(jq -r '.shortest_route | length' <<<"$result") nodes)" $?

api POST "/attempts/$attempt_id/moves" "$token_a" "$(move_body "${route[0]}" "$(new_uuid)" "$version")"
expect_status "move on a finished attempt" 410
api GET "/attempts/$attempt_id/article" "$token_a"
expect_status "article of a finished attempt" 410
api GET /challenges/today "$token_a"
[ "$(jq -r .already_played <<<"$last_body")" = "true" ]; check "already_played is true after playing" $?

# ---------------------------------------------------------------- abandon (user c, daily)
api POST /attempts "$token_c" '{"mode":"daily"}'
expect_status "start daily attempt ($nick_c)" 201
abandon_id="$(jq -r .attempt_id <<<"$last_body")"
api POST "/attempts/$abandon_id/abandon" "$token_b"
expect_status "another user cannot abandon it" 404
api POST "/attempts/$abandon_id/abandon" "$token_c"
expect_status "abandon" 200
[ "$(jq -r .status <<<"$last_body")" = "abandoned" ] && [ "$(jq -r .score <<<"$last_body")" = "0" ]; check "abandoned with score 0" $?
api POST "/attempts/$abandon_id/abandon" "$token_c"
expect_status "abandon twice" 410
api GET "/attempts/$abandon_id/article" "$token_c"
expect_status "article after abandon" 410
api POST /attempts "$token_c" '{"mode":"daily"}'
expect_status "no second daily after abandoning" 409

# ---------------------------------------------------------------- practice + hint (user b)
api POST /attempts "$token_b" '{"mode":"practice"}'
expect_status "start practice attempt" 201
practice_id="$(jq -r .attempt_id <<<"$last_body")"
practice_version="$(jq -r .version <<<"$last_body")"
echo "      practice: $(jq -r '.challenge.start.title + " -> " + .challenge.target.title' <<<"$last_body")"
[ "$(jq -r .challenge.challenge_id <<<"$last_body")" != "$challenge_id" ]; check "practice uses its own challenge" $?
api POST "/attempts/$practice_id/hint" "$token_b" '{}'
expect_status "hint on a practice attempt" 200
hint_source="$(jq -r .source <<<"$last_body")"
echo "      hint: $(jq -c . <<<"$last_body")"
if [ "$hint_source" = "llm" ]; then check "hint came from the LLM (DeepSeek)" 0
elif [ "$hint_source" = "heuristic" ]; then warn "hint fell back to the heuristic (LLM unreachable, rejected the request, or its answer leaked the route)"
else check "hint source is llm|heuristic (got $hint_source)" 1; fi

api GET "/attempts/$practice_id/article" "$token_b"
expect_status "GET practice article" 200
practice_article="$last_body"
practice_link="$(html_link_targets <<<"$practice_article" | head -40 | tail -1)"
api POST "/attempts/$practice_id/moves" "$token_b" "$(move_body "$practice_link" "$(new_uuid)" "$practice_version")"
if [ "$last_status" = "200" ]; then
  check "practice move -> $practice_link (HTTP 200)" 0
  practice_version="$(jq -r .version <<<"$last_body")"
elif [ "$last_status" = "503" ]; then
  warn "practice move -> $practice_link got 503 (Wikipedia throttling uncached articles); state must be unchanged"
else expect_status "practice move -> $practice_link" 200; fi

# ---------------------------------------------------------------- leaderboard & history
api GET "/leaderboard?challenge_id=$challenge_id&limit=100"
expect_status "GET leaderboard" 200
jq -e --arg n "$nick_a" '[.items[].nickname] | index($n) != null' <<<"$last_body" >/dev/null; check "$nick_a (daily winner) is on the leaderboard" $?
jq -e --arg n "$nick_b" '[.items[].nickname] | index($n) == null' <<<"$last_body" >/dev/null; check "$nick_b (practice only) is NOT on the leaderboard" $?
api GET /leaderboard
expect_status "GET leaderboard (default = today)" 200
[ "$(jq -r .challenge_id <<<"$last_body")" = "$challenge_id" ]; check "default leaderboard is today's challenge" $?

api GET /users/me/attempts "$token_a"
expect_status "GET history ($nick_a)" 200
jq -e --arg id "$attempt_id" '[.items[] | select(.attempt_id == $id and .mode == "daily" and .status == "won" and (.start_title | length) > 0)] | length == 1' <<<"$last_body" >/dev/null
check "history contains the won daily attempt with titles" $?
api GET /users/me/attempts "$token_b"
jq -e --arg id "$practice_id" '[.items[] | select(.attempt_id == $id and .mode == "practice")] | length == 1' <<<"$last_body" >/dev/null; check "history ($nick_b) contains the practice attempt" $?

# ---------------------------------------------------------------- v3 social layer (social_service via gateway)
echo "== social layer"
api GET "/profiles/$nick_a"
expect_status "GET /profiles/$nick_a (anonymous)" 200
# outbox -> social_service is asynchronous (dispatcher polls every second): wait for the win to be counted
wait_json "/profiles/$nick_a" "" '.stats.races_total == 1 and .stats.wins_total == 1 and .stats.daily_won == 1'
profile_a="$last_body"
echo "      $nick_a stats: $(jq -c '.stats | {races_total, daily_won, wins_total, current_daily_streak, xp, level}' <<<"$profile_a")"
jq -e '.stats.races_total == 1 and .stats.daily_won == 1 and .stats.wins_total == 1' <<<"$profile_a" >/dev/null
check "social stats: races_total 1, daily_won 1, wins_total 1" $?
jq -e '.stats.current_daily_streak == 1 and .stats.longest_daily_streak == 1' <<<"$profile_a" >/dev/null
check "daily streak is 1 (current and longest)" $?
xp_after_win="$(jq -r .xp <<<"$profile_a")"
[ "$xp_after_win" -gt 0 ]; check "xp > 0 after the daily win (xp=$xp_after_win, level $(jq -r .level <<<"$profile_a"))" $?
jq -e '.country.code == "FR" and (.country.flag_url | test("/flags/countries/4x3/fr.svg")) and .region == null' <<<"$profile_a" >/dev/null
check "$nick_a profile: country FR with flag_url, no region" $?
jq -e '[.medals[].medal_id] | index("country_fr") != null' <<<"$profile_a" >/dev/null; check "$nick_a medals include the French flag (country_fr)" $?

api GET "/profiles/$nick_a/achievements"
expect_status "GET /profiles/$nick_a/achievements" 200
jq -e '[.items[] | select(.unlocked) | .achievement_id] as $u | ($u | index("first_daily")) != null and ($u | index("first_win")) != null' <<<"$last_body" >/dev/null
check "achievements first_daily + first_win unlocked ($(jq -r '[.items[] | select(.unlocked) | .achievement_id] | join(", ")' <<<"$last_body"))" $?

api GET "/me/rewards/$attempt_id" "$token_a"
expect_status "GET /me/rewards/{attempt_id} (result page rewards)" 200
[ "$(jq -r .xp_gained <<<"$last_body")" -gt 0 ]; check "rewards: xp_gained $(jq -r .xp_gained <<<"$last_body"), achievements $(jq -c '[.achievements_unlocked[]? | (.achievement_id // .id)]' <<<"$last_body")" $?

api GET "/profiles/$nick_a/attempts"
expect_status "GET /profiles/$nick_a/attempts" 200
jq -e --arg id "$attempt_id" '[.items[] | select(.attempt_id == $id and .route_titles == null and .route_hidden == true)] | length == 1' <<<"$last_body" >/dev/null
check "today's daily route is hidden in public recent races" $?

api GET /profiles/$nick_b
jq -e '[.medals[].medal_id] as $m | ($m | index("country_es")) != null and ($m | index("region_es-ce")) != null' <<<"$last_body" >/dev/null
check "$nick_b medals include the Spanish flag and the Ceuta region flag" $?
jq -e '.region.code == "ES-CE" and .region.flag_url == "/flags/regions/es/es-ce.svg"' <<<"$last_body" >/dev/null; check "$nick_b region is Ceuta with /flags/regions/es/es-ce.svg" $?
for medal_url in $(jq -r '.medals[].icon_url' <<<"$last_body" | sort -u); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$origin$medal_url")"
  [ "$code" = "200" ]; check "medal asset $medal_url is served ($code)" $?
done

api GET /profiles/marco
if [ "$last_status" = "200" ]; then
  jq -e '.is_verified == true and ([.medals[].medal_id] | index("verified") != null)' <<<"$last_body" >/dev/null
  check "marco is verified and shows the verified medal (medals: $(jq -r '[.medals[].medal_id] | join(",")' <<<"$last_body" | head -c 160))" $?
else warn "no profile for marco yet (HTTP $last_status); verified medal not checked"; fi

# missions: today's daily missions are the same for everyone; the win should complete at least one
api GET /me/missions "$token_a"
expect_status "GET /me/missions" 200
missions="$last_body"
echo "      today's missions: $(jq -c '[.daily[], .weekly[]] | map({mission_id, progress, target, completed})' <<<"$missions")"
[ "$(jq '.daily | length' <<<"$missions")" = "3" ] && [ "$(jq '.weekly | length' <<<"$missions")" = "1" ]; check "3 daily missions + 1 weekly mission" $?
if jq -e '[.daily[].mission_id] | index("finish_daily") != null' <<<"$missions" >/dev/null; then
  jq -e '.daily[] | select(.mission_id == "finish_daily") | .completed and (.claimed | not)' <<<"$missions" >/dev/null
  check "\"Finish today's daily\" is completed and claimable" $?
fi
claim_id="$(jq -r '[.daily[] | select(.completed and (.claimed | not))][0].mission_id // empty' <<<"$missions")"
[ -n "$claim_id" ]; check "a completed, unclaimed daily mission exists ($claim_id)" $?
api POST "/me/missions/$claim_id/claim" "$token_a"
expect_status "claim mission $claim_id" 200
mission_xp="$(jq -r .xp_gained <<<"$last_body")"
api GET "/profiles/$nick_a"
xp_after_claim="$(jq -r .xp <<<"$last_body")"
[ "$mission_xp" -gt 0 ] && [ "$xp_after_claim" -eq $((xp_after_win + mission_xp)) ]; check "claim granted +$mission_xp xp once ($xp_after_win -> $xp_after_claim)" $?
api POST "/me/missions/$claim_id/claim" "$token_a"
expect_status "second claim of $claim_id" 409
api GET "/profiles/$nick_a"
[ "$(jq -r .xp <<<"$last_body")" -eq "$xp_after_claim" ]; check "xp unchanged after the rejected second claim" $?
unclaimable="$(jq -r '[.daily[] | select(.completed | not)][0].mission_id // empty' <<<"$missions")"
if [ -n "$unclaimable" ]; then
  api POST "/me/missions/$unclaimable/claim" "$token_a"
  expect_status "claim of an uncompleted mission ($unclaimable)" 409
fi
api POST "/me/missions/not_a_mission/claim" "$token_a"
expect_status "claim of a mission not active today" 404
api GET /me/missions
expect_status "GET /me/missions without token" 401

# avatar upload (real PNG), fake PNG, oversize file
png_file="$tmp_dir/avatar.png"
python3 - "$png_file" <<'PY'
import struct, sys, zlib
w = h = 96
rows = b"".join(b"\x00" + bytes(c for x in range(w) for c in ((x * 2) % 256, (y * 2) % 256, 160)) for y in range(h))
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
open(sys.argv[1], "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
PY
printf 'this is not an image, only text pretending to be one\n' > "$tmp_dir/fake.png"
python3 -c 'import sys; open(sys.argv[1], "wb").write(b"\x89PNG\r\n\x1a\n" + b"\0" * (3 * 1024 * 1024 + 200000))' "$tmp_dir/big.png"

upload "/me/avatar" "$token_a" "$png_file" image/png
expect_status "upload a real PNG avatar" 200
avatar_url="$(jq -r .avatar_url <<<"$last_body")"
[[ "$avatar_url" == /media/a_*.webp ]] && [ "$(jq -r .content_type <<<"$last_body")" = "image/webp" ]; check "avatar re-encoded to webp with a random name ($avatar_url)" $?
media_headers="$(curl -s -D - -o "$tmp_dir/avatar.webp" "$origin$avatar_url")"
grep -qi '^HTTP/[0-9.]* 200' <<<"$media_headers" && grep -qi '^content-type: image/webp' <<<"$media_headers"; check "GET $avatar_url via /media serves image/webp" $?
grep -qi '^cache-control:.*immutable' <<<"$media_headers"; check "media has long cache headers ($(grep -i '^cache-control' <<<"$media_headers" | tr -d '\r'))" $?
python3 -c 'import sys; d = open(sys.argv[1], "rb").read(); sys.exit(0 if d[:4] == b"RIFF" and d[8:12] == b"WEBP" else 1)' "$tmp_dir/avatar.webp"; check "served avatar bytes are a WebP file" $?
api GET "/profiles/$nick_a"
[ "$(jq -r .avatar_url <<<"$last_body")" = "$avatar_url" ]; check "profile avatar_url points at the uploaded file" $?
upload "/me/avatar" "$token_a" "$tmp_dir/fake.png" image/png
[ "$last_status" = "422" ] || [ "$last_status" = "415" ] || [ "$last_status" = "400" ]; check "fake PNG (text with .png name) rejected (HTTP $last_status)" $?
upload "/me/avatar" "$token_a" "$tmp_dir/big.png" image/png
expect_status "upload larger than 3 MB" 413
upload "/me/banner" "$token_a" "$png_file" image/png
expect_status "upload a banner" 200
upload "/me/avatar" "" "$png_file" image/png
expect_status "upload without token" 401
media_404="$(curl -s -o /dev/null -w '%{http_code}' "$origin/media/..%2F..%2Fetc%2Fpasswd")"
[ "$media_404" = "404" ] || [ "$media_404" = "400" ]; check "media path traversal rejected ($media_404)" $?

# profile customisation
api PATCH /me/profile "$token_a" '{"display_name":"E2E Runner","bio":"Speed-clicking through Wikipedia.","accent_color":"teal"}'
expect_status "PATCH /me/profile" 200
api PATCH /me/profile "$token_a" '{"country_code":"ES"}'
[ "$last_status" = "422" ] || [ "$last_status" = "400" ]; check "PATCH country ES without region rejected (HTTP $last_status)" $?
api PATCH /me/profile "$token_a" '{"bio":"'"$(printf 'x%.0s' $(seq 1 281))"'"}'
[ "$last_status" = "422" ] || [ "$last_status" = "400" ]; check "bio longer than 280 chars rejected (HTTP $last_status)" $?
api GET "/profiles/$nick_a"
[ "$(jq -r .display_name <<<"$last_body")" = "E2E Runner" ] && [ "$(jq -r .accent_color <<<"$last_body")" = "teal" ]; check "profile shows display_name and accent_color" $?

# follow / unfollow / friends / feed
api POST "/follows/$nick_b" "$token_a"
expect_status "$nick_a follows $nick_b" 200
api POST "/follows/$nick_a" "$token_a"
[ "$last_status" = "422" ] || [ "$last_status" = "400" ]; check "following yourself rejected (HTTP $last_status)" $?
api POST "/follows/$nick_a" "$token_b"
expect_status "$nick_b follows back" 200
api GET "/profiles/$nick_b" "$token_a"
jq -e '.is_following == true and .is_friend == true and .followers_count == 1' <<<"$last_body" >/dev/null; check "mutual follow: is_following, is_friend, followers_count 1" $?
api GET "/profiles/$nick_b/followers"
jq -e --arg n "$nick_a" '[.items[].nickname] | index($n) != null' <<<"$last_body" >/dev/null; check "$nick_a is listed in $nick_b's followers" $?
api GET /feed "$token_b"
expect_status "GET /feed" 200
jq -e --arg n "$nick_a" '[.items[] | select(.actor.nickname == $n) | .kind] | (index("won_daily") != null)' <<<"$last_body" >/dev/null
check "$nick_b's feed shows $nick_a's won_daily ($(jq -c '[.items[] | .actor.nickname + ":" + .kind] | .[0:5]' <<<"$last_body"))" $?
api GET /feed
expect_status "GET /feed without token" 401
api DELETE "/follows/$nick_b" "$token_a"
expect_status "$nick_a unfollows $nick_b" 200
api GET "/profiles/$nick_b" "$token_a"
jq -e '.is_following == false and .is_friend == false and .followers_count == 0' <<<"$last_body" >/dev/null; check "after unfollow: not following, not friends, 0 followers" $?

# players directory
api GET "/players?query=$nick_a"
expect_status "GET /players?query=" 200
jq -e --arg n "$nick_a" '[.items[].nickname] | index($n) != null' <<<"$last_body" >/dev/null; check "players search finds $nick_a" $?
api GET "/players?query=e2e_&country_code=FR&page_size=50"
jq -e --arg a "$nick_a" --arg b "$nick_b" '[.items[].nickname] as $n | ($n | index($a)) != null and ($n | index($b)) == null and ([.items[].country.code] | all(. == "FR"))' <<<"$last_body" >/dev/null
check "country filter FR returns $nick_a, not $nick_b" $?
api GET "/players?sort=xp&page_size=5"
expect_status "GET /players?sort=xp" 200

# leaderboards
api GET "/leaderboards/streaks?order=current"
expect_status "GET /leaderboards/streaks" 200
jq -e --arg n "$nick_a" '[.items[] | select(.player.nickname == $n and .streak == 1)] | length == 1' <<<"$last_body" >/dev/null; check "streak leaderboard lists $nick_a with streak 1" $?
api GET /leaderboards/xp
expect_status "GET /leaderboards/xp" 200
jq -e --arg n "$nick_a" '[.items[].player.nickname] | index($n) != null' <<<"$last_body" >/dev/null; check "xp leaderboard lists $nick_a" $?
api GET /leaderboards/today_finishers
expect_status "GET /leaderboards/today_finishers" 200
jq -e --arg a "$nick_a" --arg c "$nick_c" --arg d "$utc_date" '.utc_date == $d and ([.items[].player.nickname] | (index($a) != null and index($c) == null))' <<<"$last_body" >/dev/null
check "today's finishers include $nick_a (won), not $nick_c (abandoned); $(jq -r .total <<<"$last_body") finishers" $?
! grep -q 'route' <<<"$(jq -c '.items[0]' <<<"$last_body")"; check "today's finishers never include routes" $?
api GET /leaderboards/wins
expect_status "GET /leaderboards/wins" 200

# catalogs + geo
api GET /achievements
[ "$last_status" = "200" ] && [ "$(jq '.items // . | length' <<<"$last_body")" -ge 20 ]; check "GET /achievements catalog ($(jq '.items // . | length' <<<"$last_body") entries)" $?
api GET /medals/catalog
expect_status "GET /medals/catalog" 200
api GET /geo/countries
[ "$(jq '.items | length' <<<"$last_body")" -ge 249 ] && jq -e '.items[] | select(.code == "ES") | .name_es == "España"' <<<"$last_body" >/dev/null
check "GET /geo/countries: $(jq '.items | length' <<<"$last_body") countries with Spanish names" $?
api GET "/geo/regions?country_code=ES"
[ "$(jq '.items | length' <<<"$last_body")" = "19" ] && jq -e '[.items[].code] | index("ES-CE") != null and index("ES-ML") != null' <<<"$last_body" >/dev/null
check "GET /geo/regions?country_code=ES: 19 regions incl. Ceuta and Melilla" $?
region_flag="$(curl -s -o /dev/null -w '%{http_code}' "$origin/flags/regions/es/es-ce.svg")"
[ "$region_flag" = "200" ]; check "Ceuta flag asset served ($region_flag)" $?

# ---------------------------------------------------------------- Wikipedia outage drill
if [ "$with_outage" = "1" ]; then
  api GET "/attempts/$practice_id" "$token_b"
  practice_version="$(jq -r .version <<<"$last_body")"
  practice_current="$(jq -r .current.title <<<"$last_body")"
  api GET "/attempts/$practice_id/article" "$token_b"
  practice_article="$last_body"
  # an outgoing link whose article has (almost certainly) not been fetched yet
  uncached_link="$(html_link_targets <<<"$practice_article" | sed -n '57p')"
  echo "== cutting Wikipedia egress for knowledge_service (WIKIPEDIA_API_BASE_URL=http://127.0.0.1:9)"
  WIKIPEDIA_API_BASE_URL=http://127.0.0.1:9 compose up -d --no-deps knowledge_service >/dev/null 2>&1
  for _ in $(seq 1 45); do
    [ "$(compose ps --format '{{.Health}}' knowledge_service 2>/dev/null)" = "healthy" ] && break
    sleep 2
  done
  api GET /health
  echo "      health during outage: HTTP $last_status $last_body"
  api GET "/attempts/$practice_id/article" "$token_b"
  expect_status "already-pinned article still loads during the outage ($practice_current)" 200
  api POST "/attempts/$practice_id/moves" "$token_b" "$(move_body "$uncached_link" "$(new_uuid)" "$practice_version")"
  expect_status "move to an uncached article ($uncached_link) during the outage" 503
  [ "$(jq -r .status_code <<<"$last_body")" = "503" ] && [ -n "$(jq -r '.message // empty' <<<"$last_body")" ]; check "503 uses the uniform error shape: $(jq -c . <<<"$last_body" | head -c 200)" $?
  api GET "/attempts/$practice_id" "$token_b"
  [ "$(jq -r .version <<<"$last_body")" = "$practice_version" ] && [ "$(jq -r .status <<<"$last_body")" = "active" ] && [ "$(jq -r .current.title <<<"$last_body")" = "$practice_current" ]
  check "practice attempt unchanged by the failed move (version $practice_version, active, still on $practice_current)" $?
  api GET "/leaderboard?challenge_id=$challenge_id"
  expect_status "leaderboard during outage" 200
  echo "== restoring Wikipedia egress"
  compose up -d --no-deps knowledge_service >/dev/null 2>&1
  for _ in $(seq 1 45); do
    [ "$(compose ps --format '{{.Health}}' knowledge_service 2>/dev/null)" = "healthy" ] && break
    sleep 2
  done
  [ "$(compose ps --format '{{.Health}}' knowledge_service 2>/dev/null)" = "healthy" ]; check "knowledge_service healthy again after restoring egress" $?
  api POST "/attempts/$practice_id/abandon" "$token_b"
  expect_status "abandon the practice attempt" 200
fi

# ---------------------------------------------------------------- outbox resilience drill (stops social_service)
if [ "$with_outbox_drill" = "1" ]; then
  api GET "/profiles/$nick_c"
  races_before="$(jq -r '.stats.races_total // 0' <<<"$last_body")"
  practice_before="$(jq -r '.stats.practice_played // 0' <<<"$last_body")"
  echo "== stopping social_service (outbox drill); $nick_c races_total=$races_before practice_played=$practice_before"
  compose stop social_service >/dev/null 2>&1
  api POST /attempts "$token_c" '{"mode":"practice"}'
  expect_status "start a practice race while social_service is down" 201
  drill_id="$(jq -r .attempt_id <<<"$last_body")"
  api POST "/attempts/$drill_id/abandon" "$token_c"
  expect_status "finish (abandon) the practice race while social_service is down" 200
  sleep 3
  pending="$(sql_game "select count(*) from outbox_event where event_type = 'attempt_finished' and payload->>'attempt_id' = '$drill_id' and delivered_at is null")"
  tries="$(sql_game "select attempts from outbox_event where payload->>'attempt_id' = '$drill_id'")"
  [ "$pending" = "1" ]; check "attempt_finished is kept in game_db.outbox_event while social_service is down (pending=$pending, delivery tries=$tries)" $?
  api GET /health
  echo "      health while social_service is down: HTTP $last_status $(head -c 200 <<<"$last_body")"
  echo "== starting social_service"
  compose start social_service >/dev/null 2>&1
  for _ in $(seq 1 45); do
    [ "$(compose ps --format '{{.Health}}' social_service 2>/dev/null)" = "healthy" ] && break
    sleep 2
  done
  [ "$(compose ps --format '{{.Health}}' social_service 2>/dev/null)" = "healthy" ]; check "social_service healthy again" $?
  # the dispatcher backs off exponentially (capped), so allow up to ~60 s for the retry
  delivered=""
  for _ in $(seq 1 60); do
    delivered="$(sql_game "select count(*) from outbox_event where payload->>'attempt_id' = '$drill_id' and delivered_at is not null")"
    [ "$delivered" = "1" ] && break
    sleep 1
  done
  [ "$delivered" = "1" ]; check "outbox event delivered after social_service came back" $?
  wait_json "/profiles/$nick_c" "" ".stats.races_total == $((races_before + 1))"
  jq -e ".stats.races_total == $((races_before + 1)) and .stats.practice_played == $((practice_before + 1))" <<<"$last_body" >/dev/null
  check "the race is counted exactly once (races_total $races_before -> $(jq -r .stats.races_total <<<"$last_body"))" $?
  # force a duplicate delivery of the same event: social_service must ignore it (processed_event keyed by event_id)
  sql_game "update outbox_event set delivered_at = null, next_attempt_at = now() where payload->>'attempt_id' = '$drill_id'" >/dev/null
  for _ in $(seq 1 20); do
    [ "$(sql_game "select count(*) from outbox_event where payload->>'attempt_id' = '$drill_id' and delivered_at is not null")" = "1" ] && break
    sleep 1
  done
  api GET "/profiles/$nick_c"
  jq -e ".stats.races_total == $((races_before + 1))" <<<"$last_body" >/dev/null; check "re-delivering the same event does not double count (races_total $(jq -r .stats.races_total <<<"$last_body"))" $?
  [ "$(sql_social "select count(*) from race_result where attempt_id = '$drill_id'")" = "1" ]; check "social_db holds exactly one race_result for the drill attempt" $?
fi

# ---------------------------------------------------------------- replays (public, spoiler-guarded)
echo "== replays"
api GET "/replays/$attempt_id" "$token_a"
expect_status "own replay of today's daily ($nick_a)" 200
replay="$last_body"
jq -e --arg n "$nick_a" '.player.nickname == $n and .status == "won" and .mode == "daily"' <<<"$replay" >/dev/null; check "replay names the player and the status ($(jq -c '{player: .player.nickname, status, hops, elapsed_ms}' <<<"$replay"))" $?
[ "$(jq -c '[.challenge.start.title] + [.steps[].to_title]' <<<"$replay")" = "$(jq -c '[.route[].title]' <<<"$result")" ]
check "replay steps match the result route ($(jq -r '[.steps[].to_title] | join(" -> ")' <<<"$replay"))" $?
jq -e '[.steps[].offset_ms] as $o | ($o | length) > 0 and ($o == ($o | sort)) and ($o | all(. >= 0)) and ($o[-1] <= (.elapsed_ms + 1000))' <<<"$replay" >/dev/null
check "step offsets are increasing from the start ($(jq -c '[.steps[].offset_ms]' <<<"$replay"))" $?
api GET "/replays/$attempt_id/article?title=$(jq -rn --arg t "${route[0]}" '$t | @uri')" "$token_a"
expect_status "replay article for a route title (${route[0]})" 200
jq -e '(.html | length) > 1000 and (.html | test("<script") | not) and .license == "CC BY-SA 4.0"' <<<"$last_body" >/dev/null; check "replay article is the sanitised pinned article (revision $(jq -r .revision_id <<<"$last_body"))" $?
api GET "/replays/$attempt_id/article?title=$(jq -rn --arg t "$start_title" '$t | @uri')" "$token_a"
expect_status "replay article for the start title ($start_title)" 200
api GET "/replays/$attempt_id/article?title=$(jq -rn --arg t "$not_linked" '$t | @uri')" "$token_a"
expect_status "replay article for a title outside the route ($not_linked)" 404
api GET "/replays/$attempt_id/article" "$token_a"
expect_status "replay article without a title" 400

api GET "/leaderboard?challenge_id=$challenge_id&limit=100"
jq -e --arg n "$nick_a" --arg id "$attempt_id" '[.items[] | select(.nickname == $n and .attempt_id == $id)] | length == 1' <<<"$last_body" >/dev/null
check "daily leaderboard rows carry attempt_id (replay entry point)" $?
api GET /leaderboards/today_finishers
jq -e --arg n "$nick_a" --arg id "$attempt_id" '[.items[] | select(.player.nickname == $n and .attempt_id == $id)] | length == 1' <<<"$last_body" >/dev/null
check "today's finishers rows carry attempt_id" $?

api GET "/replays/$attempt_id"
expect_status "anonymous viewer: today's daily replay is locked" 403
[[ "$(jq -r .message <<<"$last_body")" == *"Finish today's daily"* ]]; check "403 explains the spoiler rule: $(jq -r .message <<<"$last_body")" $?
api GET "/replays/$attempt_id" "not.a.jwt"
expect_status "forged token is treated as anonymous (not 401)" 403
api GET "/replays/$attempt_id" "$token_b"
expect_status "$nick_b has not played today's daily: replay locked" 403
api GET "/replays/$attempt_id/article?title=$(jq -rn --arg t "$start_title" '$t | @uri')" "$token_b"
expect_status "$nick_b: replay article locked too" 403
api GET "/replays/$attempt_id" "$token_c"
expect_status "$nick_c finished (abandoned) today's daily: replay unlocked" 200
api GET "/replays/$abandon_id" "$token_a"
expect_status "abandoned attempts are replayable ($nick_c's daily, watched by $nick_a)" 200
jq -e '.status == "abandoned" and .score == 0 and (.steps | length) == 0' <<<"$last_body" >/dev/null; check "abandoned replay: status abandoned, score 0, no steps" $?

api POST /attempts "$token_b" '{"mode":"daily"}'
expect_status "$nick_b starts today's daily" 201
b_daily_id="$(jq -r .attempt_id <<<"$last_body")"
api GET "/replays/$attempt_id" "$token_b"
expect_status "$nick_b's own daily still running: replay still locked" 403
api GET "/replays/$b_daily_id" "$token_b"
expect_status "a running attempt has no replay yet (owner)" 404
api POST "/attempts/$b_daily_id/abandon" "$token_b"
expect_status "$nick_b finishes (abandons) today's daily" 200
api GET "/replays/$attempt_id" "$token_b"
expect_status "$nick_b after finishing: $nick_a's replay unlocked" 200

api GET "/attempts/$practice_id" "$token_b"
if [ "$(jq -r .status <<<"$last_body")" = "active" ]; then
  api GET "/replays/$practice_id"
  expect_status "running practice attempt has no replay yet" 404
  api POST "/attempts/$practice_id/abandon" "$token_b"
fi
api GET "/replays/$practice_id"
expect_status "practice replays are public (anonymous, $nick_b's practice)" 200
[ "$(jq -r .mode <<<"$last_body")" = "practice" ]; check "practice replay mode is practice" $?

past_daily="$(sql_game "select a.attempt_id from attempt a join challenge c using (challenge_id) where a.mode = 'daily' and a.status <> 'active' and c.utc_date < (now() at time zone 'utc')::date order by a.started_at desc limit 1")"
if [ -n "$past_daily" ]; then
  api GET "/replays/$past_daily"
  expect_status "past daily replays are public (anonymous)" 200
  past_title="$(jq -r '.steps[0].to_title // .challenge.start.title' <<<"$last_body")"
  api GET "/replays/$past_daily/article?title=$(jq -rn --arg t "$past_title" '$t | @uri')"
  expect_status "past daily replay article ($past_title), anonymous" 200
else
  warn "no finished daily from a previous day in game_db: past-daily replay check skipped"
fi
api GET "/replays/$(new_uuid)"
expect_status "unknown attempt id" 404
api GET "/replays/not-a-uuid"
expect_status "malformed attempt id" 400

echo
echo "== $pass_count passed, $fail_count failed, $warn_count warnings"
[ "$fail_count" -eq 0 ]
