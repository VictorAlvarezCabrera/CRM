// ============================================================
//  server.js – Express Application Entry Point
//
//  This file:
//    1. Loads environment variables from .env
//    2. Configures global middleware (CORS, JSON parsing)
//    3. Applies tenantAuth to ALL /api/* routes
//    4. Mounts all route modules
//    5. Provides a global error handler
// ============================================================

require('dotenv').config();
require('express-async-errors'); // Patches async route handlers to forward errors to Express

const express = require('express');
const cors = require('cors');
const app = express();

// ── Import route modules ──────────────────────────────────────
const modulesRouter = require('./routes/modules');
const recordsRouter = require('./routes/records');
const stagesRouter = require('./routes/stages');
const activitiesRouter = require('./routes/activities');
const eventsRouter = require('./routes/events');
const googleRouter = require('./routes/google');
const authGoogleRouter = require('./routes/authGoogle');
const notificationsRouter = require('./routes/notifications');
const sequencesRouter = require('./routes/sequences');
const tasksRouter = require('./routes/tasks');
const workspaceRouter = require('./routes/workspace');
const db = require('./db');

// ── Import middleware ─────────────────────────────────────────
const tenantAuth = require('./middleware/tenantAuth');

// ─────────────────────────────────────────────────────────────
//  GLOBAL MIDDLEWARE
// ─────────────────────────────────────────────────────────────

// CORS: Allow your React/Next.js frontend to call this API.
// In production, replace '*' with your specific frontend domain.
app.use(cors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'x-tenant-id', 'Authorization'],
}));

// Parse incoming JSON bodies (required for POST/PATCH requests)
app.use(express.json());

// ─────────────────────────────────────────────────────────────
//  HEALTH CHECK (no auth required)
//  Use this to verify the server is alive (e.g., for load balancers)
// ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ─────────────────────────────────────────────────────────────
//  OAUTH ROUTES (no tenantAuth header required here)
// ─────────────────────────────────────────────────────────────
app.use('/auth/google', authGoogleRouter);
app.use('/workspace', workspaceRouter);

// ─────────────────────────────────────────────────────────────
//  API ROUTES
//  All routes under /api/ require a valid x-tenant-id header.
//  tenantAuth must be applied BEFORE the route handlers.
// ─────────────────────────────────────────────────────────────
app.use('/api', tenantAuth); // Protects every route below this line

// Modules (e.g., GET /api/modules)
app.use('/api/modules', modulesRouter);

// Records (nested under modules, e.g., GET /api/modules/:moduleId/records)
app.use('/api/modules/:moduleId/records', recordsRouter);

// Pipeline Stages (e.g., GET /api/modules/:moduleId/stages)
app.use('/api/modules/:moduleId/stages', stagesRouter);

// Activities (nested under records, e.g., GET /api/records/:recordId/activities)
app.use('/api/records/:recordId/activities', activitiesRouter);

// Stand-alone record routes (e.g., PATCH /api/records/:recordId)
app.use('/api/records', recordsRouter);

// Events (e.g., GET /api/events)
app.use('/api/events', eventsRouter);

// Individual activity delete (e.g., DELETE /api/activities/:activityId)
app.use('/api/activities', activitiesRouter);

// Google Integration status & disconnect
app.use('/api/google', googleRouter);

// Notifications
app.use('/api/notifications', notificationsRouter);

// Sequences (Feature 1: Sales Sequences)
app.use('/api/sequences', sequencesRouter);

// Tasks (Gestión de Tareas)
app.use('/api/tasks', tasksRouter);
app.use('/api/workspace', workspaceRouter);

// ─────────────────────────────────────────────────────────────
//  404 HANDLER – Catches any unmatched routes
// ─────────────────────────────────────────────────────────────
app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: `Route not found: ${req.method} ${req.originalUrl}`,
    });
});

// ─────────────────────────────────────────────────────────────
//  GLOBAL ERROR HANDLER
//  express-async-errors forwards unhandled promise rejections here.
//  This handles PostgreSQL errors, validation failures, etc.
// ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error('❌ Unhandled Error:', err);

    // PostgreSQL unique constraint violation (code 23505)
    if (err.code === '23505') {
        return res.status(409).json({
            success: false,
            error: 'A record with this value already exists.',
            detail: err.detail,
        });
    }

    // PostgreSQL foreign key violation (code 23503)
    if (err.code === '23503') {
        return res.status(400).json({
            success: false,
            error: 'Referenced resource does not exist.',
            detail: err.detail,
        });
    }

    // Fallback: generic 500
    res.status(500).json({
        success: false,
        error: process.env.NODE_ENV === 'production'
            ? 'An internal server error occurred.'
            : err.message,
    });
});

// ─────────────────────────────────────────────────────────────
//  START SERVER & BACKGROUND JOBS
// ─────────────────────────────────────────────────────────────
require('./cronJobs');

const PORT = process.env.PORT || 3001;

async function ensureAppSchema() {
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

        CREATE TABLE IF NOT EXISTS module_folders (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
            name        VARCHAR(255) NOT NULL,
            module_ids  JSONB NOT NULL DEFAULT '[]'::jsonb,
            is_open     BOOLEAN NOT NULL DEFAULT TRUE,
            access_code VARCHAR(32) UNIQUE,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_module_folders_tenant ON module_folders(tenant_id);

        ALTER TABLE module_folders
        ADD COLUMN IF NOT EXISTS access_code VARCHAR(32);

        ALTER TABLE module_folders
        ADD COLUMN IF NOT EXISTS access_code_expires_at TIMESTAMPTZ;

        ALTER TABLE module_folders
        ADD COLUMN IF NOT EXISTS access_level VARCHAR(16) NOT NULL DEFAULT 'edit';

        ALTER TABLE module_folders
        ADD COLUMN IF NOT EXISTS created_by_user_id VARCHAR(255);

        ALTER TABLE module_folders
        ADD COLUMN IF NOT EXISTS created_by_email VARCHAR(255);

        CREATE TABLE IF NOT EXISTS folder_memberships (
            id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            folder_id     UUID NOT NULL REFERENCES module_folders(id) ON DELETE CASCADE,
            tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
            user_id       VARCHAR(255),
            user_email    VARCHAR(255) NOT NULL,
            user_name     VARCHAR(255),
            access_level  VARCHAR(16) NOT NULL DEFAULT 'edit',
            joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_folder_memberships_unique
        ON folder_memberships(folder_id, user_email);

        CREATE INDEX IF NOT EXISTS idx_folder_memberships_folder
        ON folder_memberships(folder_id);

        ALTER TABLE modules
        ADD COLUMN IF NOT EXISTS slug VARCHAR(255);

        ALTER TABLE modules
        ADD COLUMN IF NOT EXISTS icon VARCHAR(64) DEFAULT 'Box';

        ALTER TABLE modules
        ADD COLUMN IF NOT EXISTS fields JSONB NOT NULL DEFAULT '[]'::jsonb;

        ALTER TABLE notifications
        ADD COLUMN IF NOT EXISTS sender_name VARCHAR(255);

        ALTER TABLE notifications
        ADD COLUMN IF NOT EXISTS sender_email VARCHAR(255);
    `);
}

async function startServer() {
    await ensureAppSchema();

    app.listen(PORT, () => {
        console.log(`🚀 CRM API Server running on http://localhost:${PORT}`);
        console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
    });
}

startServer().catch((err) => {
    console.error('❌ Failed to initialize server:', err);
    process.exit(1);
});

module.exports = app; // Export for testing
