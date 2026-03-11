'use client'

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react'
import type { Module, ModuleField, Record as CRMRecord, ActivityItem, CalendarEvent, Task, PipelineStage } from './crm-types'
import { useAuth } from './auth-context'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

interface CRMContextType {
  modules: Module[]
  records: { [moduleId: string]: CRMRecord[] }
  activities: ActivityItem[]
  events: CalendarEvent[]
  tasks: Task[]
  stages: { [moduleId: string]: PipelineStage[] }
  isModuleReadOnly: (moduleId: string) => boolean
  isLoading: boolean
  addModule: (module: Module) => void
  updateModule: (moduleId: string, updates: Partial<Module>) => void
  deleteModule: (moduleId: string) => void
  addField: (moduleId: string, field: ModuleField) => void
  updateField: (moduleId: string, fieldId: string, updates: Partial<ModuleField>) => void
  deleteField: (moduleId: string, fieldId: string) => void
  addRecord: (moduleId: string, data: CRMRecord['data'], stage?: string) => Promise<{ success: boolean; error?: string }>
  updateRecord: (moduleId: string, recordId: string, data: CRMRecord['data']) => void
  updateRecordStage: (moduleId: string, recordId: string, stage: string) => void
  deleteRecord: (moduleId: string, recordId: string) => void
  refreshRecord: (moduleId: string, recordId: string) => Promise<void>
  addActivity: (activity: Omit<ActivityItem, 'id' | 'createdAt'>) => Promise<void>
  getRecordActivities: (moduleId: string, recordId: string) => ActivityItem[]
  addEvent: (event: Omit<CalendarEvent, 'id'>) => void
  deleteEvent: (eventId: string) => void
  addTask: (task: Omit<Task, 'id' | 'tenant_id' | 'created_at' | 'updated_at'>) => Promise<void>
  updateTask: (taskId: string, updates: Partial<Task>) => Promise<void>
  deleteTask: (taskId: string) => Promise<void>
  addStage: (moduleId: string, name: string) => Promise<void>
  updateStage: (moduleId: string, stageId: string, updates: Partial<PipelineStage>) => Promise<void>
  deleteStage: (moduleId: string, stageId: string) => Promise<void>
}

const CRMContext = createContext<CRMContextType | null>(null)

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Map a backend DB record row → frontend CRMRecord shape */
function mapDbRecord(row: Record<string, unknown>): CRMRecord {
  return {
    id: row.id as string,
    moduleId: (row.module_id as string) || '',
    data: (row.data as CRMRecord['data']) || {},
    stage: (row.stage_id as string) || undefined,
    createdAt: new Date(row.created_at as string),
    updatedAt: new Date((row.updated_at as string) || (row.created_at as string)),
  }
}

