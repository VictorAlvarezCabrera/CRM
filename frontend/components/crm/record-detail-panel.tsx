'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Mail,
  Phone,
  Edit3,
  Target,
  CheckCircle2,
  FileText,
  Send,
  PhoneCall,
  StickyNote,
  RefreshCw,
  Globe,
  Reply,
} from 'lucide-react'
import { useCRM } from '@/lib/crm-context'
import { useAuth } from '@/lib/auth-context'
import type { Module, Record as CRMRecord, ActivityItem } from '@/lib/crm-types'
import { cn } from '@/lib/utils'

interface RecordDetailPanelProps {
  module: Module
  record: CRMRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface RelatedEmail {
  id: string
  senderName: string | null
  senderEmail: string | null
  subject: string | null
  receivedAt: Date
  isRead: boolean
}

function buildGmailComposeUrl(email: string) {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`
}

function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function isLikelyUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value)
}

export function RecordDetailPanel({ module, record, open, onOpenChange }: RecordDetailPanelProps) {
  const { user } = useAuth()
  const { updateRecordStage, addActivity, getRecordActivities, refreshRecord, stages, isModuleReadOnly } = useCRM()
  const [newNote, setNewNote] = useState('')
  const [activityType, setActivityType] = useState<'note' | 'email' | 'call'>('note')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [recordActivities, setRecordActivities] = useState<ActivityItem[]>([])
  const [relatedEmails, setRelatedEmails] = useState<RelatedEmail[]>([])
  const isSharedReadOnly = isModuleReadOnly(module.id)
  const recordId = record?.id ?? null
  const activities = recordId && recordActivities.length > 0 ? recordActivities : (recordId ? getRecordActivities(module.id, recordId) : [])
  const moduleStages = stages[module.id] || []
  const hasPipeline = moduleStages.length > 0
  const recordData = record?.data || {}
  const displayName = String(recordData.name || recordData.nombre || 'Detalles del registro')
  const emailField = module.fields.find((field) => field.type === 'email' && isValidEmail(recordData[field.id]))
  const emailValue = emailField ? String(recordData[emailField.id]) : null
  const phoneField = module.fields.find((field) => field.type === 'phone' && recordData[field.id])
  const phoneValue = phoneField ? String(recordData[phoneField.id]) : null
  const websiteField = module.fields.find((field) => (
    (field.type === 'url' || field.name.toLowerCase().includes('web')) && isLikelyUrl(recordData[field.id])
  ))
  const websiteValue = websiteField ? String(recordData[websiteField.id]) : null

  const fetchRecordActivities = async () => {
    if (!user?.tenantId || !recordId || !open) return

    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/records/${recordId}/activities`,
        { headers: { 'x-tenant-id': user.tenantId } }
      )
      const json = await res.json()
      if (!res.ok || !json.success) return

