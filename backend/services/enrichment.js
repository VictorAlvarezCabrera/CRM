// ============================================================
//  services/enrichment.js – Data Enrichment Service
//
//  When a new record is created with a field containing an email,
//  this service enriches the record's JSONB data with:
//    _logo       → company logo URL (from logo.dev, free, no key needed)
//    _domain     → the corporate domain extracted from the email
//    _enriched_at → ISO timestamp of when enrichment ran
//
//  If a CLEARBIT_API_KEY env var is set, it also fetches:
//    _industry   → industry label
//    _linkedin   → LinkedIn URL
//    _company    → company name from Clearbit
//
//  All enriched fields are prefixed with '_' to distinguish them
//  from user-defined fields and are shown as read-only in the UI.
// ============================================================

const pool = require('../db');

const CLEARBIT_API_KEY = process.env.CLEARBIT_API_KEY || null;

/**
 * Extract a domain from an email string.
 * Returns null for consumer domains (gmail, outlook, etc.)
 */
function extractCorporateDomain(email) {
    if (!email || typeof email !== 'string') return null;

    const match = email.match(/@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    if (!match) return null;

    const domain = match[1].toLowerCase();

    // Filter out common consumer email providers
    const consumerDomains = [
        'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.es',
        'hotmail.com', 'hotmail.es', 'outlook.com', 'outlook.es',
        'live.com', 'live.es', 'icloud.com', 'me.com', 'msn.com',
        'protonmail.com', 'zoho.com', 'aol.com'
    ];

    if (consumerDomains.includes(domain)) return null;

    return domain;
}

/**
 * Fetch company data from Clearbit Company API.
 * Only runs if CLEARBIT_API_KEY is set in environment.
 */
async function fetchClearbitData(domain) {
    if (!CLEARBIT_API_KEY) return null;

    try {
        const response = await fetch(
            `https://company.clearbit.com/v2/companies/find?domain=${domain}`,
            {
                headers: {
                    Authorization: `Bearer ${CLEARBIT_API_KEY}`
                },
                signal: AbortSignal.timeout(5000) // 5 second timeout
            }
        );

        if (!response.ok) return null;

        const data = await response.json();
        return {
            _company: data.name || null,
            _industry: data.category?.industry || null,
            _linkedin: data.linkedin?.handle ? `https://linkedin.com/company/${data.linkedin.handle}` : null,
        };
    } catch (err) {
        console.warn(`[Enrichment] Clearbit lookup failed for ${domain}:`, err.message);
        return null;
    }
}

/**
 * Main enrichment function. Looks up company data for the given record
 * and updates its JSONB with enriched fields.
 *
 * @param {string} recordId - The UUID of the record to enrich
 * @param {string} tenantId
 */
async function enrichRecord(recordId, tenantId) {
    try {
        // Get the current record data
        const res = await pool.query(
            `SELECT id, data FROM records WHERE id = $1 AND tenant_id = $2`,
            [recordId, tenantId]
        );

        if (res.rows.length === 0) return;

        const recordData = res.rows[0].data;

        // Find an email value inside the JSONB (any field value that looks like an email)
        let foundEmail = null;
        for (const value of Object.values(recordData)) {
            if (typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                foundEmail = value;
                break;
            }
        }

        if (!foundEmail) return; // No email field found, nothing to enrich

        const domain = extractCorporateDomain(foundEmail);
        if (!domain) return; // Consumer email, skip

        console.log(`[Enrichment] Enriching record ${recordId} with domain: ${domain}`);

        // Build enrichment data
        const enrichmentData = {
            _domain: domain,
            _logo: `https://img.logo.dev/${domain}?token=pk_X1yBhQBfS3a1KxJVvRu_HQ&retina=true`,
            _enriched_at: new Date().toISOString(),
        };

        // Try Clearbit if API key is available
        const clearbitData = await fetchClearbitData(domain);
        if (clearbitData) {
            Object.assign(enrichmentData, clearbitData);
        }

        // Write enrichment data back into the record's JSONB
        await pool.query(
            `UPDATE records
             SET data = data || $1::jsonb
             WHERE id = $2 AND tenant_id = $3`,
            [JSON.stringify(enrichmentData), recordId, tenantId]
        );

        console.log(`[Enrichment] Record ${recordId} enriched successfully with domain data for ${domain}`);
    } catch (err) {
        console.error(`[Enrichment] Error enriching record ${recordId}:`, err.message);
    }
}

module.exports = { enrichRecord };
