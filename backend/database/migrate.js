const db = require('../db');

async function createTable() {
    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS notifications (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
                sender VARCHAR(255) NOT NULL,
                subject VARCHAR(255) NOT NULL,
                received_at TIMESTAMPTZ NOT NULL,
                gmail_message_id VARCHAR(255) UNIQUE,
                is_read BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE INDEX IF NOT EXISTS idx_notifications_tenant_read ON notifications(tenant_id, is_read);
        `);
        console.log("Table notifications created successfully.");
        process.exit(0);
    } catch (err) {
        console.error("Error creating table:", err);
        process.exit(1);
    }
}
createTable();
