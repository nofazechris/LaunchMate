#!/bin/bash
# End-to-end test of online payment against the real database and Celo mainnet. Sends no money.
# Needs the app running and .env.local set. Usage:
#   BASE_URL=http://localhost:3000 bash scripts/e2e/payments.sh
#   node --env-file=.env.local scripts/e2e/cleanup-test-data.mjs     (removes the test users and stores)
B=${BASE_URL:-http://localhost:3000}
O="origin: $B"; J="content-type: application/json"
D=$(cygpath -m "$(mktemp -d)" 2>/dev/null || mktemp -d); A=$D/a.txt; Bc=$D/b.txt
FAILS=0; PASSES=0
ok(){ if [ "$2" = "$3" ]; then PASSES=$((PASSES+1)); echo "  PASS  $1 ($3)"; else FAILS=$((FAILS+1)); echo "  FAIL  $1: expected $2 got $3"; fi; }
has(){ if echo "$3" | grep -qi -- "$2"; then PASSES=$((PASSES+1)); echo "  PASS  $1"; else FAILS=$((FAILS+1)); echo "  FAIL  $1 (missing: $2) got: $(echo "$3" | head -c 300)"; fi; }
hasnt(){ if echo "$3" | grep -qi -- "$2"; then FAILS=$((FAILS+1)); echo "  FAIL  $1 (should not contain: $2)"; else PASSES=$((PASSES+1)); echo "  PASS  $1"; fi; }
code(){ curl -s --max-time 120 -o /dev/null -w '%{http_code}' "$@"; }
get(){ curl -s --max-time 120 "$@"; }
field(){ echo "$1" | grep -oE "\"$2\":\"[^\"]*\"" | head -1 | cut -d'"' -f4; }
ip(){ local n; n=$(cat "$D/ipn" 2>/dev/null || echo 0); n=$((n+1)); echo "$n" > "$D/ipn"; echo "x-forwarded-for: 10.8.$((n/250)).$((n%250+1))"; }
W1=$(node -e 'import("viem/accounts").then(a=>console.log(a.privateKeyToAccount(a.generatePrivateKey()).address))')
W2=$(node -e 'import("viem/accounts").then(a=>console.log(a.privateKeyToAccount(a.generatePrivateKey()).address))')
TAKER=$(node -e 'import("viem/accounts").then(a=>console.log(a.privateKeyToAccount(a.generatePrivateKey()).address))')

echo "== setup"
for u in a b; do f=$D/$u.txt; curl -s -c $f -o /dev/null -X POST -H "$J" -H "$O" -d "{\"name\":\"Seller $u\",\"email\":\"lm-prod-$u@example.com\",\"password\":\"test-password-123\"}" $B/api/auth/sign-up/email; done
ok "A business" 201 $(code -b $A -X POST -H "$J" -d '{"name":"Store Test A","description":"Test shop A"}' $B/api/businesses)
ok "B business" 201 $(code -b $Bc -X POST -H "$J" -d '{"name":"Store Test B"}' $B/api/businesses)
SA=store-test-a; SB=store-test-b
P=$(field "$(get -b $A -X POST -H "$J" -d '{"name":"Ankara dress","price":"15,000.50","quantity":9,"status":"published"}' $B/api/products)" id)
PB=$(field "$(get -b $Bc -X POST -H "$J" -d '{"name":"B item","price":"900","quantity":4,"status":"published"}' $B/api/products)" id)
ok "A opens" 200 $(code -b $A -X PATCH -H "$J" -d '{"status":"live"}' $B/api/store)
ok "B opens" 200 $(code -b $Bc -X PATCH -H "$J" -d '{"status":"live"}' $B/api/store)
order(){ field "$(get -X POST -H "$J" -H "$(ip)" -d "{\"customerName\":\"Test Buyer\",\"customerPhone\":\"08031234567\",\"deliveryAddress\":\"1 Test Street, Lagos\",\"items\":[{\"productId\":\"$2\",\"quantity\":1}]}" $B/api/s/$1/orders)" code; }
C1=$(order $SA $P); C2=$(order $SA $P); C3=$(order $SA $P); CB=$(order $SB $PB)
pay(){ echo "$B/api/s/$1/orders/$2/payment"; }

echo "== before a wallet is added"
ok "no payment offered" 409 $(code -X POST -H "$(ip)" $(pay $SA $C1))
hasnt "no pay panel" "Pay online now" "$(get $B/s/$SA/order/$C1)"

echo "== payout wallet"
setw(){ code -b "$1" -X PATCH -H "$J" -d "{\"address\":$2}" $B/api/store/payout; }
ok "signed out refused" 401 $(code -X PATCH -H "$J" -d "{\"address\":\"$W1\"}" $B/api/store/payout)
ok "short address refused" 400 $(setw $A '"0x1234"')
ok "token contract refused" 400 $(setw $A '"0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f"')
ok "zero address refused" 400 $(setw $A '"0x0000000000000000000000000000000000000000"')
ok "valid address saved" 200 $(setw $A "\"$W1\"")
has "pay panel appears" "Pay online now" "$(get $B/s/$SA/order/$C1)"
hasnt "B's order unaffected" "Pay online now" "$(get $B/s/$SB/order/$CB)"

echo "== start"
R1=$(get -X POST -H "$(ip)" $(pay $SA $C1))
has "amount is the order total in cNGN units" '"amountUnits":"15000500000"' "$R1"
has "paid to the seller's wallet" "\"payout\":\"$W1\"" "$R1"
has "attribution tag given" '"tag":"celo_' "$R1"
REF=$(field "$R1" reference)
ok "reference is 32 hex" 32 ${#REF}
ok "starting again keeps the reference" "$REF" "$(field "$(get -X POST -H "$(ip)" $(pay $SA $C1))" reference)"
setw $A "\"$W2\"" >/dev/null
R2=$(get -X POST -H "$(ip)" $(pay $SA $C1))
has "new wallet used after a change" "\"payout\":\"$W2\"" "$R2"
ok "unknown order" 404 $(code -X POST -H "$(ip)" $(pay $SA ZZZZZZZZ))
ok "A's order under B's address" 404 $(code -X POST -H "$(ip)" $(pay $SB $C1))
ok "bad order code" 404 $(code -X POST -H "$(ip)" $(pay $SA abc))

echo "== nothing false is accepted"
conf(){ get -X POST -H "$J" -H "$(ip)" -d "{\"txHash\":\"$2\"}" "$(pay $SA $1)/confirm"; }
ok "not a hash" 400 $(code -X POST -H "$J" -H "$(ip)" -d '{"txHash":"hello"}' "$(pay $SA $C1)/confirm")
has "unknown transaction stays pending" '"status":"pending"' "$(conf $C1 0x$(printf 'ab%.0s' {1..32}))"
REAL=0xb823d98603f9ff79550eac2f650828f972f9753e0b0b3a7a52d6c171e01edf61
has "someone else's real transfer is rejected" "made for this order" "$(conf $C1 $REAL)"
has "still awaiting" '"status":"awaiting"' "$(get -H "$(ip)" $(pay $SA $C1))"
has "conversion without a price is rejected" '"status":"rejected"' "$(get -X POST -H "$J" -H "$(ip)" -d "{\"txHash\":\"$REAL\"}" "$(pay $SA $C1)/conversion")"
ok "bad wallet for a quote" 400 $(code -X POST -H "$J" -H "$(ip)" -d '{"taker":"nope"}' "$(pay $SA $C1)/quote")
has "Textile asks the shopper to prove the wallet" '"kind":"needs_proof"' "$(get -X POST -H "$J" -H "$(ip)" -d "{\"taker\":\"$TAKER\"}" "$(pay $SA $C1)/quote")"
has "seller sees it is not received" "Nothing has been received yet" "$(get -b $A $B/orders)"

echo "== cancelled orders"
OID=$(get -b $A $B/orders | grep -oE "\\\\\"id\\\\\":\\\\\"[0-9a-f-]{36}\\\\\",\\\\\"code\\\\\":\\\\\"$C3" | head -1 | grep -oE '[0-9a-f-]{36}')
ok "seller cancels" 200 $(code -b $A -X PATCH -H "$J" -d '{"status":"cancelled"}' $B/api/orders/$OID)
ok "cancelled order can't be paid" 409 $(code -X POST -H "$(ip)" $(pay $SA $C3))

echo "== on-chain checks with a real mainnet transfer (test rows only)"
ok "pointed order 1 at it" 0 $(node --env-file=.env.local scripts/e2e/point-test-order-at-real-transfer.mjs $C1 >/dev/null 2>&1; echo $?)
has "found on Celo without the browser reporting it" '"status":"paid"' "$(get -H "$(ip)" $(pay $SA $C1))"
has "reporting it again is harmless" '"status":"paid"' "$(conf $C1 $REAL)"
has "a different hash on a paid order is rejected" "already paid" "$(conf $C1 0x$(printf 'cd%.0s' {1..32}))"
get -X POST -H "$(ip)" $(pay $SA $C2) >/dev/null
ok "pointed order 2 at the same transfer" 0 $(node --env-file=.env.local scripts/e2e/point-test-order-at-real-transfer.mjs $C2 >/dev/null 2>&1; echo $?)
has "one transfer can't pay two orders" "already been used" "$(conf $C2 $REAL)"
PAGE=$(get $B/s/$SA/order/$C1)
has "shopper sees it is confirmed" "is confirmed" "$PAGE"
hasnt "no second payment offered" "Pay online now" "$PAGE"
ORD=$(get -b $A $B/orders)
has "seller sees Paid" "in digital naira to your wallet" "$ORD"
hasnt "B sees none of it" "$C1" "$(get -b $Bc $B/orders)"

echo "== switching payments off"
ok "wallet removed" 200 $(setw $A null)
hasnt "panel gone" "Pay online now" "$(get $B/s/$SA/order/$C2)"
ok "start refused" 409 $(code -X POST -H "$(ip)" $(pay $SA $C2))

echo; echo "PASSED: $PASSES   FAILURES: $FAILS"
echo "orders: paid=$C1 open=$C2"
[ $FAILS -eq 0 ]
