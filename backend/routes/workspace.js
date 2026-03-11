const express = require('express');
const router = express.Router();
const db = require('../db');

function normalizeAccessCode(code) {
    return String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateAccessCode(length = 8) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < length; i += 1) {
        code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
}

function normalizeMembershipAccessLevel(value) {
    return value === 'view' ? 'view' : 'edit';
}

function getRequesterIdentity(req) {
    return {
        userId: req.body?.userId ? String(req.body.userId) : req.query?.userId ? String(req.query.userId) : null,
        userEmail: req.body?.userEmail
            ? String(req.body.userEmail).trim().toLowerCase()
            : req.query?.userEmail
                ? String(req.query.userEmail).trim().toLowerCase()
                : null,
    };
}

function isFolderOwner(folder, requester) {
    if (!folder) return false;

    return Boolean(
        (folder.created_by_user_id && requester.userId && folder.created_by_user_id === requester.userId) ||
        (folder.created_by_email && requester.userEmail && folder.created_by_email === requester.userEmail)
    );
}

async function ensureFolderAccessCode(client, folderId) {
    const existing = await client.query(
        `SELECT access_code, access_code_expires_at, access_level FROM module_folders WHERE id = $1`,
        [folderId]
    );

    if (existing.rows.length === 0) {
        throw new Error('Folder not found.');
    }

    if (
        existing.rows[0].access_code &&
        existing.rows[0].access_code_expires_at &&
        new Date(existing.rows[0].access_code_expires_at) > new Date()
    ) {
        return {
            accessCode: existing.rows[0].access_code,
            expiresAt: existing.rows[0].access_code_expires_at,
            accessLevel: existing.rows[0].access_level || 'edit',
        };
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = generateAccessCode();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        try {
            await client.query(
                `UPDATE module_folders
                 SET access_code = $1, access_code_expires_at = $2
                 WHERE id = $3`,
                [code, expiresAt.toISOString(), folderId]
            );
            return {
                accessCode: code,
                expiresAt: expiresAt.toISOString(),
                accessLevel: existing.rows[0].access_level || 'edit',
            };
        } catch (err) {
            if (err.code !== '23505') throw err;
        }
    }

    throw new Error('Failed to generate folder access code.');
}

router.post('/join-folder', async (req, res) => {
    const accessCode = normalizeAccessCode(req.body?.accessCode);
    const userId = req.body?.userId ? String(req.body.userId) : null;
    const userEmail = req.body?.userEmail ? String(req.body.userEmail).trim().toLowerCase() : null;
    const userName = req.body?.userName ? String(req.body.userName).trim() : null;

    if (!accessCode) {
        return res.status(400).json({ success: false, error: 'Código de carpeta obligatorio.' });
    }

    const result = await db.query(
        `SELECT mf.id, mf.name, mf.tenant_id, mf.module_ids, mf.access_code, t.name AS tenant_name
                , mf.access_code_expires_at
                , mf.access_level
         FROM module_folders mf
         JOIN tenants t ON t.id = mf.tenant_id
         WHERE mf.access_code = $1`,
        [accessCode]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Código de carpeta no válido.' });
    }

    const row = result.rows[0];
    if (!row.access_code_expires_at || new Date(row.access_code_expires_at) <= new Date()) {
        return res.status(410).json({ success: false, error: 'El código de carpeta ha expirado.' });
    }

    let accessLevel = row.access_level || 'edit';

    if (userEmail) {
        const membershipRes = await db.query(
            `INSERT INTO folder_memberships (folder_id, tenant_id, user_id, user_email, user_name, access_level)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (folder_id, user_email)
             DO UPDATE SET
               user_id = EXCLUDED.user_id,
               user_name = EXCLUDED.user_name,
               updated_at = NOW()
             RETURNING id, access_level`,
            [row.id, row.tenant_id, userId, userEmail, userName, accessLevel]
        );

        accessLevel = membershipRes.rows[0]?.access_level || accessLevel;
    }

    res.json({
        success: true,
        data: {
            tenantId: row.tenant_id,
            tenantName: row.tenant_name,
            folderId: row.id,
            folderName: row.name,
            moduleIds: Array.isArray(row.module_ids) ? row.module_ids : [],
            accessCode: row.access_code,
            expiresAt: row.access_code_expires_at,
            accessLevel,
        },
    });
});

router.get('/folders', async (req, res) => {
    const { tenantId } = req;
    const requester = getRequesterIdentity(req);

    if (!tenantId) {
        return res.status(401).json({ success: false, error: 'Missing tenant context.' });
    }

    const client = await db.connect();

    try {
        const { rows } = await client.query(
            `SELECT id, name, module_ids, is_open, access_code, access_code_expires_at, access_level,
                    created_by_user_id, created_by_email
             FROM module_folders
             WHERE tenant_id = $1
             ORDER BY created_at ASC`,
            [tenantId]
        );

        const data = rows.map((row) => ({
            id: row.id,
            name: row.name,
            moduleIds: Array.isArray(row.module_ids) ? row.module_ids : [],
            isOpen: row.is_open,
            accessCode: isFolderOwner(row, requester) ? row.access_code : null,
            expiresAt: isFolderOwner(row, requester) ? row.access_code_expires_at : null,
            accessLevel: row.access_level || 'edit',
            createdByUserId: row.created_by_user_id,
            createdByEmail: row.created_by_email,
        }))

        res.json({ success: true, data });
    } finally {
        client.release();
    }
});

