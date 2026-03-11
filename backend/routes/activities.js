// ============================================================
//  routes/activities.js – Activity Timeline API
//
//  Activities are timeline entries linked to a CRM record.
//  Types: 'note' | 'call' | 'email' | 'meeting'
//
//  Endpoints:
//    GET    /api/records/:recordId/activities  → list timeline
//    POST   /api/records/:recordId/activities  → log an activity
//    DELETE /api/activities/:activityId        → remove an entry
// ============================================================

const express = require('express');
const router = express.Router({ mergeParams: true });
const pool = require('../db');

// ─────────────────────────────────────────────────────────────
//  GET /api/records/:recordId/activities
//  Returns all activities for a record, newest first.
// ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
    const { recordId } = req.params;
    const { tenantId } = req;

    const { rows } = await pool.query(
        `SELECT id, type, content, created_at
     FROM activities
     WHERE tenant_id = $1 AND record_id = $2
     ORDER BY created_at DESC`,
        [tenantId, recordId]
    );

    res.json({ success: true, count: rows.length, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  POST /api/records/:recordId/activities
//  Logs a new activity against a record.
//
//  Body:
//  {
//    "type": "note",           // 'note' | 'call' | 'email' | 'meeting'
//    "content": "Called and left a voicemail."
//  }
// ─────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
    const { recordId } = req.params;
    const { tenantId } = req;
    const { type, content } = req.body;

    const validTypes = ['note', 'call', 'email', 'meeting'];

    if (!type || !validTypes.includes(type)) {
        return res.status(400).json({
            success: false,
            error: `\`type\` must be one of: ${validTypes.join(', ')}.`,
        });
    }

    if (!content || typeof content !== 'string' || content.trim() === '') {
        return res.status(400).json({
            success: false,
            error: '`content` is required and must be a non-empty string.',
        });
    }

    // Verify the record exists and belongs to this tenant before inserting
    const recordCheck = await pool.query(
        `SELECT id FROM records WHERE id = $1 AND tenant_id = $2`,
        [recordId, tenantId]
    );

    if (recordCheck.rows.length === 0) {
        return res.status(404).json({
            success: false,
            error: 'Record not found or does not belong to this tenant.',
        });
    }

    const { rows } = await pool.query(
        `INSERT INTO activities (tenant_id, record_id, type, content)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
        [tenantId, recordId, type, content.trim()]
    );

    res.status(201).json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  DELETE /api/activities/:activityId
//  Removes a single activity entry.
// ─────────────────────────────────────────────────────────────
router.delete('/:activityId', async (req, res) => {
    const { activityId } = req.params;
    const { tenantId } = req;

    const { rowCount } = await pool.query(
        `DELETE FROM activities WHERE id = $1 AND tenant_id = $2`,
        [activityId, tenantId]
    );

    if (rowCount === 0) {
        return res.status(404).json({ success: false, error: 'Activity not found.' });
    }

    res.json({ success: true, message: 'Activity deleted.' });
});

module.exports = router;
