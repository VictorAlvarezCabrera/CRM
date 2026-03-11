'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { useCRM } from '@/lib/crm-context'
import { useAuth } from '@/lib/auth-context'
import {
  LayoutDashboard,
  Blocks,
  Users,
  Building2,
  ChevronRight,
  Box,
  Calendar,
  LogOut,
  Folder,
  FolderOpen,
  FolderPlus,
  X,
  Briefcase,
  FileText,
  CheckSquare,
  Settings2,
  Loader2,
  Link2,
  DoorOpen,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface SidebarProps {
  currentView: string
  onNavigate: (view: string) => void
  isMobileMenuOpen?: boolean
  onCloseMobileMenu?: () => void
}

const iconMap: { [key: string]: React.ComponentType<{ className?: string }> } = {
  Users,
  Building2,
  Box,
  Briefcase,
  Folder,
  FileText,
}

// ── Folder types ──────────────────────────────────────────────
interface ModuleFolder {
  id: string
  name: string
  moduleIds: string[]
  isOpen: boolean
  accessCode?: string
  expiresAt?: string | null
  accessLevel?: 'view' | 'edit'
  createdByUserId?: string | null
  createdByEmail?: string | null
}

interface FolderMember {
  id: string
  userId?: string | null
  email: string
  name?: string | null
  accessLevel: 'view' | 'edit'
  joinedAt?: string
}
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

function createFolderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16)
    const value = char === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

