'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from '@/components/ui/sheet'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCRM } from '@/lib/crm-context'
import type { Module, Record as CRMRecord } from '@/lib/crm-types'

interface RecordFormPanelProps {
  module: Module
  record: CRMRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function RecordFormPanel({ module, record, open, onOpenChange }: RecordFormPanelProps) {
  const { addRecord, updateRecord, isModuleReadOnly } = useCRM()
  const [formData, setFormData] = useState<{ [key: string]: unknown }>({})
  const [submitError, setSubmitError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const isEditing = record !== null
  const isSharedReadOnly = isModuleReadOnly(module.id)

  useEffect(() => {
    setSubmitError('')
    setIsSubmitting(false)
    if (record) {
      setFormData(record.data)
    } else {
      // Initialize with default values
      const defaults: { [key: string]: unknown } = {}
      module.fields.forEach((field) => {
        if (field.type === 'checkbox') {
          defaults[field.id] = false
        } else if (field.type === 'number') {
          defaults[field.id] = ''
        } else {
          defaults[field.id] = ''
        }
      })
      setFormData(defaults)
    }
  }, [record, module.fields])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitError('')

    if (isSharedReadOnly) {
      setSubmitError('No tienes permisos para editar esta carpeta.')
      return
    }

    setIsSubmitting(true)

    if (isEditing && record) {
      await updateRecord(module.id, record.id, formData as CRMRecord['data'])
      setIsSubmitting(false)
      onOpenChange(false)
    } else {
      const result = await addRecord(module.id, formData as CRMRecord['data'])
      setIsSubmitting(false)
      if (!result.success) {
        setSubmitError(result.error || 'No se pudo crear el registro.')
        return
      }
      onOpenChange(false)
    }
  }

  const updateField = (fieldId: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [fieldId]: value }))
  }

  const renderFieldInput = (field: typeof module.fields[number]) => {
    const value = formData[field.id]

    switch (field.type) {
      case 'text':
      case 'email':
      case 'phone':
      case 'url':
        return (
          <Input
            type={field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : 'text'}
            value={String(value || '')}
            onChange={(e) => updateField(field.id, e.target.value)}
            placeholder={`Introduce ${field.name.toLowerCase()}...`}
          />
        )

      case 'paragraph':
        return (
          <Textarea
            value={String(value || '')}
            onChange={(e) => updateField(field.id, e.target.value)}
            placeholder={`Introduce ${field.name.toLowerCase()}...`}
            rows={3}
          />
        )

      case 'number':
        return (
          <Input
            type="number"
            value={String(value || '')}
            onChange={(e) => updateField(field.id, e.target.value ? Number(e.target.value) : '')}
            placeholder={`Introduce ${field.name.toLowerCase()}...`}
          />
        )

      case 'date':
        return (
          <Input
            type="date"
            value={String(value || '')}
            onChange={(e) => updateField(field.id, e.target.value)}
          />
        )

      case 'checkbox':
        return (
          <div className="flex items-center gap-3 pt-2">
            <Switch
              checked={Boolean(value)}
              onCheckedChange={(checked) => updateField(field.id, checked)}
            />
            <span className="text-sm text-muted-foreground">
              {value ? 'Sí' : 'No'}
            </span>
          </div>
        )

      case 'dropdown':
        return (
          <Select
            value={String(value || '')}
            onValueChange={(v) => updateField(field.id, v)}
          >
            <SelectTrigger>
              <SelectValue placeholder={`Select ${field.name.toLowerCase()}...`} />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )

      default:
        return (
          <Input
            value={String(value || '')}
            onChange={(e) => updateField(field.id, e.target.value)}
            placeholder={`Enter ${field.name.toLowerCase()}...`}
          />
        )
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto p-6 sm:p-8">
        <SheetHeader className="pb-6">
          <SheetTitle className="text-xl">
            {isEditing ? 'Editar' : 'Nuevo'} {module.name.slice(0, -1)}
          </SheetTitle>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="flex flex-col h-[calc(100%-4rem)]">
          <div className="flex-1 space-y-6">
            {submitError ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {submitError}
              </div>
            ) : null}
            {module.fields.map((field) => (
              <div key={field.id} className="space-y-2.5">
                <Label htmlFor={field.id} className="text-sm font-medium">
                  {field.name}
                  {field.required && (
                    <span className="ml-1 text-destructive">*</span>
                  )}
                </Label>
                {renderFieldInput(field)}
              </div>
            ))}
          </div>

          <SheetFooter className="pt-6 mt-8 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="mr-2"
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || isSharedReadOnly}>
              {isEditing ? 'Guardar cambios' : 'Crear'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
