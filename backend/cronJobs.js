const cron = require('node-cron');
const { google } = require('googleapis');
const db = require('./db');
const { Buffer } = require('buffer');

function getOauth2Client() {
    return new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3001/auth/google/callback'
    );
}

// Function to extract email address from strings like "John Doe <john@example.com>"
function extractEmail(headerValue) {
    if (!headerValue) return null;
    const match = headerValue.match(/<([^>]+)>/);
    if (match) return match[1].toLowerCase();
    return headerValue.trim().toLowerCase();
}

function extractSenderName(headerValue) {
    if (!headerValue) return null;

    const angleIndex = headerValue.indexOf('<');
    const rawName = angleIndex >= 0 ? headerValue.slice(0, angleIndex).trim() : '';
    const cleaned = rawName.replace(/^"|"$/g, '').trim();
    if (cleaned) return cleaned;

    const email = extractEmail(headerValue);
    if (!email) return null;

    return email.split('@')[0];
}

async function syncEmailsForTenant(integration) {
    const { tenant_id, google_access_token, google_refresh_token, last_synced_at } = integration;

    if (!google_refresh_token) {
        return { synced: false, reason: 'missing_refresh_token', matchedEmails: 0, fetchedMessages: 0 };
    }

    try {
        const oauth2Client = getOauth2Client();
        oauth2Client.setCredentials({
            access_token: google_access_token,
            refresh_token: google_refresh_token
        });

        const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

        // Construct query: Fetch messages newer than last sync, or last 24h if never synced
        let query = 'in:sent OR in:inbox';
        if (last_synced_at) {
            const msSinceEpoch = new Date(last_synced_at).getTime();
            query += ` after:${Math.floor(msSinceEpoch / 1000)}`;
        } else {
            // First time sync: just the last day
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            query += ` after:${Math.floor(yesterday.getTime() / 1000)}`;
        }

        const response = await gmail.users.messages.list({
            userId: 'me',
            q: query,
            maxResults: 50
        });

        const messages = response.data.messages || [];
        console.log(`[Gmail Sync Debug] Fetched ${messages.length} messages from query: ${query}`);

        if (messages.length === 0) {
            // Just update last_synced_at
            await db.query(`UPDATE tenant_integrations SET last_synced_at = NOW() WHERE tenant_id = $1`, [tenant_id]);
            return { synced: true, matchedEmails: 0, fetchedMessages: 0 };
        }

        // Step 1: Get all CRM records for this tenant that have an email field pattern
        // A simplistic approach mapping JSONB -> searching for values that look like emails
        const recordsRes = await db.query(
            `SELECT r.id as record_id, r.module_id, value as email_val
       FROM records r, jsonb_each_text(
           CASE WHEN jsonb_typeof(r.data) = 'object' THEN r.data ELSE '{}'::jsonb END
       )
       WHERE r.tenant_id = $1 AND value LIKE '%@%.%'`,
            [tenant_id]
        );

        const emailToRecordMap = {};
        recordsRes.rows.forEach(r => {
            emailToRecordMap[r.email_val.toLowerCase()] = { record_id: r.record_id, module_id: r.module_id };
        });

        console.log(`[Gmail Sync Debug] CRM Known emails to match against:`, Object.keys(emailToRecordMap));

        // Step 2: Fetch full email details and match
        let newActivitiesCount = 0;

        for (const msg of messages) {
            const msgData = await gmail.users.messages.get({
                userId: 'me',
                id: msg.id,
                format: 'metadata',
                metadataHeaders: ['From', 'To', 'Subject', 'Date']
            });

            const headers = msgData.data.payload?.headers || [];
            const fromHeader = headers.find(h => h.name === 'From')?.value;
            const toHeader = headers.find(h => h.name === 'To')?.value;
            const subject = headers.find(h => h.name === 'Subject')?.value || 'Sin asunto';

            const fromEmail = extractEmail(fromHeader);
            const toEmail = extractEmail(toHeader);

            console.log(`[Gmail Sync Debug] Checking Msg: From <${fromEmail}> To <${toEmail}>`);

            // Check if 'from' or 'to' matches a CRM record
            const match = emailToRecordMap[fromEmail] || emailToRecordMap[toEmail];

            if (match) {
                console.log(`[Gmail Sync Debug] Matched ${fromEmail || toEmail} with CRM record!`);
                // We found a match in the CRM! Let's insert an activity ONLY if we haven't already.
                // We can use the msg.id encoded in the content or as a unique check, but for simplicity
                // we'll insert a standard activity row. To prevent duplicates, we can check recent content.

                const contentStr = `Email reenviado vía integración Gmail:\nAsunto: ${subject}`;
                const existingCheck = await db.query(
                    `SELECT 1 FROM activities WHERE record_id = $1 AND content = $2 AND type = 'email'`,
                    [match.record_id, contentStr]
                );

                if (existingCheck.rows.length === 0) {
                    await db.query(
                        `INSERT INTO activities (tenant_id, record_id, type, content, created_at)
             VALUES ($1, $2, 'email', $3, NOW())`,
                        [tenant_id, match.record_id, contentStr]
                    );
                    newActivitiesCount++;

                    try {
                        const dateHeader = headers.find(h => h.name === 'Date')?.value;
                        const receivedAt = dateHeader ? new Date(dateHeader) : new Date();
                        const senderName = extractSenderName(fromHeader) || fromEmail || 'Usuario';
                        const senderEmail = fromEmail || null;

                        await db.query(
                            `INSERT INTO notifications (tenant_id, sender, sender_name, sender_email, subject, received_at, gmail_message_id) 
                             VALUES ($1, $2, $3, $4, $5, $6, $7)
                             ON CONFLICT (gmail_message_id) DO NOTHING`,
                            [tenant_id, senderName, senderName, senderEmail, subject, receivedAt, msg.id]
                        );
                    } catch (notifErr) {
                        console.error('Error inserting notification:', notifErr.message);
                    }
                }
            }
        }

        // Update last_synced_at
        await db.query(`UPDATE tenant_integrations SET last_synced_at = NOW() WHERE tenant_id = $1`, [tenant_id]);

        if (newActivitiesCount > 0) {
            console.log(`[Gmail Sync] Correo leído correctamente para el tenant ${tenant_id}. Se encontraron ${newActivitiesCount} correos nuevos relevantes.`);
        } else {
            console.log(`[Gmail Sync] Correo leído correctamente para el tenant ${tenant_id}. Sin correos nuevos.`);
        }

        return {
            synced: true,
            matchedEmails: newActivitiesCount,
            fetchedMessages: messages.length,
        };

    } catch (err) {
        console.error(`[Gmail Sync] Error al leer el correo para el tenant ${tenant_id}:`, err.message);
        return {
            synced: false,
            reason: err.message,
            matchedEmails: 0,
            fetchedMessages: 0,
        };
    }
}

