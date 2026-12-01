#!/bin/bash
# End-to-end test of the compulsory setup steps against the real database. Needs the app running
# and .env.local set. Usage:
#   BASE_URL=http://localhost:3000 bash scripts/e2e/setup.sh
#   node --env-file=.env.local scripts/e2e/cleanup-test-data.mjs     (removes the test users and stores)
B=${BASE_URL:-http://localhost:3000}
O="origin: $B"; J="content-type: application/json"
D=$(cygpath -m "$(mktemp -d)" 2>/dev/null || mktemp -d); A=$D/a.txt; Bc=$D/b.txt
FAILS=0; PASSES=0
ok(){ if [ "$2" = "$3" ]; then PASSES=$((PASSES+1)); echo "  PASS  $1 ($3)"; else FAILS=$((FAILS+1)); echo "  FAIL  $1: expected $2 got $3"; fi; }
has(){ if echo "$3" | grep -qi -- "$2"; then PASSES=$((PASSES+1)); echo "  PASS  $1"; else FAILS=$((FAILS+1)); echo "  FAIL  $1 (missing: $2)"; fi; }
code(){ curl -s --max-time 120 -o /dev/null -w '%{http_code}' "$@"; }
get(){ curl -s --max-time 120 "$@"; }
# A page that redirects answers 307, or (once streaming has started) 200 carrying the redirect.
sent(){ local out; out=$(curl -s --max-time 120 -b "$1" -D - "$B$2" | tr -d '\r'); if echo "$out" | grep -qE "^location: /setup|NEXT_REDIRECT;replace;/setup|url=/setup"; then echo setup; else echo page; fi; }
field(){ echo "$1" | grep -oE "\"$2\":\"[^\"]*\"" | head -1 | cut -d'"' -f4; }
W=$(node -e 'import("viem/accounts").then(a=>console.log(a.privateKeyToAccount(a.generatePrivateKey()).address))')

echo "== two new sellers"
for u in a b; do curl -s -c $D/$u.txt -o /dev/null -X POST -H "$J" -H "$O" -d "{\"name\":\"Seller $u\",\"email\":\"lm-prod-$u@example.com\",\"password\":\"test-password-123\"}" $B/api/auth/sign-up/email; done
ok "A business" 201 $(code -b $A -X POST -H "$J" -d '{"name":"Store Test A"}' $B/api/businesses)
ok "B business" 201 $(code -b $Bc -X POST -H "$J" -d '{"name":"Store Test B"}' $B/api/businesses)

echo "== locked until done"
for p in /overview /orders /domain; do ok "$p sends to setup" setup $(sent $A $p); done
for p in /setup /products /store /store/design; do ok "$p stays open" page $(sent $A $p); done
S=$(get -b $A $B/setup)
has "shows progress" "0<!-- --> of <!-- -->4<!-- --> done\|0 of 4 done" "$S"
has "later steps are locked" "Finish the step before this one first" "$S"

echo "== store address"
addr(){ code -b "$1" -X PATCH -H "$J" -d "{\"address\":\"$2\"}" $B/api/store/address; }
ok "signed out refused" 401 $(code -X PATCH -H "$J" -d '{"address":"anything"}' $B/api/store/address)
ok "bad address refused" 400 $(addr $A "a b")
ok "someone else's address refused" 409 $(addr $A store-test-b)
ok "new address saved" 200 $(addr $A prod-test-a)
ok "new link works for the owner" 200 $(code -b $A $B/s/prod-test-a)
ok "old link is gone" 404 $(code $B/s/store-test-a)

echo "== finishing the steps"
get -b $A -o /dev/null -X POST -H "$J" -d '{"name":"Ankara dress","price":"15000","quantity":3,"status":"published"}' $B/api/products
ok "still locked after a product" setup $(sent $A /overview)
ok "opens the store" 200 $(code -b $A -X PATCH -H "$J" -d '{"status":"live"}' $B/api/store)
ok "still locked without payment" setup $(sent $A /overview)
ok "adds wallet" 200 $(code -b $A -X PATCH -H "$J" -d "{\"address\":\"$W\"}" $B/api/store/payout)
ok "dashboard opens" page $(sent $A /overview)
ok "domain opens" page $(sent $A /domain)
ok "orders open" page $(sent $A /orders)
has "setup shows complete" "Your store is set up" "$(get -b $A $B/setup)"
ok "B is still locked" setup $(sent $Bc /overview)

echo "== it stays open afterwards"
get -b $A -o /dev/null -X PATCH -H "$J" -d '{"status":"draft"}' $B/api/store
get -b $A -o /dev/null -X PATCH -H "$J" -d '{"address":null}' $B/api/store/payout
ok "closing the store doesn't lock it again" page $(sent $A /overview)

echo "== orders are never hidden"
get -b $Bc -o /dev/null -X POST -H "$J" -d '{"name":"B item","price":"900","quantity":4,"status":"published"}' $B/api/products
get -b $Bc -o /dev/null -X PATCH -H "$J" -d '{"status":"live"}' $B/api/store
PB=$(field "$(get -X POST -H "$J" -d '{"ids":[]}' $B/api/s/store-test-b/cart)" id)
PB=$(get -b $Bc $B/api/products | grep -oE '"id":"[0-9a-f-]{36}"' | head -1 | cut -d'"' -f4)
ok "B gets an order" 201 $(code -X POST -H "$J" -H "x-forwarded-for: 10.7.0.1" -d "{\"customerName\":\"Ada\",\"customerPhone\":\"08031234567\",\"deliveryAddress\":\"12 Test Street\",\"items\":[{\"productId\":\"$PB\",\"quantity\":1}]}" $B/api/s/store-test-b/orders)
ok "B sees orders while unfinished" page $(sent $Bc /orders)
ok "B's overview still locked" setup $(sent $Bc /overview)

echo; echo "PASSED: $PASSES   FAILURES: $FAILS"
[ $FAILS -eq 0 ]
