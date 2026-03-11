const express = require('express');
const router = express.Router();
const db = require('../db');

// Create a new task
router.post('/', async (req, res) => {
    const tenantId = req.tenantId; // Use tenantId attached by middleware
    const { title, description, due_date, status, record_id, assigned_to } = req.body;

    if (!title) {
        return res.status(400).json({ error: 'Title is required' });
    }

    const result = await db.query(
        `INSERT INTO tasks 
            (tenant_id, title, description, due_date, status, record_id, assigned_to)
         VALUES ($1, $2, $3, $4, COALESCE($5, 'pending'), $6, $7)
         RETURNING *`,
        [tenantId, title, description || null, due_date || null, status || null, record_id || null, assigned_to || null]
    );
    res.status(201).json(result.rows[0]);
});

// Get all tasks for a tenant
router.get('/', async (req, res) => {
    const tenantId = req.headers['x-tenant-id'];
    const recordId = req.query.recordId;

    if (!tenantId) {
        return res.status(401).json({ error: 'Missing x-tenant-id' });
    }

    try {
        let query = 'SELECT * FROM tasks WHERE tenant_id = $1';
        const params = [tenantId];

        if (recordId) {
            query += ' AND record_id = $2';
            params.push(recordId);
        }

        query += ' ORDER BY due_date ASC NULLS LAST, created_at DESC';

        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (err) {
        console.error('Error fetching tasks:', err);
        res.status(500).json({ error: 'Failed to fetch tasks' });
    }
});

// Update a task
router.put('/:id', async (req, res) => {
    const tenantId = req.headers['x-tenant-id'];
    const { id } = req.params;
    const { title, description, due_date, status, assigned_to } = req.body;

    if (!tenantId) {
        return res.status(401).json({ error: 'Missing x-tenant-id' });
    }

    try {
        const fields = [];
        const values = [];
        let paramIdx = 1;

        if (req.body.title !== undefined) {
            fields.push(`title = $${paramIdx++}`);
            values.push(req.body.title);
        }
        if (req.body.description !== undefined) {
            fields.push(`description = $${paramIdx++}`);
            values.push(req.body.description);
        }
        if (req.body.due_date !== undefined) {
            fields.push(`due_date = $${paramIdx++}`);
            values.push(req.body.due_date);
        }
        if (req.body.status !== undefined) {
            fields.push(`status = $${paramIdx++}`);
            values.push(req.body.status);
        }
        if (req.body.assigned_to !== undefined) {
            fields.push(`assigned_to = $${paramIdx++}`);
            values.push(req.body.assigned_to);
        }

        if (fields.length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        fields.push(`updated_at = NOW()`);

        values.push(id, tenantId);

        const query = `
            UPDATE tasks
            SET ${fields.join(', ')}
            WHERE id = $${paramIdx++} AND tenant_id = $${paramIdx}
            RETURNING *
        `;

        const result = await db.query(query, values);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Task not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Error updating task:', err);
        res.status(500).json({ error: 'Failed to update task' });
    }
});

// Delete a task
router.delete('/:id', async (req, res) => {
    const tenantId = req.headers['x-tenant-id'];
    const { id } = req.params;

    if (!tenantId) {
        return res.status(401).json({ error: 'Missing x-tenant-id' });
    }

    try {
        const result = await db.query(
            'DELETE FROM tasks WHERE id = $1 AND tenant_id = $2 RETURNING id',
            [id, tenantId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Task not found' });
        }
        res.status(204).send();
    } catch (err) {
        console.error('Error deleting task:', err);
        res.status(500).json({ error: 'Failed to delete task' });
    }
});

module.exports = router;
