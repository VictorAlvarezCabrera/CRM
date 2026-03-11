require('dotenv').config();
const db = require('./db');

async function clearDB() {
    try {
        console.log('Clearing database...');
        await db.query('TRUNCATE TABLE tenants CASCADE;');
        console.log('Database truncated.');

        console.log('Inserting Demo Corp tenant...');
        await db.query(`
            INSERT INTO tenants (id, name)
            VALUES ('00000000-0000-0000-0000-000000000001', 'Demo Corp')
            ON CONFLICT DO NOTHING;
        `);
        console.log('Demo Corp tenant inserted successfully.');

        process.exit(0);
    } catch (err) {
        console.error('Error clearing database:', err);
        process.exit(1);
    }
}

clearDB();
