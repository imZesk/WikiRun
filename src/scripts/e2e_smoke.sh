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
#   NICK_PREFIX=th ./scripts/e2e_smoke.sh        # prefix of the throwaway accounts (default e2e)
#   KEEP_USERS=1 ./scripts/e2e_smoke.sh          # keep this run's accounts (deleted at the end by default)
#   E2E_ARENA_BOT_THINK_SCALE=0.15 ./scripts/e2e_smoke.sh  # recreate game_service so WikiBot thinks faster during the run
# Requires: bash, curl, jq, python3 and docker compose.
#
# Note: each user gets ONE daily attempt per UTC day, so every run registers fresh users.
# Wikimedia throttles uncached anonymous requests, so the daily route is played first
# (before practice generation spends the request budget).

set -uo pipefail

base_url="${BASE_URL:-http://localhost:8080/api}"
with_outage="${WITH_OUTAGE:-1}"
with_outbox_drill="${WITH_OUTBOX_DRILL:-1}"
nick_prefix="${NICK_PREFIX:-e2e}"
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

move_patiently() { # move_patiently <attempt_id> <token> <to_title> <expected_version>: retries Wikimedia throttling (503, nothing applied)
  local request_id
  request_id="$(new_uuid)"
  for _ in 1 2 3 4 5 6 7 8; do
    api POST "/attempts/$1/moves" "$2" "$(move_body "$3" "$request_id" "$4")"
    [ "$last_status" = "503" ] || return 0
    yellow "      (503: Wikipedia throttled an uncached article, retrying the same request_id in 20s)"
    sleep 20
  done
}

