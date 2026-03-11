// ============================================================
//  routes/modules.js – CRM Modules API
//
//  Modules represent entity types created in the Module Builder
//  (e.g., "Contacts", "Companies", "Deals").
//
//  Endpoints:
//    GET  /api/modules            → list all modules for tenant
//    POST /api/modules            → create a new module
//    DELETE /api/modules/:id      → delete a module (+ cascades)
// ============================================================

const express = require('express');
const router = express.Router();
const pool = require('../db');

// ─────────────────────────────────────────────────────────────
//  GET /api/modules
//  Returns all modules belonging to the current tenant.
// ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
    const { tenantId } = req;

    const { rows } = await pool.query(
        `SELECT id, name, slug, icon, fields, created_at
     FROM modules
     WHERE tenant_id = $1
     ORDER BY name ASC`,
        [tenantId]
    );

    res.json({ success: true, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  GET /api/modules/:moduleId
//  Returns a single module by ID.
// ─────────────────────────────────────────────────────────────
router.get('/:moduleId', async (req, res) => {
    const { tenantId } = req;
    const { moduleId } = req.params;

    const { rows } = await pool.query(
        `SELECT id, name, slug, icon, fields, created_at
     FROM modules
     WHERE tenant_id = $1 AND id = $2`,
        [tenantId, moduleId]
    );

    if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Module not found.' });
    }

    res.json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  POST /api/modules
//  Creates a new module for the tenant (from the Module Builder).
//
//  Body: { "name": "Associations" }
// ─────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
    const { tenantId } = req;
    const { name, slug, icon, fields } = req.body;

    if (!name || typeof name !== 'string' || name.trim() === '') {
        return res.status(400).json({
            success: false,
            error: '`name` is required and must be a non-empty string.',
        });
    }

    const { rows } = await pool.query(
        `INSERT INTO modules (tenant_id, name, slug, icon, fields)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING *`,
        [
            tenantId,
            name.trim(),
            slug || name.trim().toLowerCase().replace(/\s+/g, '-'),
            icon || 'Box',
            JSON.stringify(Array.isArray(fields) ? fields : []),
        ]
    );

    res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/:moduleId', async (req, res) => {
    const { tenantId } = req;
    const { moduleId } = req.params;
    const { name, slug, icon, fields } = req.body;

    if (name === undefined && slug === undefined && icon === undefined && fields === undefined) {
        return res.status(400).json({ success: false, error: 'No fields to update.' });
    }

    const clauses = [];
    const params = [tenantId, moduleId];
    let index = 3;

    if (name !== undefined) {
        clauses.push(`name = $${index++}`);
        params.push(String(name).trim());
    }
    if (slug !== undefined) {
        clauses.push(`slug = $${index++}`);
        params.push(String(slug).trim());
    }
    if (icon !== undefined) {
        clauses.push(`icon = $${index++}`);
        params.push(String(icon).trim());
    }
    if (fields !== undefined) {
        clauses.push(`fields = $${index++}::jsonb`);
        params.push(JSON.stringify(Array.isArray(fields) ? fields : []));
    }

    const { rows } = await pool.query(
        `UPDATE modules
         SET ${clauses.join(', ')}
         WHERE tenant_id = $1 AND id = $2
         RETURNING *`,
        params
    );

    if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Module not found.' });
    }

    res.json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  DELETE /api/modules/:moduleId
//  Deletes a module. Due to CASCADE, all pipeline_stages and
//  records belonging to this module are also deleted.
// ─────────────────────────────────────────────────────────────
router.delete('/:moduleId', async (req, res) => {
    const { tenantId } = req;
    const { moduleId } = req.params;

    const { rowCount } = await pool.query(
        `DELETE FROM modules WHERE id = $1 AND tenant_id = $2`,
        [moduleId, tenantId]
    );

    if (rowCount === 0) {
        return res.status(404).json({ success: false, error: 'Module not found.' });
    }

    res.json({ success: true, message: 'Module and all related data deleted.' });
});

module.exports = router;
