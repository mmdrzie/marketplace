require('dotenv').config();
const { Client } = require('pg');
async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const res = await client.query("SELECT email, role, deleted_at, password_hash IS NOT NULL as has_hash FROM users WHERE email LIKE '%@marketplace.com' ORDER BY email");
  console.table(res.rows);
  await client.end();
}
main().catch(console.error);