// ============================================================
//  FEATURE 1: Sales Sequence Worker
//
//  Runs on the same 5-minute cron. For each active enrollment:
//    1. Checks if the delay has passed since the last action.
//    2. Checks if the contact replied (email present in inbox).
//    3. If replied → marks as 'replied'.
//    4. If not replied → sends the next step via Gmail.
//    5. If no more steps → marks as 'completed'.
//
//  REQUIRES: gmail.send OAuth scope. Users need to re-auth if
//  they only granted gmail.readonly previously.
// ============================================================
async function processSequences() {
    try {
        // Get all active enrollments where the delay has passed
        const enrollmentsRes = await db.query(`
            SELECT 
                se.id AS enrollment_id,
                se.record_id,
                se.sequence_id,
                se.current_step,
                se.last_action_at,
                se.tenant_id,
                r.data AS record_data,
                ti.google_access_token,
                ti.google_refresh_token,
                ti.google_email AS sender_email,
                ss.id AS step_id,
                ss.step_number,
                ss.subject,
                ss.body_template,
                ss.delay_days
            FROM sequence_enrollments se
            JOIN records r ON r.id = se.record_id
            JOIN tenant_integrations ti ON ti.tenant_id = se.tenant_id
            LEFT JOIN sequence_steps ss ON 
                ss.sequence_id = se.sequence_id AND 
                ss.step_number = se.current_step + 1
            WHERE se.status = 'active'
              AND ti.google_refresh_token IS NOT NULL
              AND (
                se.current_step = 0 -- Never started
                OR se.last_action_at + (COALESCE(ss.delay_days, 3) || ' days')::interval <= NOW()
              )
        `);

        console.log(`[Sequences] Processing ${enrollmentsRes.rows.length} active enrollment(s)`);

        for (const enrollment of enrollmentsRes.rows) {
            const {
                enrollment_id, record_id, sequence_id, current_step, tenant_id,
                record_data, google_access_token, google_refresh_token, sender_email,
                step_id, step_number, subject, body_template, delay_days
            } = enrollment;

            try {
                // If there's no next step, mark as completed
                if (!step_id) {
                    await db.query(
                        `UPDATE sequence_enrollments SET status = 'completed' WHERE id = $1`,
                        [enrollment_id]
                    );
                    console.log(`[Sequences] Enrollment ${enrollment_id} completed (no more steps).`);
                    continue;
                }

                const oauth2Client = getOauth2Client();
                oauth2Client.setCredentials({
                    access_token: google_access_token,
                    refresh_token: google_refresh_token
                });
                const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

                // Find the contact's email address from the record JSONB
                let contactEmail = null;
                for (const value of Object.values(record_data)) {
                    if (typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                        contactEmail = value;
                        break;
                    }
                }

                if (!contactEmail) {
                    console.log(`[Sequences] Skipping enrollment ${enrollment_id}: no email found in record.`);
                    continue;
                }

                // Check if contact has replied (look for message from them in inbox)
                if (current_step > 0) {
                    const replyCheck = await gmail.users.messages.list({
                        userId: 'me',
                        q: `from:${contactEmail} in:inbox newer_than:${delay_days}d`,
                        maxResults: 1
                    });

                    if (replyCheck.data.messages && replyCheck.data.messages.length > 0) {
                        await db.query(
                            `UPDATE sequence_enrollments SET status = 'replied' WHERE id = $1`,
                            [enrollment_id]
                        );
                        console.log(`[Sequences] ${contactEmail} replied! Marking enrollment ${enrollment_id} as replied.`);
                        continue;
                    }
                }

                // Replace template variables like {{nombre}}, {{name}}, {{company}}
                const contactName = record_data.name || record_data.nombre || record_data.Name || contactEmail.split('@')[0];
                const personalizedBody = body_template
                    .replace(/\{\{nombre\}\}/gi, contactName)
                    .replace(/\{\{name\}\}/gi, contactName)
                    .replace(/\{\{email\}\}/gi, contactEmail)
                    .replace(/\{\{empresa\}\}/gi, record_data._company || record_data.empresa || record_data.company || '')
                    .replace(/\{\{company\}\}/gi, record_data._company || record_data.empresa || record_data.company || '');

                // ── Dry-run mode: log instead of send (gmail.send not authorized) ──
                // When you have gmail.send scope, replace this block with:
                //   await gmail.users.messages.send({ userId: 'me', requestBody: { raw: encodedEmail } });
                console.log(`[Sequences] 📧 [DRY-RUN] Would send to ${contactEmail}:`);
                console.log(`  Subject: ${subject}`);
                console.log(`  Body: ${personalizedBody.substring(0, 100)}...`);

                // Update enrollment: advance step and reset timer
                await db.query(
                    `UPDATE sequence_enrollments 
                     SET current_step = $1, last_action_at = NOW() 
                     WHERE id = $2`,
                    [step_number, enrollment_id]
                );

                // Log as an activity on the record
                await db.query(
                    `INSERT INTO activities (tenant_id, record_id, type, content, created_at)
                     VALUES ($1, $2, 'email', $3, NOW())`,
                    [tenant_id, record_id, `[Secuencia – Paso ${step_number}] Pendiente de enviar: ${subject}`]
                );

                console.log(`[Sequences] Step ${step_number} queued for ${contactEmail} (enrollment ${enrollment_id}).`);

            } catch (enrollErr) {
                console.error(`[Sequences] Error processing enrollment ${enrollment_id}:`, enrollErr.message);
            }
        }
    } catch (err) {
        console.error('[Sequences] Worker error:', err.message);
    }
}

// Run every 5 minutes
cron.schedule('*/5 * * * *', async () => {
    try {
        // Find all active integrations
        const result = await db.query(
            `SELECT * FROM tenant_integrations WHERE google_refresh_token IS NOT NULL`
        );

        for (const integration of result.rows) {
            await syncEmailsForTenant(integration);
        }

        // Feature 1: Process sequence workers
        await processSequences();

    } catch (err) {
        console.error('Cron job error:', err);
    }
});

console.log('✅ Background Cron Job for Gmail Integration started (runs every 5m)');

module.exports = {
    syncEmailsForTenant,
    processSequences
};
