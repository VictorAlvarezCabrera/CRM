const express = require('express');
const router = express.Router();
const { google } = require('googleapis');
const db = require('../db');

// Route handlers for /api/google

// Check Integration Status
router.get('/status', async (req, res) => {
    const tenantId = req.headers['x-tenant-id'];

    if (!tenantId) {
        return res.status(400).json({ success: false, error: 'Missing x-tenant-id' });
    }

    try {
        const result = await db.query(
            'SELECT google_email, last_synced_at FROM tenant_integrations WHERE tenant_id = $1',
            [tenantId]
        );

        if (result.rows.length === 0 || !result.rows[0].google_email) {
            return res.json({ connected: false });
        }

        res.json({
            connected: true,
            email: result.rows[0].google_email,
            lastSyncedAt: result.rows[0].last_synced_at
        });
    } catch (error) {
        console.error('Error fetching google status:', error);
        res.status(500).json({ success: false, error: 'Internal error' });
    }
});

// Disconnect Integration
router.post('/disconnect', async (req, res) => {
    const tenantId = req.headers['x-tenant-id'];

    if (!tenantId) {
        return res.status(400).json({ success: false, error: 'Missing x-tenant-id' });
    }

    try {
        await db.query(
            `UPDATE tenant_integrations 
       SET google_access_token = NULL, google_refresh_token = NULL, google_email = NULL 
       WHERE tenant_id = $1`,
            [tenantId]
        );

        res.json({ success: true });
    } catch (error) {
        console.error('Error disconnecting google:', error);
        res.status(500).json({ success: false, error: 'Internal error' });
    }
});

module.exports = router;
