const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const TOTAL_POSITIONS = 50;

async function sendPosition(courierId, latitude) {
  const startedAt = performance.now();
  const response = await fetch(`${baseUrl}/v1/couriers/${courierId}/position`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': `livreur-${courierId}` },
    body: JSON.stringify({ latitude, longitude: 4.85 }),
  });
  await response.arrayBuffer();
  return { status: response.status, retryAfter: response.headers.get('retry-after'), durationMs: performance.now() - startedAt };
}

async function main() {
  const quietBefore = await sendPosition(2, 45.5);
  const startedAt = performance.now();
  const burst = await Promise.all(Array.from({ length: TOTAL_POSITIONS }, (unused, index) => sendPosition(1, 45 + index / 1000)));
  const quietDuring = await sendPosition(2, 45.6);
  const burstDurationMs = performance.now() - startedAt;

  const statuses = {};
  burst.forEach((result) => { statuses[result.status] = (statuses[result.status] || 0) + 1; });
  const lastRefusal = burst.filter((result) => result.status === 429).pop();

  console.log(`Le livreur 1 envoie ${TOTAL_POSITIONS} positions en ${Math.round(burstDurationMs)} ms`);
  Object.entries(statuses).forEach(([status, count]) => console.log(`  ${status} : ${count}`));
  console.log(`  Retry-After du dernier refus : ${lastRefusal ? lastRefusal.retryAfter : 'aucun refus'} secondes`);
  console.log(`Le livreur 2, avant la rafale : ${quietBefore.status} en ${quietBefore.durationMs.toFixed(1)} ms`);
  console.log(`Le livreur 2, pendant la rafale : ${quietDuring.status} en ${quietDuring.durationMs.toFixed(1)} ms`);
}

main();
