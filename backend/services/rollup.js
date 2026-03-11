// ============================================================
//  services/rollup.js – Calculated Rollup Fields
//
//  Fixed: field keys in JSONB are field IDs (e.g. "field-1741517..."),
//  NOT field names. So we can't look for data->>'monto' directly.
//
//  New strategy: sum ALL numeric values found in JSONB of records
//  from the Opportunities module that have any string value matching
//  the contact name. This is field-name-agnostic.
// ============================================================

const pool = require('../db');

/**
 * Compute the total deal value for a given contact record.
 * Sums ALL numeric fields in matching Opportunities records.
 *
 * @param {string} tenantId
 * @param {string} recordId - contact/lead record to update
 * @param {string} recordName - name to search for in Opportunities
 */
async function computeRollupForRecord(tenantId, recordId, recordName) {
    if (!recordName || recordName.trim().length < 2) return;

    try {
        // Step 1: Find the Opportunities module for this tenant
        const moduleRes = await pool.query(
            `SELECT id FROM modules 
             WHERE tenant_id = $1 
               AND (LOWER(name) = 'oportunidades' OR LOWER(name) = 'opportunities' OR LOWER(name) = 'deals')
             LIMIT 1`,
            [tenantId]
        );

        if (moduleRes.rows.length === 0) {
            console.log(`[Rollup] No Opportunities module found for tenant ${tenantId}`);
            return;
        }

        const opportunitiesModuleId = moduleRes.rows[0].id;

        // Step 2: Get all Opportunity records that mention the contact name in ANY field
        const oppsRes = await pool.query(
            `SELECT id, data
             FROM records
             WHERE tenant_id = $1
               AND module_id = $2
               AND data::text ILIKE $3`,
            [tenantId, opportunitiesModuleId, `%${recordName}%`]
        );

        console.log(`[Rollup] Found ${oppsRes.rows.length} opportunity records matching "${recordName}"`);

        // Step 3: For each matching record, sum ALL numeric Values in the JSONB
        // (field IDs are unknown, we just look at values)
        let totalDealValue = 0;
        for (const opp of oppsRes.rows) {
            for (const val of Object.values(opp.data)) {
                // Skip enrichment fields (_prefixed) and strings that look like email/url
                if (typeof val === 'number' && !isNaN(val) && val > 0) {
                    totalDealValue += val;
                } else if (typeof val === 'string' && /^\d+(\.\d+)?$/.test(val.trim())) {
                    // Numeric string like "1500" or "1500.50"
                    totalDealValue += parseFloat(val);
                }
            }
        }

        console.log(`[Rollup] Computed total_deal_value=${totalDealValue} for record ${recordId} (${recordName})`);

        // Step 4: Write back into the contact record's JSONB
        await pool.query(
            `UPDATE records
             SET data = data || $1::jsonb
             WHERE id = $2 AND tenant_id = $3`,
            [JSON.stringify({ _total_deal_value: totalDealValue }), recordId, tenantId]
        );

        console.log(`[Rollup] ✅ Updated _total_deal_value=${totalDealValue} for record ${recordId}`);
    } catch (err) {
        console.error(`[Rollup] Error computing rollup for record ${recordId}:`, err.message);
    }
}

/**
 * Trigger rollup recomputation for all contacts possibly affected
 * by a change in the Opportunities module.
 *
 * @param {string} tenantId
 * @param {string} changedModuleId
 * @param {object} opportunityData - JSONB data of the changed record
 */
async function recomputeAffectedRollups(tenantId, changedModuleId, opportunityData) {
    if (!opportunityData) return;

    try {
        // Only trigger if the changed record is from an Opportunities-type module
        const modCheck = await pool.query(
            `SELECT id FROM modules
             WHERE id = $1 AND tenant_id = $2
               AND (LOWER(name) = 'oportunidades' OR LOWER(name) = 'opportunities' OR LOWER(name) = 'deals')`,
            [changedModuleId, tenantId]
        );

        if (modCheck.rows.length === 0) return; // Not an Opportunities module, skip

        // Extract candidate contact names from the opportunity's JSONB string values
        const candidateNames = Object.values(opportunityData)
            .filter(v =>
                typeof v === 'string' &&
                v.length > 1 &&
                v.length < 200 &&
                !v.includes('@') &&
                !v.startsWith('http') &&
                !v.startsWith('_')
            );

        if (candidateNames.length === 0) return;

        // Find contacts that match any of the candidate names
        for (const name of candidateNames) {
            const contactsRes = await pool.query(
                `SELECT r.id, r.data
                 FROM records r
                 JOIN modules m ON r.module_id = m.id
                 WHERE r.tenant_id = $1
                   AND (LOWER(m.name) IN ('contactos', 'contacts', 'clientes', 'leads'))
                   AND r.data::text ILIKE $2
                 LIMIT 10`,
                [tenantId, `%${name}%`]
            );

            for (const contact of contactsRes.rows) {
                // Find the name value in the contact's JSONB (any string that's not an email)
                const contactName = Object.values(contact.data)
                    .find(v => typeof v === 'string' && v.length > 1 && !v.includes('@') && !v.startsWith('http'))
                    || name;

                await computeRollupForRecord(tenantId, contact.id, String(contactName));
            }
        }
    } catch (err) {
        console.error(`[Rollup] Error recomputing affected rollups:`, err.message);
    }
}

module.exports = { computeRollupForRecord, recomputeAffectedRollups };
