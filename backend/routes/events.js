// ============================================================
//  routes/events.js – Calendar Events API
//
//  Events represent calendar entries. They can optionally be
//  linked to a CRM record (e.g., a follow-up meeting for a Deal).
//
//  Endpoints:
//    GET    /api/events                  → list events for tenant
//    POST   /api/events                  → create an event
//    PATCH  /api/events/:eventId         → update an event
//    DELETE /api/events/:eventId         → delete an event
// ============================================================

const express = require('express');
const router = express.Router();
const pool = require('../db');

// ─────────────────────────────────────────────────────────────
//  GET /api/events
//  Returns all events for the tenant.
//  Optional: filter by a date range or linked record.
//
//  Query params:
//    ?record_id=<UUID>      → events linked to a specific record
//    ?from=<ISO date>       → events on or after this date
//    ?to=<ISO date>         → events on or before this date
// ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
    const { tenantId } = req;
    const { record_id, from, to } = req.query;

    let query = `
    SELECT id, title, event_date, record_id, created_at
    FROM events
    WHERE tenant_id = $1
  `;
    const params = [tenantId];
    let paramIndex = 2;

    if (record_id) {
        query += ` AND record_id = $${paramIndex}`;
        params.push(record_id);
        paramIndex++;
    }

    if (from) {
        query += ` AND event_date >= $${paramIndex}`;
        params.push(from);
        paramIndex++;
    }

    if (to) {
        query += ` AND event_date <= $${paramIndex}`;
        params.push(to);
        paramIndex++;
    }

    query += ' ORDER BY event_date ASC';

    const { rows } = await pool.query(query, params);
    res.json({ success: true, count: rows.length, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  POST /api/events
//  Creates a new calendar event.
//
//  Body:
//  {
//    "title": "Demo Call with Acme",
//    "event_date": "2026-03-15T14:00:00Z",
//    "record_id": "uuid-optional"   // link to a CRM record
//  }
// ─────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
    const { tenantId } = req;
    const { title, event_date, record_id = null } = req.body;

    if (!title || typeof title !== 'string' || title.trim() === '') {
        return res.status(400).json({
            success: false,
            error: '`title` is required.',
        });
    }

    if (!event_date) {
        return res.status(400).json({
            success: false,
            error: '`event_date` is required (ISO 8601 timestamp).',
        });
    }

    const { rows } = await pool.query(
        `INSERT INTO events (tenant_id, title, event_date, record_id)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
        [tenantId, title.trim(), event_date, record_id]
    );

    res.status(201).json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  PATCH /api/events/:eventId
//  Updates an event's title, date, or linked record.
// ─────────────────────────────────────────────────────────────
router.patch('/:eventId', async (req, res) => {
    const { eventId } = req.params;
    const { tenantId } = req;
    const { title, event_date, record_id } = req.body;

    if (title === undefined && event_date === undefined && record_id === undefined) {
        return res.status(400).json({
            success: false,
            error: 'Provide at least one field to update: `title`, `event_date`, `record_id`.',
        });
    }

    const setClauses = [];
    const params = [tenantId, eventId];
    let paramIndex = 3;

    if (title !== undefined) {
        setClauses.push(`title = $${paramIndex}`);
        params.push(title.trim());
        paramIndex++;
    }

    if (event_date !== undefined) {
        setClauses.push(`event_date = $${paramIndex}`);
        params.push(event_date);
        paramIndex++;
    }

    if (record_id !== undefined) {
        // Allows setting to null (unlink) or a new record UUID
        setClauses.push(`record_id = $${paramIndex}`);
        params.push(record_id);
        paramIndex++;
    }

    const { rows } = await pool.query(
        `UPDATE events
     SET ${setClauses.join(', ')}
     WHERE tenant_id = $1 AND id = $2
     RETURNING *`,
        params
    );

    if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Event not found.' });
    }

    res.json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  DELETE /api/events/:eventId
// ─────────────────────────────────────────────────────────────
router.delete('/:eventId', async (req, res) => {
    const { eventId } = req.params;
    const { tenantId } = req;

    const { rowCount } = await pool.query(
        `DELETE FROM events WHERE id = $1 AND tenant_id = $2`,
        [eventId, tenantId]
    );

    if (rowCount === 0) {
        return res.status(404).json({ success: false, error: 'Event not found.' });
    }

    res.json({ success: true, message: 'Event deleted.' });
});

module.exports = router;
