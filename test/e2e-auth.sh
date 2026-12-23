#!/bin/bash
# End-to-end check of Sprint 1 auth and Home APIs against the local server + Mailpit
A=http://localhost:8000/api/v1; M=http://localhost:8025/api/v1
pass=0; fail=0
check() { if [ "$2" == "$3" ]; then echo "PASS $1"; pass=$((pass+1)); else echo "FAIL $1 (expected $3, got $2)"; fail=$((fail+1)); fi; }
post() { local d="$2"; [ -z "$d" ] && d="{}"; curl -s -o ${TMPDIR:-/tmp}/e2e_body -w "%{http_code}" -X POST "$A$1" -H "Content-Type: application/json" ${3:+-H "Authorization: Bearer $3"} -d "$d"; }
get()  { curl -s -o ${TMPDIR:-/tmp}/e2e_body -w '%{http_code}' "$A$1" ${2:+-H "Authorization: Bearer $2"}; }
del()  { curl -s -o ${TMPDIR:-/tmp}/e2e_body -w '%{http_code}' -X DELETE "$A$1" -H "Authorization: Bearer $2"; }
body() { jq -r "$1" ${TMPDIR:-/tmp}/e2e_body; }
code_for() { sleep 1; id=$(curl -s "$M/search?query=to:$1" | jq -r '.messages[0].ID'); curl -s "$M/message/$id" | jq -r '.Text' | grep -oE '\b[0-9]{6}\b' | head -1; }
EMAIL="player$RANDOM@example.com"
curl -s -X DELETE "$M/messages" >/dev/null

s=$(post /auth/guest); check "guest created" "$s" 200
GR=$(body .data.refreshToken)
G=$(body .data.token); GID=$(body .data.user._id); check "guest flag" "$(body .data.user.isGuest)" true
s=$(get /home "$G"); check "home as guest" "$s" 200; check "home isGuest" "$(body .data.isGuest)" true; check "home level 1" "$(body .data.level)" 1
s=$(get /home); check "home without token" "$s" 401

