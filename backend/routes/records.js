// ============================================================
//  routes/records.js – Dynamic Records API
//
//  Records are the core data entity in the CRM. Each record
//  belongs to a module (e.g., "Contacts") and stores all
//  its custom fields inside the `data` JSONB column.
//
//  Endpoints:
//    GET    /api/modules/:moduleId/records  → list records
//    POST   /api/modules/:moduleId/records  → create a record
//    PATCH  /api/records/:recordId          → update fields / stage
// ============================================================

const express = require('express');
const router = express.Router({ mergeParams: true }); // mergeParams lets us access :moduleId from parent
const pool = require('../db');
const { enrichRecord } = require('../services/enrichment');
const { computeRollupForRecord, recomputeAffectedRollups } = require('../services/rollup');

function extractEmailsFromRecordData(data) {
    if (!data || typeof data !== 'object') return [];

    return Array.from(
        new Set(
            Object.values(data)
                .filter((value) => typeof value === 'string')
                .map((value) => value.trim().toLowerCase())
                .filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
        )
    );
}

// ─────────────────────────────────────────────────────────────
//  GET /api/modules/:moduleId/records
//  Returns all records for a given module, filtered by tenant.
//
//  Optional query params:
//    ?stage_id=<UUID>      → filter by Kanban stage
//    ?search=<string>      → full-text search inside JSONB data
// ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
    const { moduleId } = req.params;
    const { tenantId } = req;
    const { stage_id, search } = req.query;

    // Build query dynamically based on optional filters
    let query = `
    SELECT
      r.id,
      r.module_id,
      r.stage_id,
      r.data,
      r.created_at,
      ps.name AS stage_name
    FROM records r
    LEFT JOIN pipeline_stages ps ON r.stage_id = ps.id
    WHERE r.tenant_id = $1
      AND r.module_id = $2
  `;
    const params = [tenantId, moduleId];
    let paramIndex = 3;

    // Optional: filter by stage (for Kanban column rendering)
    if (stage_id) {
        query += ` AND r.stage_id = $${paramIndex}`;
        params.push(stage_id);
        paramIndex++;
    }

    // Optional: text search across all JSONB values
    // Uses the GIN index for performance.
    // Casts JSONB to text and uses case-insensitive ILIKE.
    if (search) {
        query += ` AND r.data::text ILIKE $${paramIndex}`;
        params.push(`%${search}%`);
        paramIndex++;
    }

    query += ' ORDER BY r.created_at DESC';

    const { rows } = await pool.query(query, params);

    res.json({ success: true, count: rows.length, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  POST /api/modules/:moduleId/records
//  Creates a new record. The request body becomes the `data` JSONB.
//
//  Body example:
//  {
//    "stage_id": "uuid-of-stage",   // optional, for Kanban
//    "data": {
//      "Name": "Acme Corp",
//      "Phone": "555-1234",
//      "Is Active": true,
//      "Revenue": 250000
//    }
//  }
// ─────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
    const { moduleId } = req.params;
    const { tenantId } = req;
    const { stage_id = null, data = {} } = req.body;

    if (typeof data !== 'object' || Array.isArray(data)) {
        return res.status(400).json({
            success: false,
            error: '`data` must be a JSON object.',
        });
    }

    const { rows } = await pool.query(
        `INSERT INTO records (tenant_id, module_id, stage_id, data)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
        [tenantId, moduleId, stage_id, JSON.stringify(data)]
    );

    const newRecord = rows[0];

    // ── Feature 2: Data Enrichment (async, non-blocking) ──────
    enrichRecord(newRecord.id, tenantId).catch(err =>
        console.error('[Enrichment] Background enrichment failed:', err.message)
    );

    // ── Feature 3: Rollup – recompute if this is an Opportunities record ──
    recomputeAffectedRollups(tenantId, moduleId, data).catch(err =>
        console.error('[Rollup] Background rollup failed:', err.message)
    );

    res.status(201).json({ success: true, data: newRecord });
});

// ─────────────────────────────────────────────────────────────
//  PATCH /api/records/:recordId
//  Partially updates a record. Supports two operations:
//
//  1. JSONB merge-patch on `data`:
//     Uses PostgreSQL's `||` operator to merge new fields into
//     the existing JSONB without overwriting untouched fields.
//     This powers the frontend's Inline Editing feature.
//
//  2. Moving a record to a different Kanban stage (stage_id).
//
//  Body example (all fields optional):
//  {
//    "stage_id": "new-stage-uuid",
//    "data": { "Phone": "999-9999" }   // only updated fields
//  }
// ─────────────────────────────────────────────────────────────
router.patch('/:recordId', async (req, res) => {
    const { recordId } = req.params;
    const { tenantId } = req;
    const { stage_id, data } = req.body;

    // We require at least one of the two updatable fields
    if (data === undefined && stage_id === undefined) {
        return res.status(400).json({
            success: false,
            error: 'Provide at least `data` or `stage_id` to update.',
        });
    }

    // Build SET clause dynamically based on what was provided
    const setClauses = [];
    const params = [tenantId, recordId];
    let paramIndex = 3;

    if (data !== undefined) {
        // The JSONB `||` operator merges keys: existing keys not in $N are kept.
        // Example: existing {"Name":"A","Phone":"1"} || {"Phone":"2"} = {"Name":"A","Phone":"2"}
        setClauses.push(`data = data || $${paramIndex}::jsonb`);
        params.push(JSON.stringify(data));
        paramIndex++;
    }

    if (stage_id !== undefined) {
        // Allows null (to remove from Kanban) or a valid UUID
        setClauses.push(`stage_id = $${paramIndex}`);
        params.push(stage_id);
        paramIndex++;
    }

    const query = `
    UPDATE records
    SET ${setClauses.join(', ')}
    WHERE tenant_id = $1
      AND id = $2
    RETURNING *
  `;

    const { rows } = await pool.query(query, params);

    if (rows.length === 0) {
        return res.status(404).json({
            success: false,
            error: 'Record not found or does not belong to this tenant.',
        });
    }

    // ── Feature 3: Rollup recompute on update ─────────────────
    if (data !== undefined) {
        const { module_id: updatedModuleId } = rows[0];
        recomputeAffectedRollups(tenantId, updatedModuleId, rows[0].data).catch(err =>
            console.error('[Rollup] Background rollup update failed:', err.message)
        );

        // ── Feature 2: Re-enrich if data was updated (e.g. email changed) ──
        enrichRecord(rows[0].id, tenantId).catch(err =>
            console.error('[Enrichment] Background re-enrichment failed:', err.message)
        );
    }

    res.json({ success: true, data: rows[0] });
});

// ─────────────────────────────────────────────────────────────
//  DELETE /api/records/:recordId
//  Hard-deletes a record and cascades to its activities.
// ─────────────────────────────────────────────────────────────
router.delete('/:recordId', async (req, res) => {
    const { recordId } = req.params;
    const { tenantId } = req;

    // Get the record data before deleting so we can recompute rollups
    const beforeDelete = await pool.query(
        `SELECT module_id, data FROM records WHERE id = $1 AND tenant_id = $2`,
        [recordId, tenantId]
    );

    const { rowCount } = await pool.query(
        `DELETE FROM records WHERE id = $1 AND tenant_id = $2`,
        [recordId, tenantId]
    );

    if (rowCount === 0) {
        return res.status(404).json({
            success: false,
            error: 'Record not found or does not belong to this tenant.',
        });
    }

    // ── Feature 3: Recompute rollup after deletion ────────────
    if (beforeDelete.rows.length > 0) {
        const { module_id: deletedModuleId, data: deletedData } = beforeDelete.rows[0];
        recomputeAffectedRollups(tenantId, deletedModuleId, deletedData).catch(err =>
            console.error('[Rollup] Background rollup delete failed:', err.message)
        );
    }

    res.json({ success: true, message: 'Record deleted.' });
});

// ─────────────────────────────────────────────────────────────
//  GET /api/records/:recordId/emails
//  Returns recent Gmail notifications linked to this record's email fields.
// ─────────────────────────────────────────────────────────────
router.get('/:recordId/emails', async (req, res) => {
    const { recordId } = req.params;
    const { tenantId } = req;

    const recordRes = await pool.query(
        `SELECT data
         FROM records
         WHERE id = $1 AND tenant_id = $2`,
        [recordId, tenantId]
    );

    if (recordRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
    }

    const emails = extractEmailsFromRecordData(recordRes.rows[0].data);
    if (emails.length === 0) {
        return res.json({ success: true, count: 0, data: [] });
    }

    const { rows } = await pool.query(
        `SELECT id, sender_name, sender_email, subject, received_at, is_read
         FROM notifications
         WHERE tenant_id = $1
           AND lower(sender_email) = ANY($2::text[])
         ORDER BY received_at DESC
         LIMIT 20`,
        [tenantId, emails]
    );

    res.json({ success: true, count: rows.length, data: rows });
});

// ─────────────────────────────────────────────────────────────
//  GET /api/records/:recordId/rollup
//  Returns the current _total_deal_value for a contact record,
//  and triggers an on-demand recompute before returning.
// ─────────────────────────────────────────────────────────────
router.get('/:recordId/rollup', async (req, res) => {
    const { recordId } = req.params;
    const { tenantId } = req;

    const recordRes = await pool.query(
        `SELECT data FROM records WHERE id = $1 AND tenant_id = $2`,
        [recordId, tenantId]
    );

    if (recordRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
    }

    const recordData = recordRes.rows[0].data;
    const recordName = recordData.name || recordData.nombre || null;

    // Trigger a fresh recompute
    if (recordName) {
        await computeRollupForRecord(tenantId, recordId, recordName);
    }

    // Fetch the updated record
    const updatedRes = await pool.query(
        `SELECT data FROM records WHERE id = $1 AND tenant_id = $2`,
        [recordId, tenantId]
    );

    const updatedData = updatedRes.rows[0].data;

    res.json({
        success: true,
        record_id: recordId,
        total_deal_value: updatedData._total_deal_value ?? null,
        enriched: !!updatedData._domain,
        domain: updatedData._domain ?? null,
        logo: updatedData._logo ?? null,
    });
});

module.exports = router;
