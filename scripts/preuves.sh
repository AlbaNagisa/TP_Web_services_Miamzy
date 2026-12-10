#!/bin/sh
set -eu

BASE_URL="${BASE_URL:-http://localhost:3000}"
DB_FILE="${DB_FILE:-data/miamzy.db}"
OUT="preuves"
JSON="Content-Type: application/json"
mkdir -p "$OUT"

show() {
  echo "\$ curl -i $*"
  curl -si "$@"
  printf '\n\n'
}

sql() {
  echo "sqlite> $1"
  sqlite3 -header -column "$DB_FILE" "$1"
  echo
}

count_items() {
  curl -s "$1" | node -e 'let raw="";process.stdin.on("data",(chunk)=>raw+=chunk).on("end",()=>{const page=JSON.parse(raw);console.log(`éléments reçus : ${page.data.length} | limit appliquée : ${page.limit} | next_cursor : ${page.next_cursor}`)})'
}

new_order() {
  curl -s -X POST "$BASE_URL/v1/restaurants/1/orders" -H "$JSON" -d '{"user_id":7,"items":[{"menu_item_id":1,"quantity":2}]}' | node -e 'let raw="";process.stdin.on("data",(chunk)=>raw+=chunk).on("end",()=>console.log(JSON.parse(raw).id))'
}

{
  echo "ÉTAPE 1 — Les cinq routes"
  echo
  sql "SELECT (SELECT COUNT(*) FROM restaurants) AS restaurants, (SELECT COUNT(*) FROM orders) AS commandes, (SELECT COUNT(*) FROM users) AS utilisateurs;"
  show "$BASE_URL/v1/orders?limit=2"
  show "$BASE_URL/v1/orders/12"
  show -X POST "$BASE_URL/v1/restaurants/1/orders" -H "$JSON" -d '{"user_id":7,"items":[{"menu_item_id":1,"quantity":2},{"menu_item_id":3,"quantity":1}]}'
  show -X POST "$BASE_URL/v1/orders/$(new_order)/payments" -H "Idempotency-Key: preuve-etape1-$$"
  show "$BASE_URL/v1/users/7"
} > "$OUT/etape1-routes.txt"

{
  echo "ÉTAPE 2 — Trois erreurs différentes, la même forme"
  echo
  show "$BASE_URL/v1/orders/999999"
  show -X POST "$BASE_URL/v1/restaurants/1/orders" -H "$JSON" -d '{"user_id":7,"items":[]}'
  show -X POST "$BASE_URL/v1/restaurants/1/orders" -H "$JSON" -d '{"user_id":7,"items":['
} > "$OUT/etape2-erreurs.txt"

{
  echo "ÉTAPE 3 — Une liste qui ne déborde jamais"
  echo
  echo "\$ curl $BASE_URL/v1/orders"
  count_items "$BASE_URL/v1/orders"
  echo
  echo "\$ curl $BASE_URL/v1/orders?cursor=20"
  count_items "$BASE_URL/v1/orders?cursor=20"
  echo
  echo "\$ curl $BASE_URL/v1/orders?limit=100000"
  count_items "$BASE_URL/v1/orders?limit=100000"
  echo
  echo "Requête envoyée à la base pour la page par défaut :"
  echo "SELECT id, user_id, restaurant_id, status, total_cents, discount_cents, promo_code, created_at FROM orders WHERE id > 0 ORDER BY id LIMIT 21"
  echo
  sql "EXPLAIN QUERY PLAN SELECT id, user_id, restaurant_id, status, total_cents, discount_cents, promo_code, created_at FROM orders WHERE id > 0 ORDER BY id LIMIT 21;"
} > "$OUT/etape3-pagination.txt"

{
  ORDER_ID="$(new_order)"
  OTHER_ID="$(new_order)"
  echo "ÉTAPE 4 — Un paiement qu'on peut rejouer"
  echo
  echo "Le même paiement, envoyé 3 fois avec la même clé (commande $ORDER_ID) :"
  echo
  show -X POST "$BASE_URL/v1/orders/$ORDER_ID/payments" -H "Idempotency-Key: preuve-meme-cle-$$"
  show -X POST "$BASE_URL/v1/orders/$ORDER_ID/payments" -H "Idempotency-Key: preuve-meme-cle-$$"
  show -X POST "$BASE_URL/v1/orders/$ORDER_ID/payments" -H "Idempotency-Key: preuve-meme-cle-$$"
  echo "Une clé différente (commande $OTHER_ID) :"
  echo
  show -X POST "$BASE_URL/v1/orders/$OTHER_ID/payments" -H "Idempotency-Key: preuve-autre-cle-$$"
  echo "Sans clé :"
  echo
  show -X POST "$BASE_URL/v1/orders/$OTHER_ID/payments"
  echo "Contenu de la table des paiements pour ces deux commandes :"
  echo
  sql "SELECT id, order_id, amount_cents, status, created_at FROM payments WHERE order_id IN ($ORDER_ID, $OTHER_ID);"
  sql "SELECT key, order_id, response_status FROM idempotency_keys WHERE order_id IN ($ORDER_ID, $OTHER_ID);"
} > "$OUT/etape4-paiement.txt"

{
  echo "ÉTAPE 5 — Un profil sans fuite"
  echo
  echo "Ce que la base contient pour l'utilisateur 7 :"
  echo
  sql "SELECT id, first_name, last_name, email, phone, substr(password_hash, 1, 24) || '...' AS password_hash FROM users WHERE id = 7;"
  echo "Ce que l'API renvoie :"
  echo
  show "$BASE_URL/v1/users/7"
  echo "Ce que renvoie la commande 12 (aucun utilisateur complet, seulement user_id) :"
  echo
  show "$BASE_URL/v1/orders/12"
} > "$OUT/etape5-profil.txt"

{
  echo "ÉTAPE 7 — La même commande, sans puis avec code promo"
  echo
  show -X POST "$BASE_URL/v1/restaurants/1/orders" -H "$JSON" -d '{"user_id":7,"items":[{"menu_item_id":1,"quantity":2}]}'
  show -X POST "$BASE_URL/v1/restaurants/1/orders" -H "$JSON" -d '{"user_id":7,"items":[{"menu_item_id":1,"quantity":2}],"promo_code":"BIENVENUE10"}'
} > "$OUT/etape7-promo.txt"

{
  echo "ÉTAPE 6 — Un compteur à l'entrée (boucle de 200 requêtes, scripts/burst.js)"
  echo
  BASE_URL="$BASE_URL" node scripts/burst.js
  echo
  show "$BASE_URL/v1/orders/1" -H "X-Api-Key: client-emballe"
} > "$OUT/etape6-compteur.txt"

{
  echo "ÉTAPE 9 — Le téléphone du livreur (scripts/courierBurst.js)"
  echo
  echo "Un envoi normal :"
  echo
  show -X PUT "$BASE_URL/v1/couriers/3/position" -H "$JSON" -d '{"latitude":45.764,"longitude":4.8357}'
  echo "Un livreur qui s'emballe (50 positions d'un coup), pendant qu'un autre continue :"
  echo
  BASE_URL="$BASE_URL" node scripts/courierBurst.js
  echo
  show -X PUT "$BASE_URL/v1/couriers/1/position" -H "$JSON" -d '{"latitude":45.9,"longitude":4.85}'
  echo "Ce que la base a gardé (une ligne par livreur, la dernière position acceptée) :"
  echo
  sql "SELECT courier_id, latitude, longitude, recorded_at FROM courier_positions ORDER BY courier_id;"
} > "$OUT/etape9-livreur.txt"

echo "Preuves écrites dans $OUT/"
