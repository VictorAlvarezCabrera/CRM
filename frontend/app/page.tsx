'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { CRMProvider, useCRM } from '@/lib/crm-context'
import { useAuth } from '@/lib/auth-context'
import { Sidebar } from '@/components/crm/sidebar'
import { Header } from '@/components/crm/header'
import { AnalyticsDashboard } from '@/components/crm/analytics-dashboard'
import { ModuleBuilder } from '@/components/crm/module-builder'
import { DataTableView } from '@/components/crm/data-table-view'
import { RecordFormPanel } from '@/components/crm/record-form-panel'
import { RecordDetailPanel } from '@/components/crm/record-detail-panel'
import { TasksView } from '@/components/crm/tasks-view'
import { NewModuleDialog } from '@/components/crm/new-module-dialog'
import { CommandPalette } from '@/components/crm/command-palette'
import { CalendarView } from '@/components/crm/calendar-view'
import { SettingsView } from '@/components/crm/settings-view'
import { Loader2 } from 'lucide-react'
import type { Record as CRMRecord } from '@/lib/crm-types'

function CRMApp() {
  const { modules, records, isModuleReadOnly } = useCRM()
  const { user, isLoading, logout } = useAuth()
  const router = useRouter()

  const [currentView, setCurrentView] = useState('dashboard')
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isNewModuleOpen, setIsNewModuleOpen] = useState(false)
  const [isRecordFormOpen, setIsRecordFormOpen] = useState(false)
  const [isRecordDetailOpen, setIsRecordDetailOpen] = useState(false)
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<CRMRecord | null>(null)
  const [viewingRecord, setViewingRecord] = useState<CRMRecord | null>(null)
  const [viewingModuleId, setViewingModuleId] = useState<string | null>(null)

  // ── Auth guard ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login')
    }
  }, [user, isLoading, router])

  // Show spinner while checking localStorage session
  if (isLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }
  // ─────────────────────────────────────────────────────────────────────────

  // Get current module if viewing a module's data
  const currentModuleId = currentView.startsWith('module:')
    ? currentView.replace('module:', '')
    : null
  const isSharedReadOnly = currentModuleId ? isModuleReadOnly(currentModuleId) : false
  const currentModule = currentModuleId
    ? modules.find(m => m.id === currentModuleId)
    : null

  // Module for viewing record (could be from command palette)
  const viewingModule = viewingModuleId
    ? modules.find(m => m.id === viewingModuleId)
    : currentModule

  const handleNavigate = (view: string) => {
    if (view === 'logout') {
      logout()
      router.replace('/login')
      return
    }
    // Handle record navigation from command palette
    if (view.startsWith('record:')) {
      const [, moduleId, recordId] = view.split(':')
      const moduleRecords = records[moduleId] || []
      const record = moduleRecords.find(r => r.id === recordId)
      if (record) {
        setViewingModuleId(moduleId)
        setViewingRecord(record)
        setIsRecordDetailOpen(true)
        setCurrentView(`module:${moduleId}`)
      }
      return
    }
    setCurrentView(view)
  }

  const handleCreateModule = () => {
    if (isSharedReadOnly) return
    setIsNewModuleOpen(true)
  }
  const handleModuleCreated = () => setCurrentView('module-builder')

  const handleCreateRecord = () => {
    if (isSharedReadOnly) return
    setEditingRecord(null)
    setIsRecordFormOpen(true)
  }

  const handleCreateRecordForModule = (moduleId: string) => {
    if (isSharedReadOnly) return
    setCurrentView(`module:${moduleId}`)
    setEditingRecord(null)
    setTimeout(() => setIsRecordFormOpen(true), 100)
  }

  const handleEditRecord = (record: CRMRecord) => {
    if (isSharedReadOnly) return
    setEditingRecord(record)
    setIsRecordFormOpen(true)
  }

  const handleRecordClick = (record: CRMRecord) => {
    setViewingModuleId(currentModuleId)
    setViewingRecord(record)
    setIsRecordDetailOpen(true)
  }

  const renderContent = () => {
    if (currentView === 'dashboard') return <AnalyticsDashboard onNavigate={handleNavigate} />
    if (currentView === 'tasks') return <TasksView onNavigate={handleNavigate} />
    if (currentView === 'calendar') return <CalendarView />
    if (currentView === 'settings') return <SettingsView />
    if (currentView === 'module-builder') return <ModuleBuilder onCreateModule={handleCreateModule} />
    if (currentModule) {
      return (
        <DataTableView
          module={currentModule}
          onCreateRecord={handleCreateRecord}
          onEditRecord={handleEditRecord}
          onRecordClick={handleRecordClick}
        />
      )
    }
    return <AnalyticsDashboard onNavigate={handleNavigate} />
  }

  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        currentView={currentView}
        onNavigate={handleNavigate}
        isMobileMenuOpen={isMobileMenuOpen}
        onCloseMobileMenu={() => setIsMobileMenuOpen(false)}
      />

      <div className="md:pl-[250px] transition-all duration-300">
        <Header
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onNavigate={setCurrentView}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />
        <main className="p-4 md:p-6">
          {renderContent()}
        </main>
      </div>

      <CommandPalette
        open={isCommandPaletteOpen}
        onOpenChange={setIsCommandPaletteOpen}
        onNavigate={handleNavigate}
        onCreateModule={handleCreateModule}
        onCreateRecord={handleCreateRecordForModule}
      />

      <NewModuleDialog
        open={isNewModuleOpen}
        onOpenChange={setIsNewModuleOpen}
        onSuccess={handleModuleCreated}
      />

      {currentModule && (
        <RecordFormPanel
          module={currentModule}
          record={editingRecord}
          open={isRecordFormOpen}
          onOpenChange={setIsRecordFormOpen}
        />
      )}

      {viewingModule && (
        <RecordDetailPanel
          module={viewingModule}
          record={viewingRecord}
          open={isRecordDetailOpen}
          onOpenChange={setIsRecordDetailOpen}
        />
      )}
    </div>
  )
}

export default function Page() {
  return (
    <CRMProvider>
      <CRMApp />
    </CRMProvider>
  )
}