click_then_abandon() { # click_then_abandon <attempt_id> <token> <who>: one real click, then give up (unlocks today's replays)
  api GET "/attempts/$1/article" "$2"
  local link
  link="$(html_link_targets <<<"$last_body" | head -1)"
  move_patiently "$1" "$2" "$link" 0
  expect_status "$3 clicks '$link' first" 200
  if [ "$(jq -r .status <<<"$last_body")" = "active" ]; then
    api POST "/attempts/$1/abandon" "$2"
    expect_status "$3 then abandons" 200
  fi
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
nick_a="${nick_prefix}_a_${suffix:0:12}"
nick_b="${nick_prefix}_b_${suffix:0:12}"
nick_c="${nick_prefix}_c_${suffix:0:12}"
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
api POST /auth/register "" "$(register_body "${nick_prefix}_x_${suffix:0:12}" ES)"
expect_status "ES without region_code" 400
api POST /auth/register "" "$(register_body "${nick_prefix}_x_${suffix:0:12}" FR ES-AN)"
expect_status "FR with a region_code" 400
api POST /auth/register "" "$(register_body "${nick_prefix}_x_${suffix:0:12}" ES ES-ZZ)"
expect_status "ES with an unknown region (ES-ZZ)" 400
api POST /auth/register "" "$(register_body "${nick_prefix}_x_${suffix:0:12}" ZZ)"
expect_status "unknown country code (ZZ)" 400
api POST /auth/register "" "$(register_body "${nick_prefix}_x_${suffix:0:12}" null)"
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

# ---------------------------------------------------------------- themed dailies
echo "== themed dailies"
theme_list='["general","video_games","pop_culture","science_nature","history_geography"]'
api GET /themes
expect_status "GET /themes" 200
[ "$(jq -c '[.items[].theme]' <<<"$last_body")" = "$theme_list" ]; check "themes in catalog order: $(jq -r '[.items[].label] | join(", ")' <<<"$last_body")" $?
jq -e '.items | all(.description | length > 0)' <<<"$last_body" >/dev/null; check "every theme has a description" $?
api GET /challenges/today/all
expect_status "GET /challenges/today/all (anonymous)" 200
today_all="$last_body"
[ "$(jq -c '[.items[].theme]' <<<"$today_all")" = "$theme_list" ] && [ "$(jq -r .utc_date <<<"$today_all")" = "$utc_date" ]
check "today/all has the 5 themed dailies of $utc_date" $?
while IFS= read -r line; do echo "      $line"; done < <(jq -r '.items[] | "\(.theme_label): \(.start.title) -> \(.target.title) (\(.shortest_hops) hops, \(.finishers_count) finishers)"' <<<"$today_all")
jq -e 'all(.items[]; .my_status == null and .my_attempt_id == null and .already_played == false and .duration_s == 300 and (.start.title | length) > 0 and (.target.title | length) > 0 and (.finishers_count | type) == "number")' <<<"$today_all" >/dev/null
check "anonymous today/all: no status, start/target cards, finishers_count" $?
[ "$(jq '[.items[].challenge_id] | unique | length' <<<"$today_all")" = "5" ]; check "the 5 themed dailies are 5 different challenges" $?
[ "$(jq -r '.items[0].challenge_id' <<<"$today_all")" = "$challenge_id" ]; check "the general item is GET /challenges/today" $?
api GET /challenges/today/all "$token_a"
jq -e --arg id "$attempt_id" '.items[0] | .my_status == "won" and .my_attempt_id == $id and .already_played == true' <<<"$last_body" >/dev/null
check "$nick_a's today/all: general won ($attempt_id)" $?
jq -e '[.items[1:][] | .my_status == null and .already_played == false] | all' <<<"$last_body" >/dev/null; check "$nick_a's other themes are not played yet" $?
api GET "/challenges/today?theme=video_games" "$token_a"
expect_status "GET /challenges/today?theme=video_games" 200
games_today="$last_body"
games_challenge_id="$(jq -r .challenge_id <<<"$games_today")"
jq -e '.theme == "video_games" and .theme_label == "Video games" and .already_played == false' <<<"$games_today" >/dev/null; check "video games daily: theme, label, not played" $?
[ "$games_challenge_id" = "$(jq -r '.items[1].challenge_id' <<<"$today_all")" ]; check "today?theme=video_games matches today/all" $?
api GET "/challenges/today?theme=cooking"
expect_status "unknown theme" 400

api POST /attempts "$token_a" '{"mode":"daily","theme":"video_games"}'
expect_status "$nick_a starts the video games daily (second theme the same day)" 201
games_attempt_id="$(jq -r .attempt_id <<<"$last_body")"
games_version="$(jq -r .version <<<"$last_body")"
jq -e '.theme == "video_games" and .theme_label == "Video games" and .mode == "daily"' <<<"$last_body" >/dev/null; check "attempt state carries theme video_games" $?
api POST /attempts "$token_a" '{"mode":"daily","theme":"video_games"}'
expect_status "replaying the same theme the same day" 409
api POST /attempts "$token_a" '{"mode":"daily","theme":"cooking"}'
expect_status "daily with an unknown theme" 400
games_oracle="$(sql_game "select shortest_path::text from challenge where challenge_id = '$games_challenge_id'")"
echo "      video games oracle: $(jq -r 'join(" -> ")' <<<"$games_oracle")"
games_state=""
while IFS= read -r title; do
  move_patiently "$games_attempt_id" "$token_a" "$title" "$games_version"
  expect_status "video games move -> $title" 200
  games_state="$last_body"
  games_version="$(jq -r .version <<<"$games_state")"
done < <(jq -r '.[1:][]' <<<"$games_oracle")
[ "$(jq -r .status <<<"$games_state")" = "won" ]; check "video games daily won" $?
api GET "/attempts/$games_attempt_id/result" "$token_a"
jq -e '.theme == "video_games" and .theme_label == "Video games" and .status == "won"' <<<"$last_body" >/dev/null; check "result carries theme video_games" $?
api GET /challenges/today/all "$token_a"
jq -e --arg g "$games_attempt_id" '.items[1] | .my_status == "won" and .my_attempt_id == $g and .finishers_count >= 1' <<<"$last_body" >/dev/null
check "today/all: video games won by $nick_a, finishers_count $(jq -r '.items[1].finishers_count' <<<"$last_body")" $?
api GET "/leaderboard?theme=video_games&limit=100"
expect_status "GET /leaderboard?theme=video_games" 200
jq -e --arg c "$games_challenge_id" --arg n "$nick_a" --arg g "$games_attempt_id" '.challenge_id == $c and .theme == "video_games" and ([.items[] | select(.nickname == $n and .attempt_id == $g)] | length == 1)' <<<"$last_body" >/dev/null
check "video games leaderboard lists $nick_a's themed attempt" $?
api GET "/leaderboard?theme=pop_culture&limit=100"
jq -e --arg n "$nick_a" '.theme == "pop_culture" and ([.items[].nickname] | index($n) == null)' <<<"$last_body" >/dev/null; check "pop culture leaderboard does not list $nick_a" $?
api GET "/leaderboard?theme=x"
expect_status "leaderboard with an unknown theme" 400
api GET /users/me/attempts "$token_a"
jq -e --arg g "$games_attempt_id" --arg id "$attempt_id" '([.items[] | select(.attempt_id == $g and .theme == "video_games" and .theme_label == "Video games")] | length == 1) and ([.items[] | select(.attempt_id == $id and .theme == "general")] | length == 1)' <<<"$last_body" >/dev/null
check "history items carry the theme (general + video_games)" $?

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
# two dailies today (general + video games): both count as dailies, the UTC day counts once for the streak
wait_json "/profiles/$nick_a" "" '.stats.races_total == 2 and .stats.wins_total == 2 and .stats.daily_won == 2'
profile_a="$last_body"
echo "      $nick_a stats: $(jq -c '.stats | {races_total, daily_completed, daily_won, wins_total, current_daily_streak, xp, level}' <<<"$profile_a")"
jq -e '.stats.races_total == 2 and .stats.daily_won == 2 and .stats.daily_completed == 2 and .stats.wins_total == 2' <<<"$profile_a" >/dev/null
check "social stats: two themed dailies won (races_total 2, daily_completed 2, daily_won 2)" $?
jq -e '.stats.current_daily_streak == 1 and .stats.longest_daily_streak == 1' <<<"$profile_a" >/dev/null
check "daily streak is 1 (two themes on one UTC day count once)" $?
xp_after_win="$(jq -r .xp <<<"$profile_a")"
[ "$xp_after_win" -gt 0 ]; check "xp > 0 after the daily win (xp=$xp_after_win, level $(jq -r .level <<<"$profile_a"))" $?
jq -e '.country.code == "FR" and (.country.flag_url | test("/flags/countries/4x3/fr.svg")) and .region == null' <<<"$profile_a" >/dev/null
check "$nick_a profile: country FR with flag_url, no region" $?
jq -e '[.medals[].medal_id] | index("country_fr") != null' <<<"$profile_a" >/dev/null; check "$nick_a medals include the French flag (country_fr)" $?

api GET "/profiles/$nick_a/achievements"
expect_status "GET /profiles/$nick_a/achievements" 200
jq -e '[.items[] | select(.unlocked) | .achievement_id] as $u | ($u | index("first_daily")) != null and ($u | index("first_win")) != null' <<<"$last_body" >/dev/null
check "achievements first_daily + first_win unlocked ($(jq -r '[.items[] | select(.unlocked) | .achievement_id] | join(", ")' <<<"$last_body"))" $?
jq -e '[.items[] | select(.unlocked) | .achievement_id] | index("player_one") != null' <<<"$last_body" >/dev/null; check "player_one unlocked (won the video games daily)" $?
jq -e '.items[] | select(.achievement_id == "theme_explorer") | .progress == 2 and .target == 5 and (.unlocked | not)' <<<"$last_body" >/dev/null
check "theme_explorer progress 2/5" $?
for medal in theme_explorer full_house player_one pop_quiz; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$origin$(jq -r --arg m "$medal" '.items[] | select(.achievement_id == $m) | .icon_url' <<<"$last_body")")"
  [ "$code" = "200" ]; check "medal asset of $medal is served ($code)" $?
done

api GET "/me/rewards/$attempt_id" "$token_a"
expect_status "GET /me/rewards/{attempt_id} (result page rewards)" 200
[ "$(jq -r .xp_gained <<<"$last_body")" -gt 0 ]; check "rewards: xp_gained $(jq -r .xp_gained <<<"$last_body"), achievements $(jq -c '[.achievements_unlocked[]? | (.achievement_id // .id)]' <<<"$last_body")" $?

api GET "/profiles/$nick_a/attempts"
expect_status "GET /profiles/$nick_a/attempts" 200
jq -e --arg id "$attempt_id" '[.items[] | select(.attempt_id == $id and .route_titles == null and .route_hidden == true)] | length == 1' <<<"$last_body" >/dev/null
check "today's daily route is hidden in public recent races" $?
jq -e --arg g "$games_attempt_id" '[.items[] | select(.attempt_id == $g and .theme == "video_games" and .theme_label == "Video games")] | length == 1' <<<"$last_body" >/dev/null
check "public recent races carry the theme" $?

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
api GET "/players?query=${nick_prefix}_&country_code=FR&page_size=50"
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
jq -e '.theme == "general" and all(.items[]; .theme == "general")' <<<"$last_body" >/dev/null; check "default finishers are the general daily's" $?
api GET "/leaderboards/today_finishers?theme=video_games"
expect_status "GET /leaderboards/today_finishers?theme=video_games" 200
jq -e --arg a "$nick_a" --arg c "$nick_c" --arg g "$games_attempt_id" '.theme == "video_games" and .theme_label == "Video games" and ([.items[] | select(.player.nickname == $a and .attempt_id == $g and .theme == "video_games")] | length == 1) and ([.items[].player.nickname] | index($c) == null)' <<<"$last_body" >/dev/null
check "video games finishers: $nick_a with the themed attempt_id; $(jq -r .total <<<"$last_body") finishers" $?
api GET "/leaderboards/today_finishers?theme=cooking"
expect_status "today_finishers with an unknown theme" 400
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
expect_status "$nick_c abandoned today's daily with 0 moves: replay stays locked (no peeking)" 403
api GET "/replays/$games_attempt_id" "$token_c"
expect_status "$nick_c finished the general daily but not the video games one: video games replay locked (per theme)" 403
[[ "$(jq -r .message <<<"$last_body")" == *"Video games"* ]]; check "the 403 names the theme: $(jq -r .message <<<"$last_body")" $?
api GET "/replays/$games_attempt_id" "$token_a"
jq -e '.theme == "video_games" and .theme_label == "Video games"' <<<"$last_body" >/dev/null; check "own video games replay carries the theme" $?
api POST /attempts "$token_c" '{"mode":"daily","theme":"video_games"}'
expect_status "$nick_c starts the video games daily" 201
c_games_id="$(jq -r .attempt_id <<<"$last_body")"
click_then_abandon "$c_games_id" "$token_c" "$nick_c (video games daily)"
api GET "/replays/$games_attempt_id" "$token_c"
expect_status "$nick_c after finishing the video games daily (1 move): $nick_a's video games replay unlocked" 200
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
click_then_abandon "$b_daily_id" "$token_b" "$nick_b (today's daily)"
api GET "/replays/$attempt_id" "$token_b"
expect_status "$nick_b after finishing (1 move): $nick_a's replay unlocked" 200

api GET "/attempts/$practice_id" "$token_b"
if [ "$(jq -r .status <<<"$last_body")" = "active" ]; then
  api GET "/replays/$practice_id"
  expect_status "running practice attempt has no replay yet" 404
  api POST "/attempts/$practice_id/abandon" "$token_b"
fi
api GET "/replays/$practice_id"
expect_status "practice replays are public (anonymous, $nick_b's practice)" 200
[ "$(jq -r .mode <<<"$last_body")" = "practice" ]; check "practice replay mode is practice" $?

api POST /attempts "$token_b" '{"mode":"practice","theme":"pop_culture"}'
expect_status "themed practice race (pop culture)" 201
jq -e '.mode == "practice" and .theme == "pop_culture" and .theme_label == "Pop culture"' <<<"$last_body" >/dev/null
check "themed practice: $(jq -r '.challenge.start.title + " -> " + .challenge.target.title' <<<"$last_body")" $?
themed_practice_id="$(jq -r .attempt_id <<<"$last_body")"
api POST "/attempts/$themed_practice_id/hint" "$token_b" '{}'
expect_status "hints allowed in a themed practice race" 200
api POST "/attempts/$themed_practice_id/abandon" "$token_b"
expect_status "abandon the themed practice race" 200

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

# ---------------------------------------------------------------- arena (1v1 ranked + WikiBot)
# Two throwaway users queue and get paired; B follows the stored short route and wins, A clicks once.
# Then C plays WikiBot (the AI) for a few clicks and forfeits. WikiBot's think time comes from game_service's
# ARENA_BOT_THINK_SCALE; set E2E_ARENA_BOT_THINK_SCALE (e.g. 0.15) to recreate game_service with it for this run.
echo "-- arena"
arena_scale="${E2E_ARENA_BOT_THINK_SCALE:-}"
if [ -n "$arena_scale" ]; then
  yellow "      (recreating game_service with ARENA_BOT_THINK_SCALE=$arena_scale)"
  (cd "$compose_dir" && ARENA_BOT_THINK_SCALE="$arena_scale" docker compose up -d --wait game_service >/dev/null 2>&1)
fi

api GET /arena/me "$token_a"
expect_status "GET /arena/me (fresh account)" 200
jq -e '.rank.rank_id == "unranked" and .rank.placement_left == 5 and .games == 0' <<<"$last_body" >/dev/null
check "fresh account: unranked, 5 placement matches left" $?
api GET /arena/queue
expect_status "queue needs a token" 401
api POST /arena/queue "$token_a" '{"theme":"cooking"}'
expect_status "unknown arena theme rejected" 400
api POST /arena/queue "$token_a" '{}'
expect_status "$nick_a joins the ranked queue" 200
[ "$(jq -r .status <<<"$last_body")" = "searching" ]; check "$nick_a is searching ($(jq -c . <<<"$last_body"))" $?
api POST /arena/queue "$token_b" '{"theme":null}'
expect_status "$nick_b joins the ranked queue" 200
duel_id="$(jq -r '.match_id // empty' <<<"$last_body")"
if [ -z "$duel_id" ]; then
  api GET /arena/queue "$token_b"
  duel_id="$(jq -r '.match_id // empty' <<<"$last_body")"
fi
[ -n "$duel_id" ]; check "$nick_a and $nick_b are paired (match $duel_id)" $?
api GET /arena/queue "$token_a"
[ "$(jq -r .match_id <<<"$last_body")" = "$duel_id" ]; check "$nick_a's queue poll returns the same match" $?

api GET "/arena/matches/$duel_id" "$token_a"
expect_status "match state for $nick_a" 200
duel_a_attempt="$(jq -r .my_attempt_id <<<"$last_body")"
jq -e '.kind == "human" and (.players | length) == 2 and .players[0].is_me and (.players[1].is_me | not) and .result == null' <<<"$last_body" >/dev/null
check "match: two human players, opponent marked, no result yet ($(jq -r '.start.title + " -> " + .target.title' <<<"$last_body"))" $?
api GET "/arena/matches/$duel_id" "$token_b"
duel_b_attempt="$(jq -r .my_attempt_id <<<"$last_body")"
api GET "/arena/matches/$duel_id" "$token_c"
expect_status "non-participants cannot open the match" 404

duel_route="$(sql_game "select c.shortest_path from arena_match m join challenge c using (challenge_id) where m.match_id = '$duel_id'")"
api GET "/attempts/$duel_b_attempt" "$token_b"
duel_status="$(jq -r .status <<<"$last_body")"
api POST "/attempts/$duel_b_attempt/moves" "$token_b" "$(move_body "$(jq -r '.[1]' <<<"$duel_route")" "$(new_uuid)" 0)"
if [ "$(jq -r .status <<<"$(sql_game "select json_build_object('status', status) from arena_match where match_id = '$duel_id'")")" = "countdown" ]; then
  expect_status "moves are rejected during the 5 s countdown" 409
else
  warn "match already live when probing the countdown (status $last_status)"
fi
api POST "/attempts/$duel_a_attempt/hint" "$token_a" '{}'
expect_status "no hints in ranked matches" 403
sleep 6
api GET "/attempts/$duel_a_attempt/article" "$token_a"
expect_status "$nick_a loads the duel start article" 200
first_link="$(html_link_targets <<<"$last_body" | head -1)"
move_patiently "$duel_a_attempt" "$token_a" "$first_link" 0
expect_status "$nick_a clicks '$first_link'" 200
version=0
for step in $(jq -r '.[1:] | .[] | @base64' <<<"$duel_route"); do
  title="$(base64 --decode <<<"$step")"
  move_patiently "$duel_b_attempt" "$token_b" "$title" "$version"
  expect_status "$nick_b clicks '$title'" 200
  version=$((version + 1))
done
[ "$(jq -r .status <<<"$last_body")" = "won" ]; check "$nick_b reached the target" $?
api GET "/arena/matches/$duel_id" "$token_b"
jq -e '.status == "finished" and .result.my_result == "win" and .result.reason == "arrived" and .result.winner_slot == 1 and (.result.routes | length) == 2' <<<"$last_body" >/dev/null
check "match finished: $nick_b wins by arrival (delta $(jq -r .result.my_delta <<<"$last_body"), $(jq -r '.result.my_rank_after.label' <<<"$last_body"))" $?
api GET "/arena/matches/$duel_id" "$token_a"
jq -e '.result.my_result == "loss" and .players[0].clicks == 1' <<<"$last_body" >/dev/null; check "$nick_a sees the loss and the full routes" $?
api POST "/attempts/$duel_a_attempt/moves" "$token_a" "$(move_body "$first_link" "$(new_uuid)" 1)"
expect_status "the loser's duel attempt is closed" 410
api GET "/arena/matches/$duel_id/replay" "$token_a"
expect_status "arena replay" 200
api GET "/arena/matches/$duel_id/replay"
expect_status "arena replays are public (anonymous)" 200
jq -e '(.players | length) == 2 and (.players[1].moves | length) >= 2 and (.players[0].moves[0].offset_ms >= 0)' <<<"$last_body" >/dev/null
check "replay has both lanes with offsets" $?
api GET "/arena/history?nickname=$nick_b"
expect_status "public arena history" 200
jq -e --arg m "$duel_id" --arg a "$nick_a" '.items[0].match_id == $m and .items[0].result == "win" and .items[0].opponent.nickname == $a' <<<"$last_body" >/dev/null
check "history row: win vs $nick_a" $?
api GET "/arena/players/$nick_b"
jq -e '.games == 1 and .wins == 1 and .rank.placement_left == 4 and .recent == ["win"]' <<<"$last_body" >/dev/null
check "public rank card: 1 game, 1 win, 4 placement matches left" $?
api GET /arena/leaderboard
expect_status "public arena leaderboard" 200
api GET /users/me/attempts "$token_b"
jq -e --arg id "$duel_b_attempt" '[.items[] | select(.attempt_id == $id)] | length == 0' <<<"$last_body" >/dev/null
check "duel attempts stay out of the race history" $?
wait_json "/profiles/$nick_b/activity" "" '[.items[] | select(.kind == "arena_won")] | length >= 1'
check "social: $nick_b's activity shows the ranked win" $?
wait_json "/profiles/$nick_b/achievements" "" '[.items[] | select(.achievement_id == "arena_opening_move" and .unlocked)] | length == 1'
check "social: 'Opening move' unlocked for $nick_b" $?
duel_streak_events="$(sql_game "select count(*) from outbox_event where event_type = 'attempt_finished' and payload->>'attempt_id' in ('$duel_a_attempt', '$duel_b_attempt')")"
[ "$duel_streak_events" = "0" ]; check "duel attempts never emit attempt_finished (streaks untouched)" $?

api POST /arena/queue "$token_c" '{"theme":"general"}'
expect_status "$nick_c joins the queue" 200
api POST /arena/queue/bot "$token_c" '{}'
expect_status "$nick_c plays WikiBot" 201
bot_match="$(jq -r .id <<<"$last_body")"
jq -e '.kind == "bot" and .theme == "general" and .players[1].kind == "bot" and .players[1].display_name == "WikiBot"' <<<"$last_body" >/dev/null
check "AI match, WikiBot labelled as bot ($(jq -r '.start.title + " -> " + .target.title' <<<"$last_body"))" $?
bot_clicks=0
for _ in $(seq 1 75); do
  api GET "/arena/matches/$bot_match" "$token_c"
  bot_clicks="$(jq -r '.players[1].clicks' <<<"$last_body")"
  [ "$(jq -r .status <<<"$last_body")" = "finished" ] && break
  [ "$bot_clicks" -ge 2 ] && break
  sleep 1
done
[ "$bot_clicks" -ge 1 ]; check "WikiBot clicked $bot_clicks link(s) (proximity $(jq -r '.players[1].proximity' <<<"$last_body"))" $?
api POST "/arena/matches/$bot_match/forfeit" "$token_c"
expect_status "$nick_c forfeits" 200
jq -e '.status == "finished" and (.result.my_result == "loss")' <<<"$last_body" >/dev/null
check "forfeit is a loss (reason $(jq -r .result.reason <<<"$last_body"))" $?
api GET "/arena/matches/$bot_match/replay" "$token_c"
jq -e '.players[1].moves | length >= 1 and all(.reason != null and .reason != "")' <<<"$last_body" >/dev/null
check "replay shows WikiBot's reasons: $(jq -r '[.players[1].moves[].reason] | join(" | ")' <<<"$last_body" | cut -c1-160)" $?
bot_sources="$(sql_game "select string_agg(source, ',' order by seq) from arena_bot_move where match_id = '$bot_match'")"
case "$bot_sources" in *llm*) check "WikiBot used DeepSeek for at least one click ($bot_sources)" 0 ;; *) warn "WikiBot used no LLM click this time ($bot_sources): fallback only" ;; esac
api GET /arena/me "$token_c"
jq -e '.games == 1 and .losses == 1' <<<"$last_body" >/dev/null; check "AI match counted for $nick_c" $?

