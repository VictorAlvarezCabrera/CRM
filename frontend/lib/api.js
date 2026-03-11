// ============================================================
//  lib/api.js – CRM Backend API Client
//
//  Usage in any component or server action:
//
//    import { api } from '@/lib/api';
//
//    const { data } = await api.get('/modules');
//    const { data: record } = await api.post('/modules/uuid/records', {
//      data: { Name: 'Acme', Phone: '555-0100' }
//    });
// ============================================================

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

// Replace this with your real tenant ID lookup (e.g. from auth session)
const getTenantId = () =>
  process.env.NEXT_PUBLIC_TENANT_ID || '00000000-0000-0000-0000-000000000001';

const defaultHeaders = () => ({
  'Content-Type': 'application/json',
  'x-tenant-id': getTenantId(),
});

export const api = {
  /** GET /api/<path> */
  get: async (path) => {
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: defaultHeaders(),
    });
    if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
    return res.json();
  },

  /** POST /api/<path> with a JSON body */
  post: async (path, body) => {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: defaultHeaders(),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`);
    return res.json();
  },

  /** PATCH /api/<path> – sends only the changed fields */
  patch: async (path, body) => {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'PATCH',
      headers: defaultHeaders(),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`PATCH ${path} failed: ${res.status}`);
    return res.json();
  },

  /** DELETE /api/<path> */
  delete: async (path) => {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'DELETE',
      headers: defaultHeaders(),
    });
    if (!res.ok) throw new Error(`DELETE ${path} failed: ${res.status}`);
    return res.json();
  },
};
