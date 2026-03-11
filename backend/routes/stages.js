// ============================================================
//  routes/stages.js – Pipeline Stages API
//
//  Pipeline stages define the columns of the Kanban board
//  for a given module (e.g., "Lead" → "Proposal" → "Closed").
//
//  Endpoints:
//    GET    /api/modules/:moduleId/stages   → list stages in order
//    POST   /api/modules/:moduleId/stages   → add a stage
//    PATCH  /api/stages/:stageId            → rename or reorder
//    DELETE /api/stages/:stageId            → remove stage
// ============================================================

const express = require('express');
const router = express.Router({ mergeParams: true });
const pool = require('../db');

// ─────────────────────────────────────────────────────────────
//  GET /api/modules/:moduleId/stages
//  Returns stages ordered by position (left-to-right on Kanban).
// ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
    const { moduleId } = req.params;
    const { tenantId } = req;

    const { rows } = await pool.query(
        `SELECT id, name, position, created_at
     FROM pipeline_stages
     WHERE tenant_id = $1 AND module_id = $2
     ORDER BY position ASC`,
        [tenantId, moduleId]
    );

    res.json({ success: true, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  POST /api/modules/:moduleId/stages
//  Creates a new stage. Automatically assigns it the next position.
//
//  Body: { "name": "Negotiation" }
// ─────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
    const { moduleId } = req.params;
    const { tenantId } = req;
    const { name } = req.body;

    if (!name || typeof name !== 'string' || name.trim() === '') {
        return res.status(400).json({
            success: false,
            error: '`name` is required.',
        });
    }

    // Find the current maximum position to append at the end
    const { rows: maxRows } = await pool.query(
        `SELECT COALESCE(MAX(position), -1) AS max_pos
     FROM pipeline_stages
     WHERE tenant_id = $1 AND module_id = $2`,
        [tenantId, moduleId]
    );

    const nextPosition = maxRows[0].max_pos + 1;

    const { rows } = await pool.query(
        `INSERT INTO pipeline_stages (tenant_id, module_id, name, position)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
        [tenantId, moduleId, name.trim(), nextPosition]
    );

    res.status(201).json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  PATCH /api/stages/:stageId
//  Allows renaming a stage or updating its position (drag-to-reorder).
//
//  Body: { "name": "New Name", "position": 2 }
// ─────────────────────────────────────────────────────────────
router.patch('/:stageId', async (req, res) => {
    const { stageId } = req.params;
    const { tenantId } = req;
    const { name, position } = req.body;

    if (name === undefined && position === undefined) {
        return res.status(400).json({
            success: false,
            error: 'Provide at least `name` or `position` to update.',
        });
    }

    const setClauses = [];
    const params = [tenantId, stageId];
    let paramIndex = 3;

    if (name !== undefined) {
        setClauses.push(`name = $${paramIndex}`);
        params.push(name.trim());
        paramIndex++;
    }

    if (position !== undefined) {
        setClauses.push(`position = $${paramIndex}`);
        params.push(position);
        paramIndex++;
    }

    const { rows } = await pool.query(
        `UPDATE pipeline_stages
     SET ${setClauses.join(', ')}
     WHERE tenant_id = $1 AND id = $2
     RETURNING *`,
        params
    );

    if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Stage not found.' });
    }

    res.json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  DELETE /api/stages/:stageId
//  Deletes a stage. Records in this stage will have stage_id SET NULL.
// ─────────────────────────────────────────────────────────────
router.delete('/:stageId', async (req, res) => {
    const { stageId } = req.params;
    const { tenantId } = req;

    const { rowCount } = await pool.query(
        `DELETE FROM pipeline_stages WHERE id = $1 AND tenant_id = $2`,
        [stageId, tenantId]
    );

    if (rowCount === 0) {
        return res.status(404).json({ success: false, error: 'Stage not found.' });
    }

    res.json({ success: true, message: 'Stage deleted.' });
});

module.exports = router;
