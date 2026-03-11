'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Globe, GripVertical, Plus, MoreHorizontal } from 'lucide-react'
import { useCRM } from '@/lib/crm-context'
import type { Module, Record as CRMRecord, KanbanStage, PipelineStage } from '@/lib/crm-types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface KanbanBoardProps {
  module: Module
  onRecordClick: (record: CRMRecord) => void
}

const stageColors: { [key in KanbanStage]: { bg: string; border: string; badge: string } } = {
  'Lead': { bg: 'bg-slate-50', border: 'border-slate-200', badge: 'bg-slate-100 text-slate-700' },
  'Contacted': { bg: 'bg-blue-50', border: 'border-blue-200', badge: 'bg-blue-100 text-blue-700' },
  'Proposal Sent': { bg: 'bg-amber-50', border: 'border-amber-200', badge: 'bg-amber-100 text-amber-700' },
  'Won': { bg: 'bg-emerald-50', border: 'border-emerald-200', badge: 'bg-emerald-100 text-emerald-700' },
  'Lost': { bg: 'bg-red-50', border: 'border-red-200', badge: 'bg-red-100 text-red-700' },
}

export function KanbanBoard({ module, onRecordClick }: KanbanBoardProps) {
  const { records, updateRecordStage, stages, addStage, deleteStage } = useCRM()
  const [draggedRecord, setDraggedRecord] = useState<CRMRecord | null>(null)
  const [dragOverStage, setDragOverStage] = useState<string | null>(null)
  const [isAddingStage, setIsAddingStage] = useState(false)
  const [newStageName, setNewStageName] = useState('')

  const moduleRecords = records[module.id] || []
  const moduleStages = stages[module.id] || []

  const getRecordsByStageId = (stageId: string) => {
    return moduleRecords.filter(r => r.stage === stageId)
  }

  // Helper for records WITHOUT a mapped stage (newly created or stage deleted)
  const unassignedRecords = moduleRecords.filter(r => !r.stage)

  const handleDragStart = (e: React.DragEvent, record: CRMRecord) => {
    setDraggedRecord(record)
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragOver = (e: React.DragEvent, stage: string) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverStage(stage)
  }

  const handleDragLeave = () => {
    setDragOverStage(null)
  }

  const handleDrop = (e: React.DragEvent, stageId: string) => {
    e.preventDefault()
    if (draggedRecord && draggedRecord.stage !== stageId) {
      updateRecordStage(module.id, draggedRecord.id, stageId)
    }
    setDraggedRecord(null)
    setDragOverStage(null)
  }

  const handleDragEnd = () => {
    setDraggedRecord(null)
    setDragOverStage(null)
  }

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(word => word[0])
      .slice(0, 2)
      .join('')
      .toUpperCase()
  }

  const getStageColors = (stageName: string) => {
    return stageColors[stageName as KanbanStage] || { bg: 'bg-slate-50', border: 'border-slate-200', badge: 'bg-slate-100 text-slate-700' }
  }

  const handleAddStage = async () => {
    if (!newStageName.trim()) return
    await addStage(module.id, newStageName.trim())
    setNewStageName('')
    setIsAddingStage(false)
  }

  return (
    <div className="flex gap-4 overflow-x-auto pb-4 min-h-[calc(100vh-220px)] items-start">
      {moduleStages.map((stage) => {
        const stageRecords = getRecordsByStageId(stage.id)

        // If there are unassigned records and this is the FIRST stage, merge them!
        // This simulates the behavior of default "Lead" stage fallback.
        if (moduleStages[0]?.id === stage.id && unassignedRecords.length > 0) {
          stageRecords.push(...unassignedRecords)
        }

        const colors = getStageColors(stage.name)
        const isDragOver = dragOverStage === stage.id

        return (
          <div
            key={stage.id}
            className="flex-shrink-0 w-72"
            onDragOver={(e) => handleDragOver(e, stage.id)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, stage.id)}
          >
            <Card className={cn(
              'h-full transition-all duration-200 border-border/50',
              isDragOver && 'ring-2 ring-primary ring-offset-2'
            )}>
              <CardHeader className="py-3 px-4">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center justify-between w-full">
                    <span>{stage.name}</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-6 w-6 p-0 hover:bg-transparent">
                          <span className="sr-only">Open menu</span>
                          <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          className="text-destructive focus:bg-destructive/10 cursor-pointer"
                          onClick={() => {
                            if (confirm('¿Seguro que quieres eliminar esta fase? Los registros de esta fase se quedarán sin asignar.')) {
                              deleteStage(module.id, stage.id)
                            }
                          }}
                        >
                          Eliminar Fase
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </CardTitle>
                  <Badge variant="secondary" className="text-xs">
                    {stageRecords.length}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="px-3 pb-3 space-y-2.5 max-h-[calc(100vh-320px)] overflow-y-auto">
                {stageRecords.length === 0 ? (
                  <div className={cn(
                    'p-4 rounded-lg border-2 border-dashed text-center text-sm text-muted-foreground',
                    colors.border
                  )}>
                    Sin registros
                  </div>
                ) : (
                  stageRecords.map((record) => {
                    const name = String(record.data.name || 'Sin nombre')
                    const website = record.data.website ? String(record.data.website).replace(/^https?:\/\//, '') : null
                    const isActive = record.data.isActive

                    return (
                      <div
                        key={record.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, record)}
                        onDragEnd={handleDragEnd}
                        onClick={() => onRecordClick(record)}
                        className={cn(
                          'group p-3 rounded-lg border cursor-pointer transition-all duration-200',
                          'hover:shadow-md hover:border-primary/30',
                          colors.bg,
                          colors.border,
                          draggedRecord?.id === record.id && 'opacity-50'
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing">
                            <GripVertical className="h-4 w-4 text-muted-foreground" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1.5">
                              <div className={cn(
                                'h-7 w-7 rounded-full flex items-center justify-center text-xs font-medium',
                                colors.badge
                              )}>
                                {getInitials(name)}
                              </div>
                              <span className="font-medium text-sm text-foreground truncate flex-1">
                                {name}
                              </span>
                            </div>
                            {website && (
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
                                <Globe className="h-3 w-3" />
                                <span className="truncate">{website}</span>
                              </div>
                            )}
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="secondary"
                                className={cn(
                                  'text-xs',
                                  isActive
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                )}
                              >
                                {isActive ? 'Activo' : 'Inactivo'}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })
                )}
              </CardContent>
            </Card>
          </div>
        )
      })}

      {/* Add New Stage Component */}
      <div className="flex-shrink-0 w-72 pt-1">
        {isAddingStage ? (
          <Card className="border-primary/50 ring-1 ring-primary/20 shadow-sm">
            <CardContent className="p-3">
              <input
                autoFocus
                type="text"
                placeholder="Nombre de la fase..."
                value={newStageName}
                onChange={(e) => setNewStageName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddStage()
                  if (e.key === 'Escape') setIsAddingStage(false)
                }}
                className="w-full bg-transparent text-sm font-medium outline-none placeholder:text-muted-foreground"
              />
              <div className="flex items-center gap-2 mt-3">
                <Button size="sm" onClick={handleAddStage}>Guardar</Button>
                <Button size="sm" variant="ghost" onClick={() => setIsAddingStage(false)}>Cancelar</Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <button
            onClick={() => setIsAddingStage(true)}
            className="w-full flex items-center justify-center gap-2 p-3 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/50 rounded-lg border-2 border-dashed border-border/50 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Añadir Fase
          </button>
        )}
      </div>
    </div>
  )
}