# one unfinished match per user: five concurrent WikiBot starts by $nick_a create a single match
api GET /arena/me "$token_a"
a_games_before="$(jq -r .games <<<"$last_body")"
for i in 1 2 3 4 5; do
  curl -s --max-time 90 -o "$tmp_dir/bot_start_$i.json" -w '%{http_code}' -X POST "$base_url/arena/queue/bot" \
    -H 'Content-Type: application/json' -H "Authorization: Bearer $token_a" --data '{}' >"$tmp_dir/bot_start_$i.code" &
done
wait
bot_codes="$(for i in 1 2 3 4 5; do cat "$tmp_dir/bot_start_$i.code"; echo; done | sort | uniq -c | tr -s ' ' | tr '\n' ',')"
bot_ids="$(for i in 1 2 3 4 5; do jq -r '.id // empty' "$tmp_dir/bot_start_$i.json" 2>/dev/null; done | sort -u)"
open_for_a="$(sql_game "select count(*) from arena_match m join arena_match_player p using (match_id) join app_user u using (user_id) where u.nickname = '$nick_a' and m.status <> 'finished'")"
[ "$(wc -l <<<"$bot_ids" | tr -d ' ')" = "1" ] && [ -n "$bot_ids" ] && [ "$open_for_a" = "1" ]
check "5 concurrent WikiBot starts -> one match ($bot_ids; HTTP $bot_codes open matches $open_for_a)" $?
# a forfeit during the 5 s countdown is a no contest: unrated, nothing counted
api POST "/arena/matches/$bot_ids/forfeit" "$token_a"
expect_status "$nick_a forfeits during the countdown" 200
jq -e '.status == "finished" and .rated == false and .result.reason == "cancelled" and .result.my_delta == 0 and .result.rated == false' <<<"$last_body" >/dev/null
check "countdown forfeit is an unrated no contest (reason $(jq -r .result.reason <<<"$last_body"), delta $(jq -r .result.my_delta <<<"$last_body"))" $?
api GET /arena/me "$token_a"
[ "$(jq -r .games <<<"$last_body")" = "$a_games_before" ]; check "no contest not counted for $nick_a (games $a_games_before -> $(jq -r .games <<<"$last_body"))" $?
api GET "/arena/history?nickname=$nick_a"
jq -e --arg m "$bot_ids" '[.items[] | select(.match_id == $m)][0] | .rated == false and .reason == "cancelled" and .delta == 0' <<<"$last_body" >/dev/null
check "history marks the no contest as unrated" $?
if [ -n "$arena_scale" ]; then
  (cd "$compose_dir" && docker compose up -d --wait game_service >/dev/null 2>&1)