export function Sidebar({ currentView, onNavigate, isMobileMenuOpen, onCloseMobileMenu }: SidebarProps) {
  const { modules, deleteModule } = useCRM()
  const { user, joinSharedFolder, leaveSharedFolder } = useAuth()

  const [folders, setFolders] = useState<ModuleFolder[]>([])
  const [isCreatingFolder, setIsCreatingFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [isModulesExpanded, setIsModulesExpanded] = useState(true)
  const [draggedModuleId, setDraggedModuleId] = useState<string | null>(null)
  const [folderToDelete, setFolderToDelete] = useState<string | null>(null)
  const [folderToLeave, setFolderToLeave] = useState<ModuleFolder | null>(null)
  const [folderToConfigure, setFolderToConfigure] = useState<ModuleFolder | null>(null)
  const [folderMembers, setFolderMembers] = useState<FolderMember[]>([])
  const [isLoadingMembers, setIsLoadingMembers] = useState(false)
  const [isGeneratingCode, setIsGeneratingCode] = useState(false)
  const [isJoinDialogOpen, setIsJoinDialogOpen] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [isJoiningFolder, setIsJoiningFolder] = useState(false)
  const [isLeavingFolderId, setIsLeavingFolderId] = useState<string | null>(null)
  const [selectedShareAccess, setSelectedShareAccess] = useState<'view' | 'edit'>('edit')
  const sharedFolderIdsKey = (user?.sharedFolderIds || []).join(',')
  const isFolderOwner = (folder: ModuleFolder) => (
    (folder.createdByUserId && folder.createdByUserId === user?.id) ||
    (folder.createdByEmail && folder.createdByEmail === user?.email)
  )

  const persist = async (updated: ModuleFolder[]) => {
    setFolders(updated)
    if (!user?.tenantId) return

    try {
      const res = await fetch(`${API_URL}/api/workspace/folders`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': user.tenantId,
        },
        body: JSON.stringify({
          folders: updated,
          currentUser: user ? { id: user.id, email: user.email } : null,
        }),
      })
      if (!res.ok) {
        const errorText = await res.text()
        console.error('Failed to save shared folders:', errorText)
      }
    } catch (err) {
      console.error('Failed to save shared folders:', err)
    }
  }

  const toggleFolder = (id: string) => {
    void persist(folders.map(f => f.id === id ? { ...f, isOpen: !f.isOpen } : f))
  }

  const fetchFolderMembers = async (folderId: string) => {
    if (!user?.tenantId) return

    setIsLoadingMembers(true)
    try {
      const query = new URLSearchParams({
        userId: user.id,
        userEmail: user.email,
      })
      const res = await fetch(`${API_URL}/api/workspace/folders/${folderId}/members?${query.toString()}`, {
        headers: { 'x-tenant-id': user.tenantId },
      })
      const json = await res.json()
      if (json.success) {
        setFolderMembers(json.data || [])
      }
    } catch (err) {
      console.error('Failed to load folder members:', err)
    } finally {
      setIsLoadingMembers(false)
    }
  }

  const openFolderSettings = async (folder: ModuleFolder) => {
    if (!isFolderOwner(folder)) return
    setFolderToConfigure(folder)
    setSelectedShareAccess(folder.accessLevel || 'edit')
    await fetchFolderMembers(folder.id)
  }

  const handleGenerateFolderCode = async () => {
    if (!folderToConfigure || !user?.tenantId) return

    setIsGeneratingCode(true)
    try {
      const res = await fetch(`${API_URL}/api/workspace/folders/${folderToConfigure.id}/share-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': user.tenantId,
        },
        body: JSON.stringify({ accessLevel: selectedShareAccess, userId: user.id, userEmail: user.email }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'No se pudo generar el código')
      }

      const updatedFolder = {
        ...folderToConfigure,
        accessCode: json.data.accessCode,
        expiresAt: json.data.expiresAt,
        accessLevel: json.data.accessLevel || selectedShareAccess,
      }

      setFolderToConfigure(updatedFolder)
      setFolders((prev) => prev.map((folder) => folder.id === updatedFolder.id ? updatedFolder : folder))
    } catch (err) {
      console.error('Failed to generate share code:', err)
    } finally {
      setIsGeneratingCode(false)
    }
  }

  const handleUpdateMemberAccess = async (memberId: string, accessLevel: 'view' | 'edit') => {
    if (!folderToConfigure || !user?.tenantId) return

    try {
      const res = await fetch(`${API_URL}/api/workspace/folders/${folderToConfigure.id}/members/${memberId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': user.tenantId,
        },
        body: JSON.stringify({ accessLevel, userId: user.id, userEmail: user.email }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'No se pudo actualizar el permiso')
      }

      setFolderMembers((prev) => prev.map((member) =>
        member.id === memberId ? { ...member, accessLevel } : member
      ))
    } catch (err) {
      console.error('Failed to update folder member access:', err)
    }
  }

  const createFolder = () => {
    if (!newFolderName.trim()) return
    const newFolder: ModuleFolder = {
      id: createFolderId(),
      name: newFolderName.trim(),
      moduleIds: [],
      isOpen: true,
      createdByUserId: user?.id || null,
      createdByEmail: user?.email || null,
    }
    void persist([...folders, newFolder])
    setNewFolderName('')
    setIsCreatingFolder(false)
  }

  const handleJoinFolder = async () => {
    if (!joinCode.trim()) return
    setIsJoiningFolder(true)
    const result = await joinSharedFolder(joinCode.trim())
    if (result.success) {
      setJoinCode('')
      setIsJoinDialogOpen(false)
    }
    setIsJoiningFolder(false)
  }

  const handleLeaveFolder = async () => {
    if (!folderToLeave) return

    setIsLeavingFolderId(folderToLeave.id)
    const result = await leaveSharedFolder(folderToLeave.id)
    if (result.success) {
      setFolders((prev) => prev.filter((folder) => folder.id !== folderToLeave.id))
      if (folderToConfigure?.id === folderToLeave.id) {
        setFolderToConfigure(null)
      }
      setFolderToLeave(null)
      onNavigate('dashboard')
      window.location.reload()
    }
    setIsLeavingFolderId(null)
    if (!result.success) {
      setFolderToLeave(null)
    }
  }

  const confirmDeleteFolder = () => {
    if (!folderToDelete) return
    const folder = folders.find(f => f.id === folderToDelete)
    const canDeleteFolder = folder && isFolderOwner(folder)
    if (!canDeleteFolder) {
      setFolderToDelete(null)
      return
    }
    if (folder) {
      // Delete all modules within the folder
      folder.moduleIds.forEach(moduleId => {
        // Double check if the module actually exists before deciding to delete it
        if (modules.find(m => m.id === moduleId)) {
          deleteModule(moduleId)
        }
      })
    }
    // Remove the folder itself
    void persist(folders.filter(f => f.id !== folderToDelete))
    setFolderToDelete(null)
  }

  const handleDragStart = (moduleId: string) => {
    setDraggedModuleId(moduleId)
  }

  const handleDropOnFolder = (folderId: string) => {
    if (!draggedModuleId) return
    void persist(
      folders.map(f => {
        if (f.id === folderId) {
          // Add module to this folder (avoid duplicates)
          return { ...f, moduleIds: Array.from(new Set([...f.moduleIds, draggedModuleId])) }
        }
        // Remove from other folders
        return { ...f, moduleIds: f.moduleIds.filter(id => id !== draggedModuleId) }
      })
    )
    setDraggedModuleId(null)
  }

  const handleDropOnRoot = () => {
    if (!draggedModuleId) return
    // Remove module from any folder → it goes back to root
    void persist(folders.map(f => ({ ...f, moduleIds: f.moduleIds.filter(id => id !== draggedModuleId) })))
    setDraggedModuleId(null)
  }

  useEffect(() => {
    const tenantId = user?.tenantId
    if (!tenantId || !user) {
      setFolders([])
      return
    }
    const currentUser = user

    let cancelled = false
    const requestHeaders: HeadersInit = { 'x-tenant-id': tenantId }

    async function loadFolders() {
      try {
        const query = new URLSearchParams({
          userId: currentUser.id,
          userEmail: currentUser.email,
        })
        const res = await fetch(`${API_URL}/api/workspace/folders?${query.toString()}`, {
          headers: requestHeaders,
        })
        const json = await res.json()
        if (!cancelled && json.success) {
          const nextFolders = (json.data || []).filter((folder: ModuleFolder) =>
            !user?.sharedFolderIds?.length || user.sharedFolderIds.includes(folder.id)
          )
          setFolders(nextFolders)
        }
      } catch (err) {
        console.error('Failed to load shared folders:', err)
      }
    }

    loadFolders()
    return () => { cancelled = true }
  }, [user?.tenantId, sharedFolderIdsKey, user?.id, user?.email])

  const navItems = [
    { id: 'dashboard', label: 'Panel', icon: LayoutDashboard },
    { id: 'tasks', label: 'Mis Tareas', icon: CheckSquare },
    { id: 'calendar', label: 'Calendario', icon: Calendar },
    { id: 'module-builder', label: 'Constructor', icon: Blocks },
  ]

  // Modules that are in ANY folder
  const folderedIds = new Set(folders.flatMap(f => f.moduleIds))
  // Modules NOT in any folder → shown in root list
  const rootModules = modules.filter(m => !folderedIds.has(m.id))

  const ModuleButton = ({ moduleId }: { moduleId: string }) => {
    const module = modules.find(m => m.id === moduleId)
    if (!module) return null
    const IconComponent = iconMap[module.icon] || Box
    const isActive = currentView === `module:${module.id}`

    return (
      <div
        draggable
        onDragStart={() => handleDragStart(module.id)}
        onDragEnd={() => setDraggedModuleId(null)}
        className="group/item"
      >
        <button
          onClick={() => onNavigate(`module:${module.id}`)}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
            isActive
              ? 'bg-sidebar-accent text-sidebar-accent-foreground'
              : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
          )}
        >
          <IconComponent className="h-4 w-4 shrink-0" />
          <span className="truncate flex-1 text-left">{module.name}</span>
        </button>
      </div>
    )
  }

  return (
    <>
      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm md:hidden"
          onClick={onCloseMobileMenu}
        />
      )}

      {/* Sidebar Drawer */}
      <aside
        className={cn(
          "fixed left-0 top-0 z-50 h-screen w-[250px] border-r border-border bg-sidebar transition-transform duration-300 ease-in-out md:translate-x-0",
          isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-full flex-col">
          {/* Logo */}
          <div className="flex h-16 items-center gap-2 border-b border-border px-6">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <Blocks className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="text-lg font-semibold text-foreground">ModuleCRM</span>
          </div>

          {/* Navigation */}
          <nav className="flex-1 overflow-y-auto space-y-1 px-3 py-4">
            {/* Main Nav */}
            <div className="space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                    currentView === item.id
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </button>
              ))}
            </div>

            {/* Modules Section */}
            <div className="pt-5">
              <div
                className="flex items-center justify-between px-3 py-1.5 cursor-pointer group/header"
                onClick={() => setIsModulesExpanded(v => !v)}
              >
                <div className="flex items-center gap-2">
                  <ChevronRight className={cn(
                    'h-3 w-3 text-muted-foreground transition-transform',
                    isModulesExpanded && 'rotate-90'
                  )} />
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Módulos
                  </span>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover/header:opacity-100 transition-all">
                  <button
                    onClick={(e) => { e.stopPropagation(); setIsJoinDialogOpen(true) }}
                    className="p-0.5 rounded hover:bg-secondary transition-all"
                    title="Entrar con código"
                  >
                    <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setIsCreatingFolder(true) }}
                    className="p-0.5 rounded hover:bg-secondary transition-all"
                    title="Nueva carpeta"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                </div>
              </div>

              {isModulesExpanded && (
                <div
                  className="mt-1 space-y-1 min-h-[8px]"
                  onDragOver={e => e.preventDefault()}
                  onDrop={handleDropOnRoot}
                >
                  {/* New folder form */}
                  {isCreatingFolder && (
                    <div className="flex items-center gap-1 px-2 py-1">
                      <Input
                        autoFocus
                        value={newFolderName}
                        onChange={e => setNewFolderName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') createFolder()
                          if (e.key === 'Escape') setIsCreatingFolder(false)
                        }}
                        placeholder="Nombre carpeta..."
                        className="h-7 text-xs px-2"
                      />
                      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={createFolder}>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => setIsCreatingFolder(false)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}

                  {/* Folders */}
                  {folders.map(folder => {
                    const folderModules = folder.moduleIds.filter(id => modules.some(m => m.id === id))
                    const canDeleteFolder = isFolderOwner(folder)
                    const canConfigureFolder = isFolderOwner(folder)
                    const canLeaveFolder = !!user?.sharedFolderIds?.includes(folder.id) && !canConfigureFolder
                    return (
                      <div key={folder.id}>
                        <div
                          className="group/folder flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground cursor-pointer transition-colors"
                          onClick={() => toggleFolder(folder.id)}
                          onDragOver={e => e.preventDefault()}
                          onDrop={e => { e.stopPropagation(); handleDropOnFolder(folder.id) }}
                        >
                          {folder.isOpen
                            ? <FolderOpen className="h-4 w-4 shrink-0" />
                            : <Folder className="h-4 w-4 shrink-0" />
                          }
                          <span className="flex-1 truncate font-medium text-xs">{folder.name}</span>
                          {canConfigureFolder ? (
                            <button
                              onClick={async (e) => {
                                e.stopPropagation()
                                await openFolderSettings(folder)
                              }}
                              className="opacity-0 group-hover/folder:opacity-100 p-0.5 rounded hover:bg-secondary transition-all"
                              title="Configurar carpeta"
                            >
                              <Settings2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <ChevronRight className={cn(
                            'h-3 w-3 shrink-0 transition-transform',
                            folder.isOpen && 'rotate-90'
                          )} />
                          {canDeleteFolder ? (
                            <button
                              onClick={e => { e.stopPropagation(); setFolderToDelete(folder.id) }}
                              className="opacity-0 group-hover/folder:opacity-100 p-0.5 rounded hover:text-destructive transition-all"
                              title="Eliminar carpeta"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          ) : null}
                          {canLeaveFolder ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setFolderToLeave(folder)
                              }}
                              className="opacity-0 group-hover/folder:opacity-100 p-0.5 rounded hover:text-destructive transition-all"
                              title="Abandonar carpeta"
                              disabled={isLeavingFolderId === folder.id}
                            >
                              <DoorOpen className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>

                        {/* Folder contents */}
                        {folder.isOpen && (
                          <div className="ml-3 pl-3 border-l border-border space-y-0.5 mt-0.5">
                            {folderModules.length === 0 ? (
                              <p className="text-xs text-muted-foreground px-3 py-1.5 italic">
                                Arrastra módulos aquí
                              </p>
                            ) : (
                              folderModules.map(id => <ModuleButton key={id} moduleId={id} />)
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {/* Root (un-foldered) modules */}
                  {rootModules.map(module => (
                    <ModuleButton key={module.id} moduleId={module.id} />
                  ))}

                  {modules.length === 0 && (
                    <p className="text-xs text-muted-foreground px-3 py-2 italic">
                      Sin módulos aún
                    </p>
                  )}
                </div>
              )}
            </div>
          </nav>

          {/* Footer */}
          <div className="border-t border-border p-4 space-y-2">
            <button
              onClick={() => onNavigate('settings')}
              className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-secondary/80 transition-colors text-left"
            >
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-sm font-medium text-primary">
                  {user?.name?.charAt(0).toUpperCase() ?? 'U'}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{user?.name ?? 'Usuario'}</p>
                <p className="text-xs text-muted-foreground truncate">{user?.email ?? ''}</p>
              </div>
            </button>
            <button
              onClick={() => onNavigate('logout')}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
            >
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </button>
          </div>
        </div>

        <Dialog open={isJoinDialogOpen} onOpenChange={setIsJoinDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Entrar con código</DialogTitle>
              <DialogDescription>
                Añade una carpeta compartida usando el código que te haya pasado su propietario.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Label htmlFor="join-folder-code">Código de carpeta</Label>
              <Input
                id="join-folder-code"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Introduce el código"
                className="font-mono"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsJoinDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleJoinFolder} disabled={!joinCode.trim() || isJoiningFolder}>
                {isJoiningFolder ? 'Entrando...' : 'Entrar'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Folder dialogs */}
        <Dialog open={!!folderToLeave} onOpenChange={(open) => !open && setFolderToLeave(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Abandonar carpeta compartida</DialogTitle>
              <DialogDescription>
                {folderToLeave
                  ? `Vas a abandonar "${folderToLeave.name}" en esta cuenta. Solo desaparecerá para ti; el creador y los demás usuarios seguirán teniendo acceso.`
                  : 'Vas a abandonar esta carpeta compartida.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setFolderToLeave(null)} disabled={!!isLeavingFolderId}>
                Cancelar
              </Button>
              <Button variant="destructive" onClick={handleLeaveFolder} disabled={!folderToLeave || !!isLeavingFolderId}>
                {isLeavingFolderId ? 'Abandonando...' : 'Sí, abandonar'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!folderToConfigure} onOpenChange={(open) => !open && setFolderToConfigure(null)}>
          <DialogContent className="sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Configuración de carpeta</DialogTitle>
              <DialogDescription>
                Gestiona el código compartido y los permisos de los usuarios que ya han entrado en esta carpeta.
              </DialogDescription>
            </DialogHeader>

            {folderToConfigure ? (
              <div className="space-y-5">
                <div className="rounded-xl border border-border bg-muted/30 p-4">
                  <p className="text-sm font-medium text-foreground">{folderToConfigure.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Comparte solo los módulos que están dentro de esta carpeta.
                  </p>
                </div>

                <div className="space-y-3 rounded-xl border border-border p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <Label className="mb-2 block">Permiso por defecto del código</Label>
                      <Select value={selectedShareAccess} onValueChange={(value: 'view' | 'edit') => setSelectedShareAccess(value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="edit">Puede editar</SelectItem>
                          <SelectItem value="view">Solo lectura</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button onClick={handleGenerateFolderCode} disabled={isGeneratingCode}>
                      {isGeneratingCode ? 'Generando...' : 'Generar código'}
                    </Button>
                  </div>

                  {folderToConfigure.accessCode ? (
                    <div className="rounded-lg border border-border/80 bg-background px-3 py-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                        Código activo
                      </p>
                      <p className="mt-2 font-mono text-sm tracking-[0.22em] text-foreground">
                        {folderToConfigure.accessCode}
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Permiso inicial: {folderToConfigure.accessLevel === 'view' ? 'solo lectura' : 'edición'}
                      </p>
                      {folderToConfigure.expiresAt ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Expira el {new Date(folderToConfigure.expiresAt).toLocaleString('es-ES')}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Esta carpeta aún no tiene un código activo.
                    </p>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-border p-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Usuarios con acceso</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Aquí puedes cambiar si cada usuario puede editar o solo ver esta carpeta.
                    </p>
                  </div>

                  {isLoadingMembers ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Cargando usuarios...
                    </div>
                  ) : folderMembers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Todavía no ha entrado nadie con el código de esta carpeta.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {folderMembers.map((member) => (
                        <div key={member.id} className="flex flex-col gap-3 rounded-lg border border-border/70 bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">
                              {member.name || member.email}
                            </p>
                            <p className="text-xs text-muted-foreground break-all">
                              {member.email}
                            </p>
                          </div>
                          <div className="w-full sm:w-44">
                            <Select
                              value={member.accessLevel}
                              onValueChange={(value: 'view' | 'edit') => void handleUpdateMemberAccess(member.id, value)}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="edit">Puede editar</SelectItem>
                                <SelectItem value="view">Solo lectura</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>

        <Dialog open={!!folderToDelete} onOpenChange={(open) => !open && setFolderToDelete(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Eliminar carpeta</DialogTitle>
              <DialogDescription className="text-destructive font-medium mt-2">
                Advertencia: Al eliminar esta carpeta, <strong>también se eliminarán de forma permanente todos los módulos que contiene</strong> y sus respectivos registros.
                <br /><br />
                Esta acción no se puede deshacer. ¿Deseas continuar?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setFolderToDelete(null)}>Cancelar</Button>
              <Button variant="destructive" onClick={confirmDeleteFolder}>Sí, eliminar todo</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </aside>
    </>
  )
}
