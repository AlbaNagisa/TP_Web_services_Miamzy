const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const TOTAL_REQUESTS = 200;

async function main() {
  const statuses = {};
  let lastRetryAfter = null;
  for (let index = 0; index < TOTAL_REQUESTS; index += 1) {
    const response = await fetch(`${baseUrl}/v1/orders/1`, { headers: { 'X-Api-Key': 'client-emballe' } });
    await response.arrayBuffer();
    statuses[response.status] = (statuses[response.status] || 0) + 1;
    lastRetryAfter = response.headers.get('retry-after') || lastRetryAfter;
  }
  const other = await fetch(`${baseUrl}/v1/orders/1`, { headers: { 'X-Api-Key': 'client-calme' } });

  console.log(`${TOTAL_REQUESTS} requêtes envoyées par "client-emballe"`);
  Object.entries(statuses).forEach(([status, count]) => console.log(`  ${status} : ${count}`));
  console.log(`  Retry-After du dernier refus : ${lastRetryAfter} secondes`);
  console.log(`Pendant ce temps, "client-calme" reçoit : ${other.status}`);
}

main();
