const express = require('express');
const router = express.Router();
const db = require('../db');
const { syncEmailsForTenant } = require('../cronJobs');

// Get all notifications for a tenant
router.get('/', async (req, res) => {
    try {
        const { tenantId } = req.query;
        if (!tenantId) {
            return res.status(400).json({ error: 'Missing tenantId' });
        }

        const result = await db.query(
            `SELECT * FROM notifications 
             WHERE tenant_id = $1 
             ORDER BY received_at DESC 
             LIMIT 50`,
            [tenantId]
        );

        res.json(result.rows);
    } catch (err) {
        console.error('Error fetching notifications:', err);
        res.status(500).json({ error: 'Failed to fetch notifications' });
    }
});

// Mark a single notification as read
router.put('/:id/read', async (req, res) => {
    try {
        const { id } = req.params;
        const { tenantId } = req.query;

        if (!tenantId) {
            return res.status(400).json({ error: 'Missing tenantId' });
        }

        await db.query(
            `UPDATE notifications 
             SET is_read = true 
             WHERE id = $1 AND tenant_id = $2`,
            [id, tenantId]
        );

        res.json({ success: true });
    } catch (err) {
        console.error('Error marking notification as read:', err);
        res.status(500).json({ error: 'Failed to update notification' });
    }
});

// Mark all notifications as read for a tenant
router.put('/read-all', async (req, res) => {
    try {
        const { tenantId } = req.query;

        if (!tenantId) {
            return res.status(400).json({ error: 'Missing tenantId' });
        }

        await db.query(
            `UPDATE notifications 
             SET is_read = true 
             WHERE tenant_id = $1 AND is_read = false`,
            [tenantId]
        );

        res.json({ success: true });
    } catch (err) {
        console.error('Error marking all notifications as read:', err);
        res.status(500).json({ error: 'Failed to update notifications' });
    }
});

// Manual sync trigger
router.post('/sync', async (req, res) => {
    try {
        const { tenantId } = req.query;

        if (!tenantId) {
            return res.status(400).json({ error: 'Missing tenantId' });
        }

        // Fetch the integration to sync
        const result = await db.query(
            `SELECT * FROM tenant_integrations WHERE tenant_id = $1 AND google_refresh_token IS NOT NULL`,
            [tenantId]
        );

        if (result.rows.length === 0) {
            return res.status(400).json({ error: 'No active Google integration found for this tenant.' });
        }

        const integration = result.rows[0];

        const syncResult = await syncEmailsForTenant(integration);

        res.json({ success: true, message: 'Sync completed', data: syncResult });
    } catch (err) {
        console.error('Error triggering sync:', err);
        res.status(500).json({ error: 'Failed to trigger sync' });
    }
});

// Delete a single notification
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { tenantId } = req;

        await db.query(
            `DELETE FROM notifications WHERE id = $1 AND tenant_id = $2`,
            [id, tenantId]
        );

        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting notification:', err);
        res.status(500).json({ error: 'Failed to delete notification' });
    }
});

// Delete all notifications for a tenant
router.delete('/', async (req, res) => {
    try {
        const { tenantId } = req;

        await db.query(
            `DELETE FROM notifications WHERE tenant_id = $1`,
            [tenantId]
        );

        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting all notifications:', err);
        res.status(500).json({ error: 'Failed to delete notifications' });
    }
});

// Search for a record matching a sender email
router.get('/find-record', async (req, res) => {
    try {
        const { tenantId } = req;
        const { email } = req.query;

        if (!email) return res.json({ success: false });

        const result = await db.query(
            `SELECT r.id, r.module_id, r.data
             FROM records r
             WHERE r.tenant_id = $1
               AND r.data::text ILIKE $2
             LIMIT 1`,
            [tenantId, `%${email}%`]
        );

        if (result.rows.length === 0) {
            return res.json({ success: false });
        }

        res.json({ success: true, data: result.rows[0] });
    } catch (err) {
        console.error('Error finding record:', err);
        res.status(500).json({ error: 'Failed to find record' });
    }
});

module.exports = router;
