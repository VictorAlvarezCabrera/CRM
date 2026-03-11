const db = require('../db');

/**
 * Migration: Create tables for enterprise features.
 *
 * Run with:  node backend/database/migrate_enterprise.js
 */
async function migrate() {
    try {
        console.log('Running enterprise feature migrations...');

        // ── Feature 1: Sales Sequences ─────────────────────────────────
        await db.query(`
            CREATE TABLE IF NOT EXISTS sequences (
                id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
                tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
                name        VARCHAR(255) NOT NULL,
                created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
        `);
        console.log('✅ Table sequences ready.');

        await db.query(`
            CREATE TABLE IF NOT EXISTS sequence_steps (
                id              UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
                sequence_id     UUID    NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
                step_number     INTEGER NOT NULL,
                subject         TEXT    NOT NULL,
                body_template   TEXT    NOT NULL,
                delay_days      INTEGER NOT NULL DEFAULT 3,
                UNIQUE (sequence_id, step_number)
            );
        `);
        console.log('✅ Table sequence_steps ready.');

        await db.query(`
            CREATE TABLE IF NOT EXISTS sequence_enrollments (
                id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
                tenant_id       UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
                sequence_id     UUID        NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
                record_id       UUID        NOT NULL REFERENCES records(id) ON DELETE CASCADE,
                current_step    INTEGER     NOT NULL DEFAULT 0,
                last_action_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                status          VARCHAR(50) NOT NULL DEFAULT 'active'
                                CHECK (status IN ('active', 'paused', 'completed', 'replied')),
                UNIQUE (sequence_id, record_id)
            );

            CREATE INDEX IF NOT EXISTS idx_seq_enrollments_active 
                ON sequence_enrollments(tenant_id, status) 
                WHERE status = 'active';
        `);
        console.log('✅ Table sequence_enrollments ready.');

        console.log('\n✅ All migrations completed successfully!');
        process.exit(0);
    } catch (err) {
        console.error('❌ Migration error:', err);
        process.exit(1);
    }
}

migrate();
