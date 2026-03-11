const db = require('../db');

const tenantAuth = async (req, res, next) => {
    const tenantId = req.headers['x-tenant-id'];

    if (!tenantId) {
        return res.status(401).json({
            success: false,
            error: 'Missing required header: x-tenant-id',
        });
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(tenantId)) {
        return res.status(400).json({
            success: false,
            error: 'Invalid x-tenant-id format.',
        });
    }

    try {
        // Auto-register tenant if it's coming from a new local registration
        await db.query(
            'INSERT INTO tenants (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
            [tenantId, `Tenant ${tenantId.substring(0, 8)}`]
        );

        req.tenantId = tenantId;
        next();
    } catch (err) {
        console.error('❌ tenantAuth error:', err);
        res.status(500).json({ success: false, error: 'Internal server error' });
    }
};

module.exports = tenantAuth;
