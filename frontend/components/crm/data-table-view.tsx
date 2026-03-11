'use client'

import { useState, useMemo, useRef } from 'react'
import { Plus, Search, MoreHorizontal, Pencil, Trash2, Table2, LayoutGrid, Download, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCRM } from '@/lib/crm-context'
import { KanbanBoard } from './kanban-board'
import { AdvancedFilter } from './advanced-filter'
import type { Module, Record as CRMRecord, FilterCondition } from '@/lib/crm-types'
import { cn } from '@/lib/utils'

interface DataTableViewProps {
  module: Module
  onCreateRecord: () => void
  onEditRecord: (record: CRMRecord) => void
  onRecordClick: (record: CRMRecord) => void
}

type ViewMode = 'table' | 'kanban'

function buildGmailComposeUrl(email: string) {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`
}

export function DataTableView({ module, onCreateRecord, onEditRecord, onRecordClick }: DataTableViewProps) {
  const { records, deleteRecord, isModuleReadOnly } = useCRM()
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('table')
  const [filters, setFilters] = useState<FilterCondition[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Inline editing state
  const [isQuickEdit, setIsQuickEdit] = useState(false)
  const [editingCell, setEditingCell] = useState<{ recordId: string, fieldId: string } | null>(null)
  const [editValue, setEditValue] = useState<string>('')

  const { addRecord, updateRecord } = useCRM()
  const isSharedReadOnly = isModuleReadOnly(module.id)

  const moduleRecords = records[module.id] || []

  // Apply filters and search
  const filteredRecords = useMemo(() => {
    return moduleRecords.filter((record) => {
      // Search filter
      if (searchQuery) {
        const matchesSearch = Object.values(record.data).some((value) =>
          String(value).toLowerCase().includes(searchQuery.toLowerCase())
        )
        if (!matchesSearch) return false
      }

      // Advanced filters
      for (const filter of filters) {
        const fieldValue = record.data[filter.field]
        const filterValue = filter.value

        if (!filterValue) continue

        switch (filter.operator) {
          case 'equals':
            if (String(fieldValue).toLowerCase() !== filterValue.toLowerCase()) return false
            break
          case 'not_equals':
            if (String(fieldValue).toLowerCase() === filterValue.toLowerCase()) return false
            break
          case 'contains':
            if (!String(fieldValue).toLowerCase().includes(filterValue.toLowerCase())) return false
            break
          case 'greater_than':
            if (Number(fieldValue) <= Number(filterValue)) return false
            break
          case 'less_than':
            if (Number(fieldValue) >= Number(filterValue)) return false
            break
          case 'after':
            if (new Date(String(fieldValue)) <= new Date(filterValue)) return false
            break
          case 'before':
            if (new Date(String(fieldValue)) >= new Date(filterValue)) return false
            break
        }
      }

      return true
    })
  }, [moduleRecords, searchQuery, filters])

  const formatCellValue = (value: unknown, fieldType: string): React.ReactNode => {
    if (value === null || value === undefined) return '—'

    if (fieldType === 'checkbox') {
      return (
        <Badge
          variant="secondary"
          className={
            value
              ? 'bg-success/10 text-success border-success/20'
              : 'bg-muted text-muted-foreground'
          }
        >
          {value ? 'Sí' : 'No'}
        </Badge>
      )
    }

    if (fieldType === 'date' && value) {
      return new Date(String(value)).toLocaleDateString('es-ES')
    }

    if (fieldType === 'url' && value) {
      return (
        <a
          href={String(value)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          {String(value).replace(/^https?:\/\//, '')}
        </a>
      )
    }

    if (fieldType === 'email' && value) {
      return (
        <a
          href={buildGmailComposeUrl(String(value))}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          {String(value)}
        </a>
      )
    }

    return String(value)
  }

  const handleInlineSave = (record: CRMRecord, field: typeof module.fields[number]) => {
    if (isSharedReadOnly) {
      setEditingCell(null)
      return
    }

    let value: string | number | boolean | Date | null = editValue
    if (field.type === 'number') {
      value = editValue ? Number(editValue) : null
    } else if (field.type === 'checkbox') {
      value = editValue.toLowerCase() === 'true' || editValue === '1' || editValue.toLowerCase() === 'sí'
    }

    if (record.data[field.id] !== value) {
      updateRecord(module.id, record.id, { ...record.data, [field.id]: value })
    }
    setEditingCell(null)
  }

  // Check if this module supports Kanban (associations only for now)
  const supportsKanban = module.id === 'associations'

  // ── CSV EXPORT ─────────────────────────────────────────────────────────────
  const handleExportCSV = () => {
    const headers = module.fields.map(f => f.name)
    const data = filteredRecords.map((record: CRMRecord) => {
      return module.fields.map(f => {
        const val = record.data[f.id]
        if (val === null || val === undefined) return ''
        return String(val)
      })
    })

    const escapeCSV = (str: string) => `"${str.replace(/"/g, '""')}"`
    const csvContent = [headers, ...data]
      .map(row => row.map(escapeCSV).join(','))
      .join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `${module.name}_export.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // ── CSV IMPORT (Native) ──────────────────────────────────────────────────
  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isSharedReadOnly) return

    const file = e.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
      if (lines.length < 2) return

      // Very simple CSV parser to handle quotes
      const parseLine = (line: string) => {
        const matches = line.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || []
        return matches.map(m => m.startsWith('"') && m.endsWith('"') ? m.slice(1, -1).replace(/""/g, '"') : m)
      }

      const headersLine = parseLine(lines[0]).map(h => h.trim())
      const headersLineLower = headersLine.map(h => h.toLowerCase())
      const rows = lines.slice(1).map(parseLine)

      const moduleFieldNames = module.fields.map(f => f.name)
      const moduleFieldNamesLower = moduleFieldNames.map(name => name.toLowerCase())

      const missingFields = moduleFieldNames.filter((name, idx) => !headersLineLower.includes(moduleFieldNamesLower[idx]))
      const extraFields = headersLine.filter((name, idx) => !moduleFieldNamesLower.includes(headersLineLower[idx]))
      const matchedFieldsCount = moduleFieldNames.length - missingFields.length

      if (matchedFieldsCount === 0) {
        alert('Error: El archivo CSV no contiene ningún campo que coincida con este módulo. Importación cancelada.')
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }

      if (missingFields.length > 0 || extraFields.length > 0) {
        const proceed = window.confirm(
          `Advertencia: Las columnas del CSV no coinciden exactamente con los campos del módulo.\n\n` +
          (missingFields.length > 0 ? `Faltan en el CSV: ${missingFields.join(', ')}\n` : '') +
          (extraFields.length > 0 ? `Sobran en el CSV (se ignorarán): ${extraFields.join(', ')}\n\n` : '\n') +
          `¿Deseas continuar e importar solo los campos coincidentes?`
        )
        if (!proceed) {
          if (fileInputRef.current) fileInputRef.current.value = ''
          return
        }
      }

      for (const row of rows) {
        const newRecordData: CRMRecord['data'] = {}
        for (const field of module.fields) {
          const colIndex = headersLineLower.indexOf(field.name.toLowerCase())
          if (colIndex > -1) {
            let val = row[colIndex]
            if (val !== undefined) {
              if (field.type === 'number') newRecordData[field.id] = Number(val) || 0
              else if (field.type === 'checkbox') newRecordData[field.id] = val.toLowerCase() === 'true' || val === '1' || val.toLowerCase() === 'sí'
              else newRecordData[field.id] = val
            }
          }
        }
        await addRecord(module.id, newRecordData)
      }

      if (fileInputRef.current) fileInputRef.current.value = ''
      alert(`Importación completada: Se procesaron ${rows.length} registros.`)
    } catch (error: any) {
      alert(`Error procesando CSV: ${error.message}`)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{module.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {filteredRecords.length} registros
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Quick Edit Toggle */}
          {viewMode === 'table' && (
            <div className="flex items-center space-x-2 bg-secondary/30 px-3 py-1.5 rounded-md border border-border">
              <Switch
                id="quick-edit"
                checked={isQuickEdit}
                onCheckedChange={(checked) => {
                  setIsQuickEdit(checked)
                  if (!checked) setEditingCell(null)
                }}
                disabled={isSharedReadOnly}
              />
              <Label htmlFor="quick-edit" className="text-sm font-medium cursor-pointer">
                Edición Rápida
              </Label>
            </div>
          )}

          {/* View Toggle (only for associations) */}
          {supportsKanban && (
            <div className="flex items-center rounded-lg border border-border bg-card p-1">
              <button
                onClick={() => setViewMode('table')}
                className={cn(
                  'flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors',
                  viewMode === 'table'
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Table2 className="h-4 w-4" />
                Tabla
              </button>
              <button
                onClick={() => setViewMode('kanban')}
                className={cn(
                  'flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors',
                  viewMode === 'kanban'
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <LayoutGrid className="h-4 w-4" />
                Kanban
              </button>
            </div>
          )}
          <Button variant="outline" onClick={handleExportCSV} className="gap-2 hidden sm:flex">
            <Download className="h-4 w-4" />
            Exportar
          </Button>
          <Button variant="outline" onClick={() => fileInputRef.current?.click()} className="gap-2 hidden sm:flex" disabled={isSharedReadOnly}>
            <Upload className="h-4 w-4" />
            Importar
          </Button>
          <input
            type="file"
            accept=".csv"
            ref={fileInputRef}
            onChange={handleImportCSV}
            className="hidden"
          />
          <Button onClick={onCreateRecord} className="gap-2" disabled={isSharedReadOnly}>
            <Plus className="h-4 w-4" />
            Nuevo registro
          </Button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Buscar registros..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 pl-9 bg-card"
          />
        </div>
        <AdvancedFilter
          module={module}
          filters={filters}
          onFiltersChange={setFilters}
        />
      </div>

      {/* Content - Table or Kanban */}
      {viewMode === 'kanban' && supportsKanban ? (
        <KanbanBoard module={module} onRecordClick={onRecordClick} />
      ) : (
        <div className="rounded-lg border border-border bg-card overflow-hidden overflow-x-auto">
          <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {module.fields.map((field) => (
                  <TableHead key={field.id} className="font-medium">
                    {field.name}
                  </TableHead>
                ))}
                <TableHead className="w-[50px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={module.fields.length + 1}
                    className="h-32 text-center text-muted-foreground"
                  >
                    No se encontraron registros. Crea el primero para empezar.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((record: CRMRecord) => (
                  <TableRow key={record.id} className="group transition-colors">
                    {module.fields.map((field, idx) => {
                      const isEditing = editingCell?.recordId === record.id && editingCell?.fieldId === field.id
                      const canQuickEdit = isQuickEdit && !isSharedReadOnly && field.type !== 'checkbox'

                      return (
                        <TableCell
                          key={field.id}
                          className={cn(
                            canQuickEdit && !isEditing ? "cursor-pointer hover:bg-secondary/50 transition-colors border border-transparent hover:border-border/50" : ""
                          )}
                          onClick={() => {
                            if (canQuickEdit && !isEditing) {
                              setEditingCell({ recordId: record.id, fieldId: field.id })
                              setEditValue(String(record.data[field.id] ?? ''))
                            }
                          }}
                        >
                          {isEditing ? (
                            <Input
                              autoFocus
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => handleInlineSave(record, field)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleInlineSave(record, field)
                                if (e.key === 'Escape') setEditingCell(null)
                              }}
                              className="h-8 py-1 px-2 min-w-[120px]"
                            />
                          ) : idx === 0 && !canQuickEdit && field.type !== 'email' ? (
                            // First column (name) is clickable
                            <button
                              onClick={() => {
                                if (!isQuickEdit) onRecordClick(record)
                              }}
                              className={cn(
                                'font-medium text-left',
                                isQuickEdit
                                  ? 'cursor-default text-foreground'
                                  : 'text-primary hover:underline'
                              )}
                            >
                              {formatCellValue(record.data[field.id], field.type)}
                            </button>
                          ) : typeof record.data[field.id] === 'boolean' && isQuickEdit && !isSharedReadOnly ? (
                            // Sub-feature: Clickable checkboxes in quick edit
                            <Switch
                              checked={!!record.data[field.id]}
                              onCheckedChange={(checked) => {
                                updateRecord(module.id, record.id, { ...record.data, [field.id]: checked })
                              }}
                            />
                          ) : (
                            formatCellValue(record.data[field.id], field.type)
                          )}
                        </TableCell>
                      )
                    })}
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 opacity-0 group-hover:opacity-100"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => onEditRecord(record)} disabled={isSharedReadOnly}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => deleteRecord(module.id, record.id)}
                            disabled={isSharedReadOnly}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
