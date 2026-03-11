const express = require('express');
const router = express.Router();
const { google } = require('googleapis');
const db = require('../db');

function getFrontendUrl() {
    return (process.env.FRONTEND_URL || process.env.CORS_ORIGIN || 'http://localhost:3000').replace(/\/$/, '');
}

function getCallbackUrl() {
    return (process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3001/auth/google/callback').replace(/\/$/, '');
}

function buildFrontendRedirect(params) {
    const url = new URL(`${getFrontendUrl()}/`);
    Object.entries(params).forEach(([key, value]) => {
        if (value) url.searchParams.set(key, value);
    });
    return url.toString();
}

function getOauth2Client() {
    return new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        getCallbackUrl()
    );
}

// 1. Redirect to Google Consent Screen
router.get('/', (req, res) => {
    const tenantId = req.query.tenantId;
    if (!tenantId) {
        return res.status(400).send('Missing tenantId');
    }

    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return res.status(500).send('Google OAuth is not configured on the server.');
    }

    const oauth2Client = getOauth2Client();
    const url = oauth2Client.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: [
            'https://www.googleapis.com/auth/userinfo.email',
            'https://www.googleapis.com/auth/userinfo.profile',
            'https://www.googleapis.com/auth/gmail.readonly'
        ],
        state: tenantId
    });

    res.redirect(url);
});

// 2. Callback from Google
router.get('/callback', async (req, res) => {
    const { code, state, error } = req.query;

    if (error) {
        console.error('Callback error:', error);
        return res.redirect(buildFrontendRedirect({
            settings: 'true',
            error: 'oauth_rejected',
            reason: String(error),
        }));
    }

    if (!code || !state) {
        return res.status(400).send('Missing code or state (tenantId)');
    }

    try {
        const oauth2Client = getOauth2Client();
        const { tokens } = await oauth2Client.getToken(code);

        // Set tokens to get the user's email
        oauth2Client.setCredentials(tokens);
        const oauth2 = google.oauth2({ auth: oauth2Client, version: 'v2' });
        const userInfo = await oauth2.userinfo.get();

        const googleEmail = userInfo.data.email;
        const tenantId = state; // The state parameter was the tenantId

        // 3. Save to database
        // Ensure the tenant exists in the DB first (since the frontend uses localStorage for now)
        await db.query(`INSERT INTO tenants (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [tenantId, 'Tenant ' + tenantId]);

        await db.query(
            `INSERT INTO tenant_integrations (tenant_id, google_access_token, google_refresh_token, google_email, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (tenant_id) DO UPDATE 
       SET google_access_token = EXCLUDED.google_access_token,
           google_refresh_token = COALESCE(EXCLUDED.google_refresh_token, tenant_integrations.google_refresh_token),
           google_email = EXCLUDED.google_email,
           updated_at = NOW()`,
            [tenantId, tokens.access_token, tokens.refresh_token, googleEmail]
        );

        // 4. Redirect back to frontend
        res.redirect(buildFrontendRedirect({
            settings: 'true',
            success: 'google_connected',
        }));
    } catch (err) {
        console.error('Error during Google callback:', err);
        const reason = err && typeof err === 'object' && 'message' in err
            ? String(err.message)
            : 'oauth_failed';
        res.redirect(buildFrontendRedirect({
            settings: 'true',
            error: 'oauth_failed',
            reason,
        }));
    }
});

module.exports = router;