router.post('/folders/:folderId/share-code', async (req, res) => {
    const { tenantId } = req;
    const { folderId } = req.params;
    const requestedAccessLevel = req.body?.accessLevel === 'view' ? 'view' : 'edit';
    const requester = getRequesterIdentity(req);

    if (!tenantId) {
        return res.status(401).json({ success: false, error: 'Missing tenant context.' });
    }

    const client = await db.connect();
    try {
        const folderRes = await client.query(
            `SELECT id, name, created_by_user_id, created_by_email
             FROM module_folders
             WHERE tenant_id = $1 AND id = $2`,
            [tenantId, folderId]
        );

        if (folderRes.rows.length === 0) {
            return res.status(404).json({ success: false, error: 'Carpeta no encontrada.' });
        }

        if (!isFolderOwner(folderRes.rows[0], requester)) {
            return res.status(403).json({ success: false, error: 'Solo el creador puede configurar esta carpeta.' });
        }

        await client.query(
            `UPDATE module_folders
             SET access_level = $1
             WHERE tenant_id = $2 AND id = $3`,
            [requestedAccessLevel, tenantId, folderId]
        );

        const shareCode = await ensureFolderAccessCode(client, folderId);
        res.json({
            success: true,
            data: {
                folderId,
                folderName: folderRes.rows[0].name,
                accessCode: shareCode.accessCode,
                expiresAt: shareCode.expiresAt,
                accessLevel: requestedAccessLevel,
            },
        });
    } finally {
        client.release();
    }
});

router.get('/folders/:folderId/members', async (req, res) => {
    const { tenantId } = req;
    const { folderId } = req.params;
    const requester = getRequesterIdentity(req);

    if (!tenantId) {
        return res.status(401).json({ success: false, error: 'Missing tenant context.' });
    }

    const folderRes = await db.query(
        `SELECT created_by_user_id, created_by_email
         FROM module_folders
         WHERE tenant_id = $1 AND id = $2`,
        [tenantId, folderId]
    );

    if (folderRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Carpeta no encontrada.' });
    }

    if (!isFolderOwner(folderRes.rows[0], requester)) {
        return res.status(403).json({ success: false, error: 'Solo el creador puede ver los permisos de esta carpeta.' });
    }

    const { rows } = await db.query(
        `SELECT id, user_id, user_email, user_name, access_level, joined_at, updated_at
         FROM folder_memberships
         WHERE tenant_id = $1 AND folder_id = $2
         ORDER BY joined_at ASC`,
        [tenantId, folderId]
    );

    res.json({
        success: true,
        data: rows.map((row) => ({
            id: row.id,
            userId: row.user_id,
            email: row.user_email,
            name: row.user_name,
            accessLevel: row.access_level || 'edit',
            joinedAt: row.joined_at,
            updatedAt: row.updated_at,
        })),
    });
});

router.patch('/folders/:folderId/members/:memberId', async (req, res) => {
    const { tenantId } = req;
    const { folderId, memberId } = req.params;
    const accessLevel = normalizeMembershipAccessLevel(req.body?.accessLevel);
    const requester = getRequesterIdentity(req);

    if (!tenantId) {
        return res.status(401).json({ success: false, error: 'Missing tenant context.' });
    }

    const folderRes = await db.query(
        `SELECT created_by_user_id, created_by_email
         FROM module_folders
         WHERE tenant_id = $1 AND id = $2`,
        [tenantId, folderId]
    );

    if (folderRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Carpeta no encontrada.' });
    }

    if (!isFolderOwner(folderRes.rows[0], requester)) {
        return res.status(403).json({ success: false, error: 'Solo el creador puede cambiar permisos en esta carpeta.' });
    }

    const { rows } = await db.query(
        `UPDATE folder_memberships
         SET access_level = $1, updated_at = NOW()
         WHERE tenant_id = $2 AND folder_id = $3 AND id = $4
         RETURNING id, user_id, user_email, user_name, access_level, joined_at, updated_at`,
        [accessLevel, tenantId, folderId, memberId]
    );

    if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Usuario compartido no encontrado.' });
    }

    res.json({
        success: true,
        data: {
            id: rows[0].id,
            userId: rows[0].user_id,
            email: rows[0].user_email,
            name: rows[0].user_name,
            accessLevel: rows[0].access_level,
            joinedAt: rows[0].joined_at,
            updatedAt: rows[0].updated_at,
        },
    });
});

