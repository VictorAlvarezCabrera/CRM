'use client'

import { Search, Bell, Command, Mailbox, Trash2, ExternalLink, X, Menu, Moon, Sun, Monitor } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useAuth } from '@/lib/auth-context'
import { useTheme } from 'next-themes'

interface Notification {
  id: string
  sender: string
  sender_name?: string
  sender_email?: string
  subject: string
  received_at: string
  is_read: boolean
}

interface HeaderProps {
  onOpenCommandPalette: () => void
  onNavigate?: (view: string) => void
  onOpenMobileMenu?: () => void
}

export function Header({ onOpenCommandPalette, onNavigate, onOpenMobileMenu }: HeaderProps) {
  const { user } = useAuth()
  const { theme, setTheme } = useTheme()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false)

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

  const headers = () => ({ 'x-tenant-id': user?.tenantId || '' })

  const syncInbox = async () => {
    if (!user?.tenantId) return
    try {
      await fetch(`${API_URL}/api/notifications/sync?tenantId=${user.tenantId}`, {
        method: 'POST',
        headers: headers()
      })
    } catch (err) {
      console.error('Auto-sync failed:', err)
    }
  }

  const fetchNotifications = async () => {
    if (!user?.tenantId) return
    try {
      const res = await fetch(`${API_URL}/api/notifications?tenantId=${user.tenantId}`, {
        headers: headers()
      })
      if (res.ok) {
        const data = await res.json()
        setNotifications(data)
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err)
    }
  }

  useEffect(() => {
    if (!user?.tenantId) return
    const loadNotifications = async () => {
      await syncInbox()
      await fetchNotifications()
    }

    loadNotifications()
    const interval = setInterval(fetchNotifications, 60000)
    return () => clearInterval(interval)
  }, [user?.tenantId]) // eslint-disable-line react-hooks/exhaustive-deps

  const markAsRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!user?.tenantId) return
    try {
      await fetch(`${API_URL}/api/notifications/${id}/read?tenantId=${user.tenantId}`, {
        method: 'PUT', headers: headers()
      })
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
    } catch (err) {
      console.error('Failed to mark notification as read:', err)
    }
  }

  const markAllAsRead = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!user?.tenantId) return
    try {
      await fetch(`${API_URL}/api/notifications/read-all?tenantId=${user.tenantId}`, {
        method: 'PUT', headers: headers()
      })
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err)
    }
  }

  // ── DELETE a single notification ──────────────────────────────
  const deleteNotification = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!user?.tenantId) return
    try {
      await fetch(`${API_URL}/api/notifications/${id}`, {
        method: 'DELETE', headers: headers()
      })
      setNotifications(prev => prev.filter(n => n.id !== id))
    } catch (err) {
      console.error('Failed to delete notification:', err)
    }
  }

  // ── DELETE all notifications ──────────────────────────────────
  const deleteAllNotifications = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!user?.tenantId) return
    try {
      await fetch(`${API_URL}/api/notifications`, {
        method: 'DELETE', headers: headers()
      })
      setNotifications([])
    } catch (err) {
      console.error('Failed to delete all notifications:', err)
    }
  }

  // ── Go to matching record ─────────────────────────────────────
  const goToRecord = async (senderEmail: string | undefined, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!user?.tenantId || !onNavigate || !senderEmail) return
    try {
      const res = await fetch(
        `${API_URL}/api/notifications/find-record?email=${encodeURIComponent(senderEmail)}`,
        { headers: headers() }
      )
      const json = await res.json()
      if (json.success && json.data) {
        onNavigate(`module:${json.data.module_id}`)
        setIsDropdownOpen(false)
      }
    } catch (err) {
      console.error('Failed to find record:', err)
    }
  }

  useEffect(() => {
    const handleClickOutside = () => setIsDropdownOpen(false)
    if (isDropdownOpen) document.addEventListener('click', handleClickOutside)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [isDropdownOpen])

  useEffect(() => {
    const handleClickOutside = () => setIsThemeMenuOpen(false)
    if (isThemeMenuOpen) document.addEventListener('click', handleClickOutside)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [isThemeMenuOpen])

  const unreadCount = notifications.filter(n => !n.is_read).length

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card px-6">
      {/* Mobile Menu & Search */}
      <div className="flex flex-1 items-center gap-3">
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            className="md:hidden flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground shrink-0"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <button
          onClick={onOpenCommandPalette}
          className="relative w-full max-w-md flex items-center gap-3 h-9 px-3 rounded-lg bg-secondary text-muted-foreground hover:bg-secondary/80 transition-colors text-left"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="text-sm flex-1 truncate">Buscar o ir a...</span>
          <kbd className="hidden sm:flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-border bg-card text-xs text-muted-foreground">
            <Command className="h-3 w-3" />
            <span>K</span>
          </kbd>
        </button>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-4 ml-4">
        <div className="relative" onClick={e => e.stopPropagation()}>
          <button
            onClick={() => setIsThemeMenuOpen(!isThemeMenuOpen)}
            className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            title="Cambiar tema"
          >
            {theme === 'dark' ? <Moon className="h-4 w-4" /> : theme === 'light' ? <Sun className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
          </button>

          {isThemeMenuOpen && (
            <div className="absolute right-0 mt-2 w-44 rounded-xl border border-border bg-card shadow-xl z-50 overflow-hidden">
              <button
                onClick={() => { setTheme('light'); setIsThemeMenuOpen(false) }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm text-left text-foreground transition-colors hover:bg-secondary/40"
              >
                <Sun className="h-4 w-4" />
                Claro
              </button>
              <button
                onClick={() => { setTheme('dark'); setIsThemeMenuOpen(false) }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm text-left text-foreground transition-colors hover:bg-secondary/40"
              >
                <Moon className="h-4 w-4" />
                Oscuro
              </button>
              <button
                onClick={() => { setTheme('system'); setIsThemeMenuOpen(false) }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm text-left text-foreground transition-colors hover:bg-secondary/40"
              >
                <Monitor className="h-4 w-4" />
                Sistema
              </button>
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="relative" onClick={e => e.stopPropagation()}>
          <button
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-destructive" />
            )}
          </button>

          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 w-96 rounded-xl border border-border bg-card shadow-xl z-50 overflow-hidden">
              {/* Header row */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-secondary/30">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-sm">Notificaciones</h3>
                  {unreadCount > 0 && (
                    <span className="text-xs bg-primary text-primary-foreground rounded-full px-1.5 py-0.5 font-medium">
                      {unreadCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-xs text-primary hover:underline"
                    >
                      Marcar leídas
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      onClick={deleteAllNotifications}
                      className="text-xs text-muted-foreground hover:text-destructive flex items-center gap-1 transition-colors"
                      title="Eliminar todas"
                    >
                      <Trash2 className="h-3 w-3" />
                      Limpiar
                    </button>
                  )}
                </div>
              </div>

              {/* List */}
              <div className="max-h-[420px] overflow-y-auto divide-y divide-border">
                {notifications.length === 0 ? (
                  <div className="p-10 text-center flex flex-col items-center justify-center space-y-3">
                    <Mailbox className="h-8 w-8 text-muted-foreground opacity-40" />
                    <p className="text-sm text-muted-foreground">Sin notificaciones</p>
                  </div>
                ) : (
                  notifications.map(notif => (
                    <div
                      key={notif.id}
                      className={`group relative px-4 py-3 text-sm transition-colors ${!notif.is_read
                        ? 'bg-primary/5 hover:bg-primary/10'
                        : 'hover:bg-secondary/40'
                        }`}
                    >
                      {/* Unread dot */}
                      {!notif.is_read && (
                        <span className="absolute left-1.5 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-primary" />
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onClick={e => !notif.is_read && markAsRead(notif.id, e)}
                        >
                          <p className="font-medium text-foreground truncate">
                            {notif.sender_name || notif.sender || notif.sender_email || 'Usuario'}
                          </p>
                          {notif.sender_email ? (
                            <p className="text-xs text-muted-foreground/70 truncate mt-0.5">
                              {notif.sender_email}
                            </p>
                          ) : null}
                          <p className="text-muted-foreground line-clamp-2 leading-relaxed text-xs mt-0.5">
                            {notif.subject}
                          </p>
                          <p className="text-xs text-muted-foreground/50 mt-1.5">
                            {new Date(notif.received_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                          </p>
                        </div>

                        {/* Action buttons – visible on hover */}
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 pt-0.5">
                          {/* Go to record */}
                          <button
                            onClick={e => goToRecord(notif.sender_email, e)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
                            title="Ir al registro coincidente"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                          {/* Delete */}
                          <button
                            onClick={e => deleteNotification(notif.id, e)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            title="Eliminar notificación"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Avatar */}
        <button className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <span className="text-sm font-medium">
            {user?.name?.charAt(0).toUpperCase() ?? 'U'}
          </span>
        </button>
      </div>
    </header>
  )
}
