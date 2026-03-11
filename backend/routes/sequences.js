// ============================================================
//  routes/sequences.js – Sales Sequences API
//
//  Endpoints:
//    GET  /api/sequences                   → list sequences for tenant
//    POST /api/sequences                   → create a sequence (with steps)
//    GET  /api/sequences/:id               → get sequence with its steps
//    DELETE /api/sequences/:id             → delete a sequence
//    POST /api/sequences/:id/enroll        → enroll a record in a sequence
//    GET  /api/sequences/:id/enrollments   → list enrollments for a sequence
//    PATCH /api/sequences/enrollments/:enrollmentId → update enrollment status
// ============================================================

const express = require('express');
const router = express.Router();
const pool = require('../db');

// ─────────────────────────────────────────────────────────────
//  GET /api/sequences – List all sequences for this tenant
// ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
    const { tenantId } = req;

    const { rows } = await pool.query(
        `SELECT 
            s.id, s.name, s.created_at,
            COUNT(ss.id) AS step_count,
            COUNT(se.id) AS enrollment_count
         FROM sequences s
         LEFT JOIN sequence_steps ss ON ss.sequence_id = s.id
         LEFT JOIN sequence_enrollments se ON se.sequence_id = s.id AND se.status = 'active'
         WHERE s.tenant_id = $1
         GROUP BY s.id
         ORDER BY s.created_at DESC`,
        [tenantId]
    );

    res.json({ success: true, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  GET /api/sequences/:id – Get a single sequence with its steps
// ─────────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
    const { tenantId } = req;
    const { id } = req.params;

    const seqRes = await pool.query(
        `SELECT * FROM sequences WHERE id = $1 AND tenant_id = $2`,
        [id, tenantId]
    );

    if (seqRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Sequence not found.' });
    }

    const stepsRes = await pool.query(
        `SELECT * FROM sequence_steps WHERE sequence_id = $1 ORDER BY step_number ASC`,
        [id]
    );

    res.json({
        success: true,
        data: { ...seqRes.rows[0], steps: stepsRes.rows }
    });
});

// ─────────────────────────────────────────────────────────────
//  POST /api/sequences – Create a new sequence with steps
//
//  Body example:
//  {
//    "name": "Cold Outreach Sequence",
//    "steps": [
//      { "step_number": 1, "subject": "Hola {{nombre}}", "body_template": "...", "delay_days": 0 },
//      { "step_number": 2, "subject": "Seguimiento", "body_template": "...", "delay_days": 3 },
//      { "step_number": 3, "subject": "Último intento", "body_template": "...", "delay_days": 7 }
//    ]
//  }
// ─────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
    const { tenantId } = req;
    const { name, steps = [] } = req.body;

    if (!name) {
        return res.status(400).json({ success: false, error: '`name` is required.' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Create the sequence
        const seqRes = await client.query(
            `INSERT INTO sequences (tenant_id, name) VALUES ($1, $2) RETURNING *`,
            [tenantId, name]
        );
        const sequence = seqRes.rows[0];

        // Insert steps
        const insertedSteps = [];
        for (const step of steps) {
            const { step_number, subject, body_template, delay_days = 3 } = step;
            const stepRes = await client.query(
                `INSERT INTO sequence_steps (sequence_id, step_number, subject, body_template, delay_days)
                 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
                [sequence.id, step_number, subject, body_template, delay_days]
            );
            insertedSteps.push(stepRes.rows[0]);
        }

        await client.query('COMMIT');

        res.status(201).json({
            success: true,
            data: { ...sequence, steps: insertedSteps }
        });
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
});

// ─────────────────────────────────────────────────────────────
//  DELETE /api/sequences/:id
// ─────────────────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
    const { tenantId } = req;
    const { id } = req.params;

    const { rowCount } = await pool.query(
        `DELETE FROM sequences WHERE id = $1 AND tenant_id = $2`,
        [id, tenantId]
    );

    if (rowCount === 0) {
        return res.status(404).json({ success: false, error: 'Sequence not found.' });
    }

    res.json({ success: true, message: 'Sequence deleted.' });
});

// ─────────────────────────────────────────────────────────────
//  POST /api/sequences/:id/enroll – Enroll a record in a sequence
//
//  Body: { "record_id": "<UUID>" }
// ─────────────────────────────────────────────────────────────
router.post('/:id/enroll', async (req, res) => {
    const { tenantId } = req;
    const { id: sequence_id } = req.params;
    const { record_id } = req.body;

    if (!record_id) {
        return res.status(400).json({ success: false, error: '`record_id` is required.' });
    }

    // Verify the sequence belongs to this tenant
    const seqCheck = await pool.query(
        `SELECT id FROM sequences WHERE id = $1 AND tenant_id = $2`,
        [sequence_id, tenantId]
    );
    if (seqCheck.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Sequence not found.' });
    }

    // Try to insert, ignore if already enrolled
    const enrollRes = await pool.query(
        `INSERT INTO sequence_enrollments (tenant_id, sequence_id, record_id, current_step, last_action_at, status)
         VALUES ($1, $2, $3, 0, NOW(), 'active')
         ON CONFLICT (sequence_id, record_id) 
         DO UPDATE SET status = 'active', current_step = 0, last_action_at = NOW()
         RETURNING *`,
        [tenantId, sequence_id, record_id]
    );

    res.status(201).json({ success: true, data: enrollRes.rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  GET /api/sequences/:id/enrollments – List enrollments
// ─────────────────────────────────────────────────────────────
router.get('/:id/enrollments', async (req, res) => {
    const { tenantId } = req;
    const { id } = req.params;

    const { rows } = await pool.query(
        `SELECT 
            se.*,
            r.data AS record_data
         FROM sequence_enrollments se
         JOIN records r ON r.id = se.record_id
         WHERE se.sequence_id = $1 AND se.tenant_id = $2
         ORDER BY se.last_action_at DESC`,
        [id, tenantId]
    );

    res.json({ success: true, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  PATCH /api/sequences/enrollments/:enrollmentId – Update status
//  Body: { "status": "paused" | "active" | "completed" }
// ─────────────────────────────────────────────────────────────
router.patch('/enrollments/:enrollmentId', async (req, res) => {
    const { tenantId } = req;
    const { enrollmentId } = req.params;
    const { status } = req.body;

    const validStatuses = ['active', 'paused', 'completed', 'replied'];
    if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({
            success: false,
            error: `status must be one of: ${validStatuses.join(', ')}`
        });
    }

    const { rows, rowCount } = await pool.query(
        `UPDATE sequence_enrollments SET status = $1
         WHERE id = $2 AND tenant_id = $3
         RETURNING *`,
        [status, enrollmentId, tenantId]
    );

    if (rowCount === 0) {
        return res.status(404).json({ success: false, error: 'Enrollment not found.' });
    }

    res.json({ success: true, data: rows[0] });
});

module.exports = router;