router.delete('/folders/:folderId/members/me', async (req, res) => {
    const { tenantId } = req;
    const { folderId } = req.params;
    const requester = getRequesterIdentity(req);

    if (!tenantId || !folderId || (!requester.userId && !requester.userEmail)) {
        return res.status(400).json({ success: false, error: 'Missing shared access context.' });
    }

    const { rowCount } = await db.query(
        `DELETE FROM folder_memberships
         WHERE tenant_id = $1
           AND folder_id = $2
           AND (
             ($3::varchar IS NOT NULL AND user_id = $3)
             OR ($4::varchar IS NOT NULL AND user_email = $4)
           )`,
        [tenantId, folderId, requester.userId, requester.userEmail]
    );

    if (rowCount === 0) {
        return res.status(404).json({ success: false, error: 'No se encontró acceso compartido para este usuario.' });
    }

    res.json({ success: true });
});

router.get('/my-access', async (req, res) => {
    const { tenantId } = req;
    const folderId = String(req.query?.folderId || '');
    const userId = req.query?.userId ? String(req.query.userId) : null;
    const userEmail = req.query?.userEmail ? String(req.query.userEmail).trim().toLowerCase() : null;

    if (!tenantId || !folderId || (!userId && !userEmail)) {
        return res.status(400).json({ success: false, error: 'Missing shared access context.' });
    }

    const membershipRes = await db.query(
        `SELECT access_level
         FROM folder_memberships
         WHERE tenant_id = $1
           AND folder_id = $2
           AND ($3::varchar IS NULL OR user_id = $3 OR user_id IS NULL)
           AND ($4::varchar IS NULL OR user_email = $4)
         ORDER BY updated_at DESC
         LIMIT 1`,
        [tenantId, folderId, userId, userEmail]
    );

    if (membershipRes.rows.length > 0) {
        return res.json({ success: true, data: { accessLevel: membershipRes.rows[0].access_level || 'edit' } });
    }

    const folderRes = await db.query(
        `SELECT access_level
         FROM module_folders
         WHERE tenant_id = $1 AND id = $2`,
        [tenantId, folderId]
    );

    if (folderRes.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Carpeta no encontrada.' });
    }

    res.json({ success: true, data: { accessLevel: folderRes.rows[0].access_level || 'edit' } });
});

router.put('/folders', async (req, res) => {
    const { tenantId } = req;
    const folders = Array.isArray(req.body?.folders) ? req.body.folders : null;
    const currentUserId = req.body?.currentUser?.id ? String(req.body.currentUser.id) : null;
    const currentUserEmail = req.body?.currentUser?.email
        ? String(req.body.currentUser.email).trim().toLowerCase()
        : null;

    if (!tenantId) {
        return res.status(401).json({ success: false, error: 'Missing tenant context.' });
    }

    if (!folders) {
        return res.status(400).json({ success: false, error: 'Formato de carpetas no válido.' });
    }

    const client = await db.connect();

    try {
        await client.query('BEGIN');

        const existingFolders = await client.query(
            `SELECT id, access_code, access_code_expires_at, access_level, created_by_user_id, created_by_email
             FROM module_folders
             WHERE tenant_id = $1`,
            [tenantId]
        );

        const accessCodeMap = new Map(existingFolders.rows.map((row) => [row.id, {
            accessCode: row.access_code,
            expiresAt: row.access_code_expires_at,
            accessLevel: row.access_level || 'edit',
            createdByUserId: row.created_by_user_id,
            createdByEmail: row.created_by_email,
        }]));
        const nextFolderIds = folders.map((folder) => folder.id);
        await client.query(
            `DELETE FROM module_folders
             WHERE tenant_id = $1
               AND NOT (id = ANY($2::uuid[]))`,
            [tenantId, nextFolderIds.length > 0 ? nextFolderIds : ['00000000-0000-0000-0000-000000000000']]
        );

        for (const folder of folders) {
            await client.query(
                `INSERT INTO module_folders (
                    id, tenant_id, name, module_ids, is_open, access_code, access_code_expires_at, access_level,
                    created_by_user_id, created_by_email
                 )
                 VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10)
                 ON CONFLICT (id) DO UPDATE SET
                   name = EXCLUDED.name,
                   module_ids = EXCLUDED.module_ids,
                   is_open = EXCLUDED.is_open,
                   access_code = EXCLUDED.access_code,
                   access_code_expires_at = EXCLUDED.access_code_expires_at,
                   access_level = EXCLUDED.access_level`,
                [
                    folder.id,
                    tenantId,
                    String(folder.name || '').trim(),
                    JSON.stringify(Array.isArray(folder.moduleIds) ? folder.moduleIds : []),
                    Boolean(folder.isOpen),
                    accessCodeMap.get(folder.id)?.accessCode || normalizeAccessCode(folder.accessCode) || null,
                    accessCodeMap.get(folder.id)?.expiresAt || null,
                    accessCodeMap.get(folder.id)?.accessLevel || (folder.accessLevel === 'view' ? 'view' : 'edit'),
                    accessCodeMap.get(folder.id)?.createdByUserId || currentUserId,
                    accessCodeMap.get(folder.id)?.createdByEmail || currentUserEmail,
                ]
            );
        }

        await client.query('COMMIT');
        res.json({ success: true });
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
});

module.exports = router;
