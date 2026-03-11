'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCRM } from '@/lib/crm-context'
import { useAuth } from '@/lib/auth-context'
import type { Module } from '@/lib/crm-types'
import { Users, Building2, Box, Briefcase, Folder, FileText } from 'lucide-react'

const iconOptions = [
  { value: 'Users', label: 'Users', icon: Users },
  { value: 'Building2', label: 'Building', icon: Building2 },
  { value: 'Box', label: 'Box', icon: Box },
  { value: 'Briefcase', label: 'Briefcase', icon: Briefcase },
  { value: 'Folder', label: 'Folder', icon: Folder },
  { value: 'FileText', label: 'Document', icon: FileText },
]

interface NewModuleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: (moduleId: string) => void
}

export function NewModuleDialog({ open, onOpenChange, onSuccess }: NewModuleDialogProps) {
  const { addModule } = useCRM()
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('Box')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || isSubmitting) return
    if (!user?.tenantId) {
      setError('No hay una sesion valida para crear el modulo.')
      return
    }

    setIsSubmitting(true)
    setError('')
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/modules`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-tenant-id': user.tenantId },
          body: JSON.stringify({
            name: name.trim(),
            slug: name.trim().toLowerCase().replace(/\s+/g, '-'),
            icon,
            fields: [],
          }),
        }
      )
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo crear el modulo.')

      const newModule: Module = {
        id: json.data.id,
        name: json.data.name,
        slug: json.data.slug,
        icon: json.data.icon,
        fields: json.data.fields || [],
        createdAt: new Date(json.data.created_at),
      }

      addModule(newModule)
      setName('')
      setIcon('Box')
      onOpenChange(false)
      onSuccess(newModule.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el modulo.')
      console.error('[NewModuleDialog] Failed to create module:', err)
    } finally {
      setIsSubmitting(false)
    }
  }


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Crear nuevo módulo</DialogTitle>
          <DialogDescription>
            Define una nueva entidad de datos para tu CRM. Puedes añadir campos después de crearlo.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nombre del módulo</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Contactos, Proyectos, Tareas..."
              />
            </div>

            {error ? (
              <p className="text-sm text-destructive">{error}</p>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="icon">Icono</Label>
              <Select value={icon} onValueChange={setIcon}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {iconOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      <div className="flex items-center gap-2">
                        <option.icon className="h-4 w-4" />
                        {option.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setError('')
                onOpenChange(false)
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Crear módulo
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