fi

# ---------------------------------------------------------------- cleanup
# remove this run's throwaway accounts so they never show up on the real leaderboards (KEEP_USERS=1 keeps them)
if [ "${KEEP_USERS:-0}" != "1" ]; then
  sleep 2  # let the outbox deliver the last events first
  run_like="${nick_prefix}\\_%${suffix:0:12}"
  sql_game "begin;
    create temp table gone as select user_id from app_user where nickname like '$run_like';
    create temp table gone_matches as select distinct match_id from arena_match_player where user_id in (select user_id from gone);
    create temp table gone_challenges as select challenge_id from arena_match where match_id in (select match_id from gone_matches);
    delete from outbox_event where event_type = 'arena_match_finished' and payload->>'match_id' in (select match_id::text from gone_matches);
    delete from arena_match where match_id in (select match_id from gone_matches);
    delete from arena_queue_entry where user_id in (select user_id from gone);
    delete from arena_rating where user_id in (select user_id from gone);
    delete from move where attempt_id in (select attempt_id from attempt where user_id in (select user_id from gone));
    delete from outbox_event where payload->>'user_id' in (select user_id::text from gone);
    delete from attempt where user_id in (select user_id from gone);
    delete from app_user where user_id in (select user_id from gone);
    delete from challenge where mode = 'duel' and challenge_id in (select challenge_id from gone_challenges);
    commit;" >/dev/null
  sql_social "begin;
    create temp table gone as select user_id from profile where nickname like '$run_like';
    delete from activity where user_id in (select user_id from gone);
    delete from user_achievement where user_id in (select user_id from gone);
    delete from user_mission_progress where user_id in (select user_id from gone);
    delete from daily_completion where user_id in (select user_id from gone);
    delete from race_result where user_id in (select user_id from gone);
    delete from arena_result where user_id in (select user_id from gone);
    delete from follow where follower_id in (select user_id from gone) or followee_id in (select user_id from gone);
    delete from user_stats where user_id in (select user_id from gone);
    delete from profile where user_id in (select user_id from gone);
    commit;" >/dev/null
  left_over="$(sql_game "select count(*) from app_user where nickname like '$run_like'")"
  [ "$left_over" = "0" ]
  check "throwaway accounts of this run removed" $?
fi

echo
echo "== $pass_count passed, $fail_count failed, $warn_count warnings"
[ "$fail_count" -eq 0 ]