s=$(post /auth/email/request-otp "{\"email\":\"$EMAIL\"}"); check "request otp" "$s" 201
s=$(post /auth/email/request-otp "{\"email\":\"$EMAIL\"}"); check "resend too soon" "$s" 429
s=$(post /auth/email/request-otp '{"email":"not-an-email"}'); check "bad email rejected" "$s" 400
CODE=$(code_for "$EMAIL"); check "code arrived in Mailpit" "${#CODE}" 6
WRONG=$(printf '%06d' $(( (10#$CODE + 1) % 1000000 )))
s=$(post /auth/email/verify-otp "{\"email\":\"$EMAIL\",\"code\":\"$WRONG\"}"); check "wrong code (1st)" "$s" 400
s=$(post /auth/email/verify-otp "{\"email\":\"$EMAIL\",\"code\":\"$WRONG\"}"); check "same wrong code (2nd) still rejected" "$s" 400
s=$(post /auth/email/verify-otp "{\"email\":\"$EMAIL\",\"code\":\"$CODE\",\"guestToken\":\"$G\"}"); check "right code + guest token" "$s" 200
T=$(body .data.token); R=$(body .data.refreshToken)
check "guest upgraded in place (same id)" "$(body .data.user._id)" "$GID"
check "no longer guest" "$(body .data.user.isGuest)" false
check "isNewUser" "$(body .data.isNewUser)" true
check "email saved" "$(body .data.user.email)" "$EMAIL"
s2=$(post /auth/refresh-token "" "$GR"); check "guest refresh token revoked after upgrade" "$s2" 401
s=$(post /auth/email/verify-otp "{\"email\":\"$EMAIL\",\"code\":\"$CODE\"}"); check "code cannot be reused" "$s" 400

s=$(get /home "$T"); check "home signed in" "$s" 200; check "home isGuest false" "$(body .data.isGuest)" false
s=$(get /home "$R"); check "refresh token rejected as access token" "$s" 401
s=$(post /auth/refresh-token "" "$R"); check "refresh with Bearer" "$s" 200
R2=$(body .data.refreshToken); check "refresh returns a new refresh token" "$([ -n "$R2" ] && [ "$R2" != "$R" ] && echo yes)" yes
s=$(post /auth/refresh-token "" "$R"); check "same token again within grace window (lost reply)" "$s" 200
s=$(post /auth/refresh-token "" "$T"); check "access token rejected for refresh" "$s" 401

# Second guest signs in to the existing account: account wins, guest is removed
s=$(post /auth/guest); G2=$(body .data.token)
sleep 61
s=$(post /auth/refresh-token "" "$R"); check "used refresh token rejected after grace (replay)" "$s" 401
s=$(post /auth/refresh-token "" "$R2"); check "replay revokes the whole sign-in" "$s" 401
s=$(post /auth/email/request-otp "{\"email\":\"$EMAIL\"}"); check "request otp again after cooldown" "$s" 201
CODE2=$(code_for "$EMAIL")
s=$(post /auth/email/verify-otp "{\"email\":\"$EMAIL\",\"code\":\"$CODE2\",\"guestToken\":\"$G2\"}"); check "existing account sign-in" "$s" 200
check "same account id" "$(body .data.user._id)" "$GID"; check "isNewUser false" "$(body .data.isNewUser)" false
check "guest progress discarded flag" "$(body .data.guestProgressDiscarded)" true
T2=$(body .data.token); R3=$(body .data.refreshToken)
s=$(post /auth/logout "" "$R3"); check "logout" "$s" 200
s=$(post /auth/refresh-token "" "$R3"); check "refresh token revoked by logout" "$s" 401
s=$(get /home "$G2"); check "discarded guest token no longer works" "$s" 401

s=$(post /auth/google '{"idToken":"fake"}'); check "google without client IDs configured" "$s" 503
s=$(post /auth/google '{}'); check "google missing token" "$s" 400

s=$(del /users/me "$T2"); check "delete account" "$s" 200
s=$(get /home "$T2"); check "deleted account token rejected" "$s" 401

# Admin accounts cannot use app sign-in
ADMIN=boiler-plate_admin@yopmail.com
s=$(post /auth/email/request-otp "{\"email\":\"$ADMIN\"}")
ACODE=$(code_for "$ADMIN")
s=$(post /auth/guest); AG=$(body .data.token); AGR=$(body .data.refreshToken)
s=$(post /auth/email/verify-otp "{\"email\":\"$ADMIN\",\"code\":\"$ACODE\",\"guestToken\":\"$AG\"}"); check "admin blocked from app sign-in" "$s" 401
s=$(post /auth/refresh-token "" "$AGR"); check "failed sign-in leaves the guest session alone" "$s" 200
AGR2=$(body .data.refreshToken); AGT=$(body .data.token)
s=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$A/auth/logout" -H "Authorization: Bearer $AGT" -H "Cookie: _RTU=$AGR2"); check "logout with access Bearer + refresh cookie" "$s" 200
s=$(post /auth/refresh-token "" "$AGR2"); check "refresh cookie revoked by that logout" "$s" 401

# Same right code sent 4 times at once: exactly one sign-in succeeds
RACE="race$RANDOM@example.com"
s=$(post /auth/email/request-otp "{\"email\":\"$RACE\"}"); RCODE=$(code_for "$RACE")
for i in 1 2 3 4; do curl -s -o /dev/null -w '%{http_code}\n' -X POST "$A/auth/email/verify-otp" -H 'Content-Type: application/json' -d "{\"email\":\"$RACE\",\"code\":\"$RCODE\"}" & done > "${TMPDIR:-/tmp}/e2e_race"; wait
check "parallel same code: one success" "$(grep -c '^200$' "${TMPDIR:-/tmp}/e2e_race")" 1

echo "---- $pass passed, $fail failed"