/** Map a backend DB activity row → frontend ActivityItem shape */
function mapDbActivity(row: Record<string, unknown>, moduleId: string): ActivityItem {
  return {
    id: row.id as string,
    recordId: row.record_id as string,
    moduleId,
    type: (row.type as ActivityItem['type']) || 'note',
    content: (row.content as string) || '',
    user: 'Admin',
    createdAt: new Date(row.created_at as string),
  }
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function CRMProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()

  const [modules, setModules] = useState<Module[]>([])
  const [records, setRecords] = useState<{ [moduleId: string]: CRMRecord[] }>({})
  const [activities, setActivities] = useState<ActivityItem[]>([])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [stages, setStages] = useState<{ [moduleId: string]: PipelineStage[] }>({})
  const [moduleAccessById, setModuleAccessById] = useState<Record<string, 'view' | 'edit'>>({})
  const [isLoading, setIsLoading] = useState(false)
  const [isInitialized, setIsInitialized] = useState(false)

  const apiHeaders = useCallback((): HeadersInit => ({
    'Content-Type': 'application/json',
    'x-tenant-id': user?.tenantId || '',
  }), [user?.tenantId])

  // ── Load modules from API ───────────────────────────────────────────────────
  const loadModules = useCallback(async () => {
    if (!user?.tenantId) return []

    try {
      const [modulesRes, foldersRes] = await Promise.all([
        fetch(`${API_URL}/api/modules`, { headers: apiHeaders() }),
        user.sharedFolderIds?.length
          ? fetch(`${API_URL}/api/workspace/folders?userId=${encodeURIComponent(user.id)}&userEmail=${encodeURIComponent(user.email)}`, { headers: apiHeaders() })
          : Promise.resolve(null),
      ])

      const json = await modulesRes.json()
      if (!json.success) return []

      let allowedModuleIds: Set<string> | null = null
      const nextModuleAccessById: Record<string, 'view' | 'edit'> = {}
      if (foldersRes) {
        const foldersJson = await foldersRes.json()
        if (foldersJson.success) {
          const allowedFolders = (foldersJson.data || []).filter((folder: any) =>
            user.sharedFolderIds?.includes(folder.id)
          )
          allowedModuleIds = new Set(
            allowedFolders.flatMap((folder: any) => Array.isArray(folder.moduleIds) ? folder.moduleIds : [])
          )
          allowedFolders.forEach((folder: any) => {
            const accessLevel = user.sharedFolderAccess?.[folder.id] || 'edit'
            const moduleIds = Array.isArray(folder.moduleIds) ? folder.moduleIds : []
            moduleIds.forEach((moduleId: string) => {
              if (nextModuleAccessById[moduleId] !== 'view') {
                nextModuleAccessById[moduleId] = accessLevel
              }
            })
          })
        }
      }

      setModuleAccessById(nextModuleAccessById)

      return json.data
        .filter((row: Record<string, unknown>) => !allowedModuleIds || allowedModuleIds.has(row.id as string))
        .map((row: Record<string, unknown>) => ({
        id: row.id as string,
        name: row.name as string,
        slug: (row.slug as string) || (row.name as string).toLowerCase().replace(/\s+/g, '-'),
        icon: (row.icon as string) || 'Box',
        fields: Array.isArray(row.fields) ? (row.fields as ModuleField[]) : [],
        createdAt: new Date(row.created_at as string),
      })) as Module[]
    } catch {
      return []
    }
  }, [user?.tenantId, user?.sharedFolderIds, user?.sharedFolderAccess, user?.id, user?.email, apiHeaders])

  const syncModule = useCallback(async (moduleId: string, updates: Partial<Module>) => {
    try {
      await fetch(`${API_URL}/api/modules/${moduleId}`, {
        method: 'PATCH',
        headers: apiHeaders(),
        body: JSON.stringify(updates),
      })
    } catch (err) {
      console.error('[syncModule] Failed:', err)
    }
  }, [apiHeaders])

  // ── Load records for all modules from API ───────────────────────────────────
  const loadRecordsForModules = useCallback(async (mods: Module[]) => {
    if (!user?.tenantId || mods.length === 0) return {}
    const result: { [moduleId: string]: CRMRecord[] } = {}

    await Promise.all(mods.map(async (mod) => {
      try {
        const res = await fetch(`${API_URL}/api/modules/${mod.id}/records`, { headers: apiHeaders() })
        const json = await res.json()
        result[mod.id] = json.success ? json.data.map(mapDbRecord) : []
      } catch {
        result[mod.id] = []
      }
    }))

    return result
  }, [user?.tenantId, apiHeaders])

  // ── Load stages for all modules from API ────────────────────────────────────
  const loadStagesForModules = useCallback(async (mods: Module[]) => {
    if (!user?.tenantId || mods.length === 0) return {}
    const result: { [moduleId: string]: PipelineStage[] } = {}

    await Promise.all(mods.map(async (mod) => {
      try {
        const res = await fetch(`${API_URL}/api/modules/${mod.id}/stages`, { headers: apiHeaders() })
        const json = await res.json()
        result[mod.id] = json.success ? json.data : []
      } catch {
        result[mod.id] = []
      }
    }))

    return result
  }, [user?.tenantId, apiHeaders])

  // ── Load activities for all records ────────────────────────────────────────
  const loadActivitiesForRecords = useCallback(async (
    recs: { [moduleId: string]: CRMRecord[] }
  ) => {
    const allActivities: ActivityItem[] = []

    await Promise.all(
      Object.entries(recs).flatMap(([moduleId, moduleRecords]) =>
        moduleRecords.map(async (record) => {
          try {
            const res = await fetch(
              `${API_URL}/api/records/${record.id}/activities`,
              { headers: apiHeaders() }
            )
            const json = await res.json()
            if (json.success) {
              allActivities.push(...json.data.map((row: Record<string, unknown>) => mapDbActivity(row, moduleId)))
            }
          } catch { /* ignore */ }
        })
      )
    )

    return allActivities
  }, [apiHeaders])

  // ── Load events from API ────────────────────────────────────────────────────
  const loadEvents = useCallback(async (): Promise<CalendarEvent[]> => {
    if (!user?.tenantId) return []
    try {
      const res = await fetch(`${API_URL}/api/events`, { headers: apiHeaders() })
      const json = await res.json()
      if (!json.success) return []
      return json.data.map((row: Record<string, unknown>) => ({
        id: row.id as string,
        title: row.title as string,
        date: new Date(row.event_date as string),
        color: '#6366f1',
        description: row.description as string | undefined,
      }))
    } catch {
      return []
    }
  }, [user?.tenantId, apiHeaders])

  // ── Load tasks from API ────────────────────────────────────────────────────
  const loadTasks = useCallback(async (): Promise<Task[]> => {
    if (!user?.tenantId) return []
    try {
      const res = await fetch(`${API_URL}/api/tasks`, { headers: apiHeaders() })
      const json = await res.json()
      // API returns rows directly if not wrapped in {success: true, data: ...}
      // Depending on the backend route we implemented:
      return Array.isArray(json) ? json.map((row: any) => ({
        ...row,
        due_date: row.due_date ? new Date(row.due_date) : undefined,
        created_at: new Date(row.created_at),
        updated_at: new Date(row.updated_at),
      })) : []
    } catch {
      return []
    }
  }, [user?.tenantId, apiHeaders])

  // ── Initial load ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user?.tenantId) {
      setModules([])
      setRecords({})
      setActivities([])
      setEvents([])
      setTasks([])
      setStages({})
      setModuleAccessById({})
      setIsInitialized(true)
      return
    }

    let cancelled = false
    setIsLoading(true)

    async function initLoad() {
      const mods = await loadModules()
      if (cancelled) return
      setModules(mods)

      const recs = await loadRecordsForModules(mods)
      if (cancelled) return
      setRecords(recs)

      const stgs = await loadStagesForModules(mods)
      if (cancelled) return
      setStages(stgs)

      // Load activities in background (not blocking UI)
      loadActivitiesForRecords(recs).then(acts => {
        if (!cancelled) setActivities(acts)
      })

      const evts = await loadEvents()
      if (!cancelled) setEvents(evts)

      const tsks = await loadTasks()
      if (!cancelled) setTasks(tsks)

      setIsLoading(false)
      setIsInitialized(true)
    }

    initLoad()
    return () => { cancelled = true }
  }, [user?.tenantId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── addModule ───────────────────────────────────────────────────────────────
  const addModule = useCallback((module: Module) => {
    setModules(prev => [...prev, module])
    setRecords(prev => ({ ...prev, [module.id]: [] }))
  }, [])

  const isModuleReadOnly = useCallback((moduleId: string) => {
    if (!user?.sharedFolderIds?.length) return false
    return moduleAccessById[moduleId] === 'view'
  }, [moduleAccessById, user?.sharedFolderIds])

  // ── updateModule ────────────────────────────────────────────────────────────
  const updateModule = useCallback((moduleId: string, updates: Partial<Module>) => {
    setModules(prev => prev.map(m => m.id === moduleId ? { ...m, ...updates } : m))
    syncModule(moduleId, updates)
  }, [syncModule])

  // ── deleteModule ────────────────────────────────────────────────────────────
  const deleteModule = useCallback((moduleId: string) => {
    fetch(`${API_URL}/api/modules/${moduleId}`, {
      method: 'DELETE', headers: { 'x-tenant-id': user?.tenantId || '' }
    }).catch(console.error)

    setModules(prev => prev.filter(m => m.id !== moduleId))
    setRecords(prev => {
      const next = { ...prev }
      delete next[moduleId]
      return next
    })
  }, [user?.tenantId])

  // ── addField / updateField / deleteField (localStorage only — no DB col) ────
  const addField = useCallback((moduleId: string, field: ModuleField) => {
    setModules(prev => {
      const next = prev.map(m =>
        m.id === moduleId ? { ...m, fields: [...m.fields, field] } : m
      )
      const updated = next.find(m => m.id === moduleId)
      if (updated) syncModule(moduleId, { fields: updated.fields })
      return next
    })
  }, [syncModule])

  const updateField = useCallback((moduleId: string, fieldId: string, updates: Partial<ModuleField>) => {
    setModules(prev => {
      const next = prev.map(m =>
        m.id === moduleId
          ? { ...m, fields: m.fields.map(f => f.id === fieldId ? { ...f, ...updates } : f) }
          : m
      )
      const updated = next.find(m => m.id === moduleId)
      if (updated) syncModule(moduleId, { fields: updated.fields })
      return next
    })
  }, [syncModule])

  const deleteField = useCallback((moduleId: string, fieldId: string) => {
    setModules(prev => {
      const next = prev.map(m =>
        m.id === moduleId ? { ...m, fields: m.fields.filter(f => f.id !== fieldId) } : m
      )
      const updated = next.find(m => m.id === moduleId)
      if (updated) syncModule(moduleId, { fields: updated.fields })
      return next
    })
  }, [syncModule])

  // ── addRecord → POST to API ─────────────────────────────────────────────────
  const addRecord = useCallback(async (moduleId: string, data: CRMRecord['data'], stage?: string) => {
    try {
      const res = await fetch(`${API_URL}/api/modules/${moduleId}/records`, {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ data, stage_id: stage || null }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo crear el registro')

      const newRecord = mapDbRecord({ ...json.data, stage_name: stage })
      setRecords(prev => ({
        ...prev,
        [moduleId]: [newRecord, ...(prev[moduleId] || [])],
      }))

      setActivities(prev => [...prev, {
        id: `act-${Date.now()}`,
        recordId: newRecord.id,
        moduleId,
        type: 'created',
        content: 'Record created',
        user: 'Admin',
        createdAt: new Date(),
      }])
      return { success: true }
    } catch (err) {
      console.error('[addRecord] Failed:', err)
      return {
        success: false,
        error: err instanceof Error ? err.message : 'No se pudo crear el registro',
      }
    }
  }, [apiHeaders])

  // ── updateRecord → PATCH to API ─────────────────────────────────────────────
  const updateRecord = useCallback(async (moduleId: string, recordId: string, data: CRMRecord['data']) => {
    // Optimistic update
    setRecords(prev => ({
      ...prev,
      [moduleId]: (prev[moduleId] || []).map(r =>
        r.id === recordId ? { ...r, data, updatedAt: new Date() } : r
      ),
    }))

    try {
      await fetch(`${API_URL}/api/records/${recordId}`, {
        method: 'PATCH',
        headers: apiHeaders(),
        body: JSON.stringify({ data }),
      })
    } catch (err) {
      console.error('[updateRecord] Failed:', err)
    }
  }, [apiHeaders])

  // ── updateRecordStage → PATCH stage_id ─────────────────────────────────────
  const updateRecordStage = useCallback(async (moduleId: string, recordId: string, stage: string) => {
    setRecords(prev => ({
      ...prev,
      [moduleId]: (prev[moduleId] || []).map(r =>
        r.id === recordId ? { ...r, stage, updatedAt: new Date() } : r
      ),
    }))

    try {
      await fetch(`${API_URL}/api/records/${recordId}`, {
        method: 'PATCH',
        headers: apiHeaders(),
        body: JSON.stringify({ stage_id: stage || null }),
      })
    } catch (err) {
      console.error('[updateRecordStage] Failed:', err)
    }
  }, [apiHeaders])

  // ── deleteRecord → DELETE from API ──────────────────────────────────────────
  const deleteRecord = useCallback(async (moduleId: string, recordId: string) => {
    setRecords(prev => ({
      ...prev,
      [moduleId]: (prev[moduleId] || []).filter(r => r.id !== recordId),
    }))

    try {
      await fetch(`${API_URL}/api/records/${recordId}`, {
        method: 'DELETE',
        headers: { 'x-tenant-id': user?.tenantId || '' },
      })
    } catch (err) {
      console.error('[deleteRecord] Failed:', err)
    }
  }, [user?.tenantId])

  // ── refreshRecord → re-fetch a single record from API ──────────────────────
  const refreshRecord = useCallback(async (moduleId: string, recordId: string) => {
    try {
      const res = await fetch(`${API_URL}/api/records/${recordId}/rollup`, {
        headers: apiHeaders(),
      })
      const json = await res.json()
      if (!json.success) return

      // Re-fetch the actual record to get updated JSONB
      const recRes = await fetch(`${API_URL}/api/modules/${moduleId}/records`, {
        headers: apiHeaders(),
      })
      const recJson = await recRes.json()
      if (!recJson.success) return

      const fresh = recJson.data.find((r: Record<string, unknown>) => r.id === recordId)
      if (fresh) {
        setRecords(prev => ({
          ...prev,
          [moduleId]: (prev[moduleId] || []).map(r =>
            r.id === recordId ? mapDbRecord(fresh) : r
          ),
        }))
      }
    } catch (err) {
      console.error('[refreshRecord] Failed:', err)
    }
  }, [apiHeaders])

  // ── addActivity → POST to API ───────────────────────────────────────────────
  const addActivity = useCallback(async (activity: Omit<ActivityItem, 'id' | 'createdAt'>) => {
    const optimisticId = `act-${Date.now()}`
    const optimistic: ActivityItem = {
      ...activity,
      id: optimisticId,
      createdAt: new Date(),
    }
    setActivities(prev => [...prev, optimistic])

    try {
      const res = await fetch(`${API_URL}/api/records/${activity.recordId}/activities`, {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ type: activity.type, content: activity.content }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save activity')
      }

      setActivities(prev => prev.map(item =>
        item.id === optimisticId
          ? {
            ...item,
            id: json.data.id as string,
            createdAt: new Date(json.data.created_at as string),
          }
          : item
      ))
    } catch (err) {
      setActivities(prev => prev.filter(item => item.id !== optimisticId))
      console.error('[addActivity] Failed:', err)
    }
  }, [apiHeaders])

  const getRecordActivities = useCallback((moduleId: string, recordId: string) => {
    return activities
      .filter(a => a.recordId === recordId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  }, [activities])

  // ── Events (keep localStorage for now; simple) ──────────────────────────────
  const addEvent = useCallback((event: Omit<CalendarEvent, 'id'>) => {
    const newEvent: CalendarEvent = { ...event, id: `event-${Date.now()}` }
    setEvents(prev => [...prev, newEvent])
  }, [])

  const deleteEvent = useCallback((eventId: string) => {
    setEvents(prev => prev.filter(e => e.id !== eventId))
  }, [])

  // ── Tasks ───────────────────────────────────────────────────────────────────
  const addTask = useCallback(async (task: Omit<Task, 'id' | 'tenant_id' | 'created_at' | 'updated_at'>) => {
    try {
      const res = await fetch(`${API_URL}/api/tasks`, {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify(task),
      })
      const data = await res.json()
      if (res.ok && data) {
        setTasks(prev => [{
          ...data,
          due_date: data.due_date ? new Date(data.due_date) : undefined,
          created_at: new Date(data.created_at),
          updated_at: new Date(data.updated_at),
        }, ...prev])
      }
    } catch (err) {
      console.error('[addTask] Failed:', err)
    }
  }, [apiHeaders])

  const updateTask = useCallback(async (taskId: string, updates: Partial<Task>) => {
    try {
      const res = await fetch(`${API_URL}/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: apiHeaders(),
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      if (res.ok && data) {
        setTasks(prev => prev.map(t =>
          t.id === taskId ? {
            ...data,
            due_date: data.due_date ? new Date(data.due_date) : undefined,
            created_at: new Date(data.created_at),
            updated_at: new Date(data.updated_at),
          } : t
        ))
      }
    } catch (err) {
      console.error('[updateTask] Failed:', err)
    }
  }, [apiHeaders])

  const deleteTask = useCallback(async (taskId: string) => {
    try {
      setTasks(prev => prev.filter(t => t.id !== taskId))
      await fetch(`${API_URL}/api/tasks/${taskId}`, {
        method: 'DELETE',
        headers: apiHeaders(),
      })
    } catch (err) {
      console.error('[deleteTask] Failed:', err)
    }
  }, [apiHeaders])

  // ── Stages ──────────────────────────────────────────────────────────────────
  const addStage = useCallback(async (moduleId: string, name: string) => {
    try {
      const res = await fetch(`${API_URL}/api/modules/${moduleId}/stages`, {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ name }),
      })
      const json = await res.json()
      if (json.success) {
        setStages(prev => ({
          ...prev,
          [moduleId]: [...(prev[moduleId] || []), json.data]
        }))
      }
    } catch (err) {
      console.error('[addStage] Failed:', err)
    }
  }, [apiHeaders])

  const updateStage = useCallback(async (moduleId: string, stageId: string, updates: Partial<PipelineStage>) => {
    try {
      // Optimistic
      setStages(prev => ({
        ...prev,
        [moduleId]: (prev[moduleId] || []).map(s => s.id === stageId ? { ...s, ...updates } : s)
      }))
      await fetch(`${API_URL}/api/stages/${stageId}`, {
        method: 'PATCH',
        headers: apiHeaders(),
        body: JSON.stringify(updates),
      })
    } catch (err) {
      console.error('[updateStage] Failed:', err)
    }
  }, [apiHeaders])

  const deleteStage = useCallback(async (moduleId: string, stageId: string) => {
    try {
      setStages(prev => ({
        ...prev,
        [moduleId]: (prev[moduleId] || []).filter(s => s.id !== stageId)
      }))
      await fetch(`${API_URL}/api/stages/${stageId}`, {
        method: 'DELETE',
        headers: apiHeaders(),
      })
    } catch (err) {
      console.error('[deleteStage] Failed:', err)
    }
  }, [apiHeaders])

  return (
    <CRMContext.Provider value={{
      modules,
      records,
      activities,
      events,
      tasks,
      stages,
      isModuleReadOnly,
      isLoading,
      addModule,
      updateModule,
      deleteModule,
      addField,
      updateField,
      deleteField,
      addRecord,
      updateRecord,
      updateRecordStage,
      deleteRecord,
      refreshRecord,
      addActivity,
      getRecordActivities,
      addEvent,
      deleteEvent,
      addTask,
      updateTask,
      deleteTask,
      addStage,
      updateStage,
      deleteStage,
    }}>
      {children}
    </CRMContext.Provider>
  )
}

export function useCRM() {
  const context = useContext(CRMContext)
  if (!context) {
    throw new Error('useCRM must be used within a CRMProvider')
  }
  return context
}