      setRecordActivities(
        json.data.map((activity: Record<string, unknown>) => ({
          id: activity.id as string,
          recordId,
          moduleId: module.id,
          type: (activity.type as ActivityItem['type']) || 'note',
          content: (activity.content as string) || '',
          user: 'Admin',
          createdAt: new Date(activity.created_at as string),
        }))
      )
    } catch (err) {
      console.error('[RecordDetailPanel] Failed to fetch activities:', err)
    }
  }

  const fetchRelatedEmails = async () => {
    if (!user?.tenantId || !recordId || !open) return

    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/records/${recordId}/emails`,
        { headers: { 'x-tenant-id': user.tenantId } }
      )
      const json = await res.json()
      if (!res.ok || !json.success) return

      setRelatedEmails(
        json.data.map((email: Record<string, unknown>) => ({
          id: email.id as string,
          senderName: (email.sender_name as string) || null,
          senderEmail: (email.sender_email as string) || null,
          subject: (email.subject as string) || null,
          receivedAt: new Date(email.received_at as string),
          isRead: Boolean(email.is_read),
        }))
      )
    } catch (err) {
      console.error('[RecordDetailPanel] Failed to fetch related emails:', err)
    }
  }

  useEffect(() => {
    void fetchRecordActivities()
    void fetchRelatedEmails()
  }, [user?.tenantId, recordId, module.id, open])

  if (!record) return null
  const safeRecordId = record.id

  const handleStageChange = (newStage: string) => {
    if (isSharedReadOnly) return
    updateRecordStage(module.id, safeRecordId, newStage)
  }

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await refreshRecord(module.id, safeRecordId)
    setIsRefreshing(false)
  }

  const handleAddActivity = async () => {
    if (!newNote.trim() || isSharedReadOnly) return

    let content = newNote
    if (activityType === 'email') {
      content = `Email enviado: ${newNote}`
    } else if (activityType === 'call') {
      content = `Llamada registrada: ${newNote}`
    }

    await addActivity({
      recordId: safeRecordId,
      moduleId: module.id,
      type: activityType,
      content,
      user: 'Admin',
    })
    setNewNote('')
    await fetchRecordActivities()
  }

  const getActivityIcon = (type: ActivityItem['type']) => {
    switch (type) {
      case 'email': return Mail
      case 'call': return Phone
      case 'note': return Edit3
      case 'status_change': return Target
      case 'created': return CheckCircle2
      case 'updated': return FileText
      default: return FileText
    }
  }

  const getActivityColor = (type: ActivityItem['type']) => {
    switch (type) {
      case 'email': return 'bg-blue-500'
      case 'call': return 'bg-green-500'
      case 'note': return 'bg-amber-500'
      case 'status_change': return 'bg-purple-500'
      case 'created': return 'bg-emerald-500'
      case 'updated': return 'bg-slate-500'
      default: return 'bg-muted'
    }
  }

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-hidden p-0 sm:max-w-2xl">
        <SheetHeader className="shrink-0 border-b border-border bg-gradient-to-b from-secondary/70 to-background px-6 py-6 pr-14">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <Badge variant="secondary" className="rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.18em]">
                  {module.name}
                </Badge>
                <SheetTitle className="text-2xl leading-tight">
                  {displayName}
                </SheetTitle>
                <SheetDescription>
                  Consulta los datos clave de esta ficha y trabaja desde aquí sin buscar la información.
                </SheetDescription>
              </div>

              <div className="flex items-center gap-2 self-start">
                {hasPipeline ? (
                  <div className="space-y-1">
                    <Select value={record.stage || moduleStages[0]?.id} onValueChange={handleStageChange}>
                      <SelectTrigger className="w-48 bg-background shadow-sm" disabled={isSharedReadOnly}>
                        <SelectValue placeholder="Selecciona etapa" />
                      </SelectTrigger>
                      <SelectContent>
                        {moduleStages.map((stage) => (
                          <SelectItem key={stage.id} value={stage.id}>{stage.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Etapa del embudo: indica en qué punto del proceso está este registro.
                    </p>
                  </div>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                  title="Recargar datos del servidor"
                  className="gap-1.5 shadow-sm"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
                  Actualizar
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border/70 bg-background/90 p-4 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Actividad
                </p>
                <p className="mt-2 text-sm font-medium text-foreground">
                  {activities.length} registros
                </p>
              </div>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto bg-muted/20">
          <div className="space-y-8 px-6 py-6">
            <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
              <div className="mb-5">
                <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Vista util
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Acciones directas y datos importantes de esta ficha.
                </p>
              </div>

              <div className="rounded-2xl border border-border/60 bg-background p-5 shadow-sm">
                <div className="grid gap-4 lg:grid-cols-[1.25fr_0.95fr]">
                  <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-sm">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      Acciones rapidas
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {emailValue ? (
                        <Button asChild className="gap-2">
                          <a href={buildGmailComposeUrl(emailValue)} target="_blank" rel="noopener noreferrer">
                            <Mail className="h-4 w-4" />
                            Redactar en Gmail
                          </a>
                        </Button>
                      ) : null}
                      {phoneValue ? (
                        <Button asChild variant="outline" className="gap-2">
                          <a href={`tel:${phoneValue}`}>
                            <Phone className="h-4 w-4" />
                            Llamar
                          </a>
                        </Button>
                      ) : null}
                      {websiteValue ? (
                        <Button asChild variant="outline" className="gap-2">
                          <a href={websiteValue} target="_blank" rel="noopener noreferrer">
                            <Globe className="h-4 w-4" />
                            Abrir web
                          </a>
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      Resumen
                    </p>
                    <p className="mt-2 text-sm text-foreground">
                      {emailValue || phoneValue || websiteValue
                        ? 'Aquí tienes lo principal para contactar o seguir esta ficha.'
                        : 'Esta ficha todavía no tiene acciones directas disponibles.'}
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="rounded-xl border border-border/60 bg-card p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      Ficha
                    </p>
                    <p className="mt-2 text-sm font-medium text-foreground break-words">
                      {displayName}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      Email principal
                    </p>
                    <p className="mt-2 text-sm font-medium text-foreground break-all">
                      {emailValue || 'No disponible'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      Telefono
                    </p>
                    <p className="mt-2 text-sm font-medium text-foreground">
                      {phoneValue || 'No disponible'}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
              <div className="mb-5">
                <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Correos reales
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Ultimos correos detectados en Gmail para el email principal de este registro.
                </p>
              </div>

              {relatedEmails.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted-foreground">
                  No hay correos vinculados a este registro todavia.
                </div>
              ) : (
                <div className="space-y-3">
                  {relatedEmails.map((email) => (
                    <div key={email.id} className="rounded-xl border border-border/60 bg-background p-4 shadow-sm">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium text-foreground">
                              {email.senderName || email.senderEmail || 'Correo recibido'}
                            </p>
                            {!email.isRead ? (
                              <Badge className="rounded-full bg-primary/10 text-primary hover:bg-primary/10">
                                Nuevo
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground break-all">
                            {email.senderEmail || 'Sin remitente'}
                          </p>
                          <p className="mt-3 text-sm text-foreground">
                            {email.subject || 'Sin asunto'}
                          </p>
                        </div>

                        {email.senderEmail ? (
                          <Button asChild variant="outline" size="sm" className="gap-2 self-start">
                            <a href={buildGmailComposeUrl(email.senderEmail)} target="_blank" rel="noopener noreferrer">
                              <Reply className="h-4 w-4" />
                              Responder
                            </a>
                          </Button>
                        ) : null}
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">
                        {formatDate(email.receivedAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
              <div className="mb-5">
                <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Seguimiento manual
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Usa este bloque para dejar notas internas, registrar llamadas o apuntar correos importantes.
                </p>
              </div>

              <div className="mb-6 rounded-2xl border border-border/70 bg-muted/30 p-4">
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={activityType === 'note' ? 'default' : 'outline'}
                    onClick={() => setActivityType('note')}
                    className="gap-1.5"
                    disabled={isSharedReadOnly}
                  >
                    <StickyNote className="h-3.5 w-3.5" />
                    Nota
                  </Button>
                  <Button
                    size="sm"
                    variant={activityType === 'email' ? 'default' : 'outline'}
                    onClick={() => setActivityType('email')}
                    className="gap-1.5"
                    disabled={isSharedReadOnly}
                  >
                    <Send className="h-3.5 w-3.5" />
                    Email
                  </Button>
                  <Button
                    size="sm"
                    variant={activityType === 'call' ? 'default' : 'outline'}
                    onClick={() => setActivityType('call')}
                    className="gap-1.5"
                    disabled={isSharedReadOnly}
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Llamada
                  </Button>
                </div>
                <div className="mt-4 space-y-3">
                  <Textarea
                    placeholder={
                      activityType === 'note'
                        ? 'Anade una nota con contexto util...'
                        : activityType === 'email'
                          ? 'Resume el email enviado o recibido...'
                          : 'Resume lo hablado en la llamada...'
                    }
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    className="min-h-[104px] resize-none bg-background"
                    disabled={isSharedReadOnly}
                  />
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-muted-foreground">
                      Se guardara en la linea temporal del registro.
                    </p>
                    <Button
                      onClick={handleAddActivity}
                      disabled={!newNote.trim() || isSharedReadOnly}
                      className="min-w-40"
                    >
                      Añadir {activityType === 'note' ? 'nota' : activityType === 'email' ? 'email' : 'llamada'}
                    </Button>
                  </div>
                </div>
              </div>

              <div className="relative">
                <div className="absolute bottom-2 left-[15px] top-2 w-px bg-border" />
                <div className="space-y-5">
                  {activities.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted-foreground">
                      Sin actividad todavía
                    </div>
                  ) : (
                    activities.map((activity) => {
                      const Icon = getActivityIcon(activity.type)
                      const color = getActivityColor(activity.type)

                      return (
                        <div key={activity.id} className="relative flex gap-4">
                          <div className={cn(
                            'relative z-10 mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-background',
                            color
                          )}>
                            <Icon className="h-3.5 w-3.5 text-white" />
                          </div>
                          <div className="min-w-0 flex-1 rounded-xl border border-border/60 bg-background p-4 shadow-sm">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <p className="text-sm font-medium text-foreground">{activity.content}</p>
                              <Badge variant="outline" className="rounded-full text-[11px] capitalize">
                                {activity.type.replace('_', ' ')}
                              </Badge>
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">
                              {activity.user} • {formatDate(activity.createdAt)}
                            </p>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
