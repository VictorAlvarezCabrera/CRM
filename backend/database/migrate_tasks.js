const db = require('../db');

async function migrate() {
    try {
        console.log('Running tasks migration...');

        await db.query(`
            CREATE TABLE IF NOT EXISTS tasks (
                id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
                tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
                title       VARCHAR(255) NOT NULL,
                description TEXT,
                due_date    TIMESTAMPTZ,
                status      VARCHAR(50) NOT NULL DEFAULT 'pending' 
                            CHECK(status IN ('pending', 'completed')),
                record_id   UUID        REFERENCES records(id) ON DELETE CASCADE,
                assigned_to VARCHAR(255),
                created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            CREATE INDEX IF NOT EXISTS idx_tasks_tenant ON tasks(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_tasks_record ON tasks(record_id);
            CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(tenant_id, status);
        `);
        console.log('✅ Table tasks ready.');

        console.log('\n✅ All migrations completed successfully!');
        process.exit(0);
    } catch (err) {
        console.error('❌ Migration error:', err);
        process.exit(1);
    }
}

migrate();
