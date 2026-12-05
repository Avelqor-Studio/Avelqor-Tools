#!/usr/bin/env bash
# Post-deploy header check. Run by hand after a deploy, never in CI:
#   pnpm check:headers
# It requests the production domain and the pages.dev production URL and prints one line per
# check; any failure makes the exit status non-zero. Before launch the production checks fail
# because tools.avelqor.com is not attached yet; after launch every check passes.
#
# HOSTS="https://<preview>.avelqor-tools.pages.dev" pnpm check:headers checks another deploy (a
# preview is a pages.dev host, so it expects noindex). CURL_OPTS="-k" accepts a self-signed
# certificate when pointed at a local `wrangler pages dev --local-protocol https`.
set -u

PRODUCTION="https://tools.avelqor.com"
PAGES_DEV="https://avelqor-tools.pages.dev"
HOSTS="${HOSTS:-$PRODUCTION $PAGES_DEV}"
CURL_OPTS="${CURL_OPTS:-}"

# The font path comes from the generated config, so a font change needs no edit here.
FONT="$(grep -o '/fonts/[^"]*\.woff2' "$(dirname "$0")/../src/config/fonts.ts" | head -n 1)"
IMMUTABLE="public, max-age=31536000, immutable"
PAGES=("/" "/exif-remover/" "/licenses/")
SCANNER=("/qr-code-scanner/" "/ar/qr-code-scanner/")

failures=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failures=$((failures + 1)); }

# Response headers of a GET, names lower-cased, CR removed; empty on a connection error.
headers() {
  # shellcheck disable=SC2086
  curl -sS -o /dev/null -D - --max-time 20 $CURL_OPTS "$1" 2>/dev/null |
    tr -d '\r' | sed -E 's/^([^:]+):/\L\1:/'
}

# The value of one header (lower-case name) in a header block.
value() { printf '%s\n' "$1" | sed -n "s/^$2: //p" | head -n 1; }

expect_equal() { # label actual expected
  if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (got: ${2:-<none>})"; fi
}
expect_contains() { # label actual needle
  case "$2" in *"$3"*) pass "$1" ;; *) fail "$1 (got: ${2:-<none>})" ;; esac
}
expect_absent() { # label actual needle
  case "$2" in *"$3"*) fail "$1 (got: $2)" ;; *) pass "$1" ;; esac
}

for host in $HOSTS; do
  case "$host" in *.pages.dev) robots="noindex" ;; *) robots="" ;; esac

  for path in "${PAGES[@]}"; do
    url="$host$path"
    block="$(headers "$url")"
    if [ -z "$block" ]; then fail "$url responds"; continue; fi
    expect_contains "$url status 200" "$(printf '%s\n' "$block" | head -n 1)" " 200"
    expect_equal "$url X-Robots-Tag" "$(value "$block" x-robots-tag)" "$robots"
    csp="$(value "$block" content-security-policy)"
    expect_contains "$url CSP enforced, default-src 'self'" "$csp" "default-src 'self'"
    expect_contains "$url CSP frame-ancestors 'none'" "$csp" "frame-ancestors 'none'"
    expect_contains "$url CSP form-action 'self'" "$csp" "form-action 'self'"
    expect_absent "$url CSP without 'unsafe-inline'" "$csp" "'unsafe-inline'"
    expect_absent "$url CSP without 'unsafe-eval'" "$csp" "'unsafe-eval'"
    expect_equal "$url no Report-Only CSP" "$(value "$block" content-security-policy-report-only)" ""
    expect_equal "$url X-Content-Type-Options" "$(value "$block" x-content-type-options)" "nosniff"
    expect_equal "$url Referrer-Policy" "$(value "$block" referrer-policy)" \
      "strict-origin-when-cross-origin"
    expect_equal "$url X-Frame-Options" "$(value "$block" x-frame-options)" "DENY"
    expect_contains "$url Permissions-Policy camera=()" "$(value "$block" permissions-policy)" \
      "camera=()"
    expect_equal "$url no COOP" "$(value "$block" cross-origin-opener-policy)" ""
    expect_equal "$url no COEP" "$(value "$block" cross-origin-embedder-policy)" ""
  done

  for path in "${SCANNER[@]}"; do
    url="$host$path"
    expect_contains "$url Permissions-Policy camera=(self)" \
      "$(value "$(headers "$url")" permissions-policy)" "camera=(self)"
  done

  url="$host$FONT"
  block="$(headers "$url")"
  expect_contains "$url status 200" "$(printf '%s\n' "$block" | head -n 1)" " 200"
  expect_equal "$url Cache-Control" "$(value "$block" cache-control)" "$IMMUTABLE"
done

if [ "$failures" -gt 0 ]; then
  printf '%d check(s) failed\n' "$failures"
  exit 1
fi
printf 'All checks passed\n'
