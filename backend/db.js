// ============================================================
//  db.js – PostgreSQL Connection Pool
//
//  Uses the `pg` library's Pool for efficient connection reuse.
//  All database queries in the app should import `pool` from here
//  and call pool.query() — never create new Client instances.
// ============================================================

const { Pool } = require('pg');
require('dotenv').config();

// A Pool manages a set of persistent connections.
// It will automatically acquire/release connections per query.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // In production, add SSL:
  // ssl: { rejectUnauthorized: false }
});

// Verify the connection is alive on startup
pool.connect((err, client, release) => {
  if (err) {
    console.error('❌ Error connecting to PostgreSQL:', err.message);
    process.exit(1); // Fatal: cannot run without a database
  }
  console.log('✅ PostgreSQL connected successfully');
  release(); // Return connection back to the pool
});

module.exports = pool;
