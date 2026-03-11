'use client'

import { useEffect, useState, useRef } from 'react'
import {
  Plus, GripVertical, Trash2, Type, Hash, Calendar, ChevronDown,
  Mail, Phone, Link2, ToggleLeft, AlignLeft, AlertTriangle, Pencil, Check, X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCRM } from '@/lib/crm-context'
import { FIELD_TYPE_LABELS, type FieldType, type ModuleField } from '@/lib/crm-types'
import { cn } from '@/lib/utils'

const fieldTypeIcons: { [key in FieldType]: React.ComponentType<{ className?: string }> } = {
  text: Type,
  paragraph: AlignLeft,
  number: Hash,
  dropdown: ChevronDown,
  date: Calendar,
  checkbox: ToggleLeft,
  email: Mail,
  phone: Phone,
  url: Link2,
}

interface ModuleBuilderProps {
  onCreateModule: () => void
}

export function ModuleBuilder({ onCreateModule }: ModuleBuilderProps) {
  const { modules, addField, updateField, deleteField, updateModule, deleteModule, isModuleReadOnly } = useCRM()
  const editableModules = modules.filter((module) => !isModuleReadOnly(module.id))

  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(
    editableModules.length > 0 ? editableModules[0].id : null
  )

  // ── Module name editing ──────────────────────────────────────
  const [isEditingName, setIsEditingName] = useState(false)
  const [editingName, setEditingName] = useState('')

  // ── Add field dialog ─────────────────────────────────────────
  const [isAddFieldOpen, setIsAddFieldOpen] = useState(false)
  const [newFieldName, setNewFieldName] = useState('')
  const [newFieldType, setNewFieldType] = useState<FieldType>('text')
  const [newFieldOptions, setNewFieldOptions] = useState<string[]>([])
  const [newOptionInput, setNewOptionInput] = useState('')

  // ── Inline field editing ─────────────────────────────────────
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null)
  const [editingFieldName, setEditingFieldName] = useState('')
  const [editingFieldType, setEditingFieldType] = useState<FieldType>('text')
  const [editingFieldOptions, setEditingFieldOptions] = useState<string[]>([])
  const [editingOptionInput, setEditingOptionInput] = useState('')

  // ── Delete module dialog ─────────────────────────────────────
  const [isDeleteModuleOpen, setIsDeleteModuleOpen] = useState(false)

  // ── Drag and drop ─────────────────────────────────────────────
  const dragIndex = useRef<number | null>(null)
  const dragOverIndex = useRef<number | null>(null)

  const selectedModule = editableModules.find(m => m.id === selectedModuleId)
  const isSharedReadOnly = selectedModule ? isModuleReadOnly(selectedModule.id) : false

  useEffect(() => {
    if (editableModules.length === 0) {
      setSelectedModuleId(null)
      return
    }

    if (!selectedModuleId || !editableModules.some((module) => module.id === selectedModuleId)) {
      setSelectedModuleId(editableModules[0].id)
    }
  }, [editableModules, selectedModuleId])

  // ── Handlers ─────────────────────────────────────────────────

  const handleStartEditName = () => {
    if (isSharedReadOnly) return
    if (!selectedModule) return
    setEditingName(selectedModule.name)
    setIsEditingName(true)
  }

  const handleSaveName = () => {
    if (isSharedReadOnly) return
    if (!selectedModuleId || !editingName.trim()) return
    updateModule(selectedModuleId, { name: editingName.trim() })
    setIsEditingName(false)
  }

  const handleAddField = () => {
    if (isSharedReadOnly) return
    if (!selectedModuleId || !newFieldName.trim()) return
    const newField: ModuleField = {
      id: `field-${Date.now()}`,
      name: newFieldName.trim(),
      type: newFieldType,
      options: newFieldType === 'dropdown' ? newFieldOptions : undefined,
    }
    addField(selectedModuleId, newField)
    setNewFieldName('')
    setNewFieldType('text')
    setNewFieldOptions([])
    setNewOptionInput('')
    setIsAddFieldOpen(false)
  }

  const addOption = () => {
    const opt = newOptionInput.trim()
    if (!opt || newFieldOptions.includes(opt)) return
    setNewFieldOptions(prev => [...prev, opt])
    setNewOptionInput('')
  }

  const removeOption = (opt: string) => {
    setNewFieldOptions(prev => prev.filter(o => o !== opt))
  }

  const handleStartEditField = (field: ModuleField) => {
    if (isSharedReadOnly) return
    setEditingFieldId(field.id)
    setEditingFieldName(field.name)
    setEditingFieldType(field.type)
    setEditingFieldOptions(field.options || [])
    setEditingOptionInput('')
  }

  const handleSaveField = () => {
    if (isSharedReadOnly) return
    if (!selectedModuleId || !editingFieldId || !editingFieldName.trim()) return
    updateField(selectedModuleId, editingFieldId, {
      name: editingFieldName.trim(),
      type: editingFieldType,
      options: editingFieldType === 'dropdown' ? editingFieldOptions : undefined,
    })
    setEditingFieldId(null)
  }

  const addEditingOption = () => {
    const opt = editingOptionInput.trim()
    if (!opt || editingFieldOptions.includes(opt)) return
    setEditingFieldOptions(prev => [...prev, opt])
    setEditingOptionInput('')
  }

  const removeEditingOption = (opt: string) => {
    setEditingFieldOptions(prev => prev.filter(o => o !== opt))
  }

  const handleDeleteModule = () => {
    if (isSharedReadOnly) return
    if (!selectedModuleId) return
    deleteModule(selectedModuleId)
    setIsDeleteModuleOpen(false)
    const remaining = editableModules.filter(m => m.id !== selectedModuleId)
    setSelectedModuleId(remaining.length > 0 ? remaining[0].id : null)
  }

  // ── Real drag-and-drop for field reordering ───────────────────
  const handleDragStart = (index: number) => {
    dragIndex.current = index
  }

  const handleDragEnter = (index: number) => {
    dragOverIndex.current = index
  }

  const handleDragEnd = () => {
    if (isSharedReadOnly) return
    if (!selectedModule) return
    const from = dragIndex.current
    const to = dragOverIndex.current
    if (from === null || to === null || from === to) return

    const reordered = [...selectedModule.fields]
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)

    // Persist reordered fields via updateModule
    updateModule(selectedModule.id, { fields: reordered })

    dragIndex.current = null
    dragOverIndex.current = null
  }

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Constructor de módulos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Crea y configura entidades de datos personalizadas para tu CRM
          </p>
        </div>
        <Button onClick={onCreateModule} className="gap-2" disabled={isSharedReadOnly}>
          <Plus className="h-4 w-4" />
          Nuevo módulo
        </Button>
      </div>

      {/* Module Selector Tabs */}
      {editableModules.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-border pb-0">
          {editableModules.map((module) => (
            <button
              key={module.id}
              onClick={() => {
                setSelectedModuleId(module.id)
                setIsEditingName(false)
                setEditingFieldId(null)
              }}
              className={cn(
                'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
                selectedModuleId === module.id
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {module.name}
            </button>
          ))}
        </div>
      )}

      {/* No modules empty state */}
      {editableModules.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border py-20 text-center">
          <p className="text-muted-foreground mb-4">
            No tienes módulos editables en este espacio.
          </p>
        </div>
      )}

      {/* Module Editor Card */}
      {selectedModule && (
        <Card className="shadow-sm">
          <CardHeader className="px-6 py-5 border-b border-border">
            <div className="flex items-center justify-between gap-4">
              {/* Module name – editable inline */}
              {isEditingName ? (
                <div className="flex items-center gap-2 flex-1">
                  <Input
                    autoFocus
                    value={editingName}
                    onChange={e => setEditingName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleSaveName(); if (e.key === 'Escape') setIsEditingName(false) }}
                    className="h-8 text-base font-semibold max-w-xs"
                  />
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={handleSaveName} disabled={isSharedReadOnly}>
                    <Check className="h-4 w-4 text-emerald-500" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setIsEditingName(false)}>
                    <X className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2 flex-1">
                  <CardTitle className="text-lg">{selectedModule.name}</CardTitle>
                  <button
                    onClick={handleStartEditName}
                    disabled={isSharedReadOnly}
                    className="p-1 rounded opacity-40 hover:opacity-100 transition-opacity"
                    title="Renombrar módulo"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 shrink-0">
                <Badge variant="secondary" className="font-normal">
                  {selectedModule.fields.length} campos
                </Badge>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsDeleteModuleOpen(true)}
                  disabled={isSharedReadOnly}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4 mr-1.5" />
                  Eliminar
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="px-6 py-5 space-y-3">
            {selectedModule.fields.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">
                Este módulo no tiene campos. Añade el primero.
              </p>
            )}

            {/* Fields List – draggable */}
            {selectedModule.fields.map((field, index) => {
              const IconComponent = fieldTypeIcons[field.type]
              const isEditing = editingFieldId === field.id

              return (
                <div
                  key={field.id}
                  draggable
                  onDragStart={() => handleDragStart(index)}
                  onDragEnter={() => handleDragEnter(index)}
                  onDragEnd={handleDragEnd}
                  onDragOver={e => e.preventDefault()}
                  className={cn(
                    'flex items-center gap-3 rounded-lg border border-border bg-secondary/30 px-4 py-3 group transition-all',
                    'hover:border-primary/30 hover:bg-secondary/50'
                  )}
                >
                  {/* Drag handle */}
                  <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab active:cursor-grabbing shrink-0" />

                  {/* Editable row */}
                  {isEditing ? (
                    <div className="flex flex-col flex-1 gap-3 w-full min-w-0">
                      <div className="flex flex-1 items-center gap-3 flex-wrap">
                        <Input
                          autoFocus
                          value={editingFieldName}
                          onChange={e => setEditingFieldName(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') handleSaveField(); if (e.key === 'Escape') setEditingFieldId(null) }}
                          className="h-7 text-sm flex-1 min-w-[120px]"
                        />
                        <Select value={editingFieldType} onValueChange={v => {
                          setEditingFieldType(v as FieldType)
                          if (v !== 'dropdown') setEditingFieldOptions([])
                        }}>
                          <SelectTrigger className="h-7 text-xs w-[130px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(FIELD_TYPE_LABELS).map(([value, label]) => (
                              <SelectItem key={value} value={value} className="text-xs">{label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="flex items-center gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={handleSaveField} disabled={isSharedReadOnly}>
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditingFieldId(null)}>
                            <X className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      </div>

                      {/* Dropdown options for inline editing */}
                      {editingFieldType === 'dropdown' && (
                        <div className="pl-0 space-y-2 border-t border-border/50 pt-2 mt-1">
                          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Options</label>
                          <div className="flex gap-2">
                            <Input
                              value={editingOptionInput}
                              onChange={e => setEditingOptionInput(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addEditingOption() } }}
                              placeholder="Add an option..."
                              className="h-8 text-xs flex-1 max-w-sm"
                            />
                            <Button size="sm" variant="outline" onClick={addEditingOption} className="h-8 px-2.5" disabled={isSharedReadOnly}>
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          {editingFieldOptions.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {editingFieldOptions.map(opt => (
                                <span
                                  key={opt}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary text-xs font-medium"
                                >
                                  {opt}
                                  <button onClick={() => removeEditingOption(opt)} className="ml-0.5 hover:text-destructive transition-colors" disabled={isSharedReadOnly}>
                                    <X className="h-2.5 w-2.5" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                          {editingFieldOptions.length === 0 && (
                            <p className="text-xs text-muted-foreground italic">No options yet.</p>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <IconComponent className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="flex-1 text-sm font-medium text-foreground">{field.name}</span>
                      <Badge variant="outline" className="text-xs font-normal shrink-0">
                        {FIELD_TYPE_LABELS[field.type]}
                      </Badge>
                      {/* Row actions */}
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => handleStartEditField(field)}
                          disabled={isSharedReadOnly}
                          className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                          title="Editar campo"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => deleteField(selectedModule.id, field.id)}
                          disabled={isSharedReadOnly}
                          className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                          title="Eliminar campo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )
            })}

            {/* Add New Field Button */}
            <button
              onClick={() => setIsAddFieldOpen(true)}
              disabled={isSharedReadOnly}
              className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border py-4 text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary mt-2"
            >
              <Plus className="h-4 w-4" />
              Añadir campo
            </button>
          </CardContent>
        </Card>
      )}

      {/* Add Field Dialog */}
      <Dialog open={isAddFieldOpen} onOpenChange={setIsAddFieldOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="pb-2">
            <DialogTitle>Añadir nuevo campo</DialogTitle>
          </DialogHeader>
          <div className="space-y-5 py-4 px-1">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Field name</label>
              <Input
                autoFocus
                value={newFieldName}
                onChange={e => setNewFieldName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleAddField() }}
                placeholder="e.g. Company, Phone number, Priority..."
                className="h-10"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Field type</label>
              <Select value={newFieldType} onValueChange={v => {
                setNewFieldType(v as FieldType)
                setNewFieldOptions([])
                setNewOptionInput('')
              }}>
                <SelectTrigger className="h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(FIELD_TYPE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Dropdown options editor */}
            {newFieldType === 'dropdown' && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Options</label>
                <div className="flex gap-2">
                  <Input
                    value={newOptionInput}
                    onChange={e => setNewOptionInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addOption() } }}
                    placeholder="Add an option..."
                    className="h-9 flex-1"
                  />
                  <Button size="sm" variant="outline" onClick={addOption} className="h-9 px-3" disabled={isSharedReadOnly}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                {newFieldOptions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {newFieldOptions.map(opt => (
                      <span
                        key={opt}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary text-xs font-medium"
                      >
                        {opt}
                        <button onClick={() => removeOption(opt)} className="ml-0.5 hover:text-destructive transition-colors" disabled={isSharedReadOnly}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {newFieldOptions.length === 0 && (
                  <p className="text-xs text-muted-foreground">No options yet. Type and press Enter or +</p>
                )}
              </div>
            )}
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setIsAddFieldOpen(false)}>Cancelar</Button>
            <Button onClick={handleAddField} disabled={!newFieldName.trim() || isSharedReadOnly}>Añadir campo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Module Confirmation Dialog */}
      <Dialog open={isDeleteModuleOpen} onOpenChange={setIsDeleteModuleOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Eliminar módulo
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 px-1">
            <p className="text-sm text-muted-foreground">
              ¿Estás seguro de que quieres eliminar{' '}
              <span className="font-semibold text-foreground">{selectedModule?.name}</span>?
              Esta acción es irreversible y eliminará el módulo y todos sus registros.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteModuleOpen(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDeleteModule} disabled={isSharedReadOnly}>Eliminar módulo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
