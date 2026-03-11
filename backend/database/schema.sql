-- ============================================================
--  CRM SaaS Database Schema
--  Multi-tenant, JSONB dynamic fields, GIN indexed
-- ============================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ────────────────────────────────────────────────────────────
--  1. TENANTS
--     Top-level entity. Every other table references this.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tenants (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────
--  2. MODULES
--     Represents a CRM entity type, e.g. "Contacts", "Deals".
--     Created per-tenant via the Module Builder in the frontend.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS modules (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name       VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- A tenant cannot have two modules with the same name
    UNIQUE (tenant_id, name)
);

-- ────────────────────────────────────────────────────────────
--  3. PIPELINE STAGES
--     Ordered stages within a module's Kanban board.
--     e.g. "Lead" → "Proposal" → "Closed Won"
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pipeline_stages (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    module_id  UUID        NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    name       VARCHAR(255) NOT NULL,
    position   INTEGER     NOT NULL DEFAULT 0,  -- used for ordering columns left-to-right
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────
--  4. RECORDS
--     Core data rows. All custom fields live inside `data` JSONB.
--     Example: { "Phone": "555-1234", "Is Active": true, "Revenue": 50000 }
--     stage_id is nullable: NULL means the record is in the table view
--     only; a stage_id means it also appears on the Kanban board.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS records (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    module_id  UUID        NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    stage_id   UUID        REFERENCES pipeline_stages(id) ON DELETE SET NULL,
    data       JSONB       NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- GIN index on the data column allows fast searches like:
--   WHERE data @> '{"Is Active": true}'
--   WHERE data ? 'Phone'
CREATE INDEX IF NOT EXISTS idx_records_data ON records USING GIN (data);

-- B-tree indexes for common equality filters
CREATE INDEX IF NOT EXISTS idx_records_tenant   ON records (tenant_id);
CREATE INDEX IF NOT EXISTS idx_records_module   ON records (module_id);
CREATE INDEX IF NOT EXISTS idx_records_stage    ON records (stage_id);

-- ────────────────────────────────────────────────────────────
--  5. ACTIVITIES
--     Timeline entries linked to a record.
--     type can be: 'note' | 'call' | 'email' | 'meeting'
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS activities (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    record_id  UUID        NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    type       VARCHAR(50) NOT NULL CHECK (type IN ('note', 'call', 'email', 'meeting')),
    content    TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activities_record ON activities (record_id);
CREATE INDEX IF NOT EXISTS idx_activities_tenant ON activities (tenant_id);

-- ────────────────────────────────────────────────────────────
--  6. EVENTS
--     Calendar events. Optionally linked to a CRM record.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS events (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title      VARCHAR(255) NOT NULL,
    event_date TIMESTAMPTZ NOT NULL,
    record_id  UUID        REFERENCES records(id) ON DELETE SET NULL,  -- nullable
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_tenant     ON events (tenant_id);
CREATE INDEX IF NOT EXISTS idx_events_event_date ON events (event_date);
CREATE INDEX IF NOT EXISTS idx_events_record     ON events (record_id);


-- ============================================================
--  SEED: Insert a demo tenant so you can test immediately
-- ============================================================
INSERT INTO tenants (id, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'Demo Corp')
ON CONFLICT DO NOTHING;

-- ────────────────────────────────────────────────────────────
--  7. NOTIFICATIONS
--     In-app notifications for events like recognized emails
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    sender     VARCHAR(255) NOT NULL,
    subject    VARCHAR(255) NOT NULL,
    received_at TIMESTAMPTZ NOT NULL,
    gmail_message_id VARCHAR(255) UNIQUE,
    is_read    BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_tenant_read ON notifications(tenant_id, is_read);
