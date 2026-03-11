'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Filter, Plus, X, Check } from 'lucide-react'
import type { Module, FilterCondition } from '@/lib/crm-types'

interface AdvancedFilterProps {
  module: Module
  filters: FilterCondition[]
  onFiltersChange: (filters: FilterCondition[]) => void
}

const operatorLabels: { [key: string]: string } = {
  equals: 'es igual a',
  not_equals: 'no es igual a',
  contains: 'contiene',
  greater_than: 'mayor que',
  less_than: 'menor que',
  after: 'después de',
  before: 'antes de',
}

const getOperatorsForFieldType = (type: string): string[] => {
  switch (type) {
    case 'text':
    case 'email':
    case 'phone':
    case 'url':
    case 'paragraph':
      return ['equals', 'not_equals', 'contains']
    case 'number':
      return ['equals', 'not_equals', 'greater_than', 'less_than']
    case 'date':
      return ['equals', 'after', 'before']
    case 'checkbox':
      return ['equals']
    case 'dropdown':
      return ['equals', 'not_equals']
    default:
      return ['equals', 'not_equals', 'contains']
  }
}

export function AdvancedFilter({ module, filters, onFiltersChange }: AdvancedFilterProps) {
  const [open, setOpen] = useState(false)
  const [localFilters, setLocalFilters] = useState<FilterCondition[]>(filters)

  const handleAddFilter = () => {
    const firstField = module.fields[0]
    const operators = getOperatorsForFieldType(firstField.type)
    setLocalFilters([
      ...localFilters,
      { field: firstField.id, operator: operators[0] as FilterCondition['operator'], value: '' },
    ])
  }

  const handleRemoveFilter = (index: number) => {
    setLocalFilters(localFilters.filter((_, i) => i !== index))
  }

  const handleFilterChange = (index: number, updates: Partial<FilterCondition>) => {
    setLocalFilters(localFilters.map((f, i) => {
      if (i !== index) return f

      // If field changed, reset operator to first valid one
      if (updates.field && updates.field !== f.field) {
        const newField = module.fields.find(field => field.id === updates.field)
        if (newField) {
          const operators = getOperatorsForFieldType(newField.type)
          return { ...f, ...updates, operator: operators[0] as FilterCondition['operator'], value: '' }
        }
      }

      return { ...f, ...updates }
    }))
  }

  const handleApply = () => {
    onFiltersChange(localFilters.filter(f => f.value !== ''))
    setOpen(false)
  }

  const handleClear = () => {
    setLocalFilters([])
    onFiltersChange([])
    setOpen(false)
  }

  const activeFilterCount = filters.filter(f => f.value !== '').length

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Filter className="h-4 w-4" />
          Filtrar
          {activeFilterCount > 0 && (
            <span className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
              {activeFilterCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-4" align="start">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-semibold">Filtros</Label>
            {localFilters.length > 0 && (
              <Button variant="ghost" size="sm" onClick={handleClear} className="h-auto p-1 text-xs">
                Limpiar todo
              </Button>
            )}
          </div>

          {localFilters.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Sin filtros. Añade uno para reducir los resultados.
            </p>
          ) : (
            <div className="space-y-3">
              {localFilters.map((filter, index) => {
                const field = module.fields.find(f => f.id === filter.field)
                const operators = field ? getOperatorsForFieldType(field.type) : []

                return (
                  <div key={index} className="flex items-start gap-2">
                    <div className="flex-1 grid gap-2">
                      <div className="grid grid-cols-2 gap-2">
                        {/* Field selector */}
                        <Select
                          value={filter.field}
                          onValueChange={(value) => handleFilterChange(index, { field: value })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {module.fields.map((f) => (
                              <SelectItem key={f.id} value={f.id} className="text-xs">
                                {f.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {/* Operator selector */}
                        <Select
                          value={filter.operator}
                          onValueChange={(value) => handleFilterChange(index, { operator: value as FilterCondition['operator'] })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {operators.map((op) => (
                              <SelectItem key={op} value={op} className="text-xs">
                                {operatorLabels[op]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Value input */}
                      {field?.type === 'checkbox' ? (
                        <Select
                          value={filter.value}
                          onValueChange={(value) => handleFilterChange(index, { value })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Select value" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="true" className="text-xs">Sí</SelectItem>
                            <SelectItem value="false" className="text-xs">No</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : field?.type === 'dropdown' ? (
                        <Select
                          value={filter.value}
                          onValueChange={(value) => handleFilterChange(index, { value })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Select value" />
                          </SelectTrigger>
                          <SelectContent>
                            {field.options?.map((option) => (
                              <SelectItem key={option} value={option} className="text-xs">
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : field?.type === 'date' ? (
                        <Input
                          type="date"
                          value={filter.value}
                          onChange={(e) => handleFilterChange(index, { value: e.target.value })}
                          className="h-8 text-xs"
                        />
                      ) : (
                        <Input
                          type={field?.type === 'number' ? 'number' : 'text'}
                          placeholder="Introduce un valor..."
                          value={filter.value}
                          onChange={(e) => handleFilterChange(index, { value: e.target.value })}
                          className="h-8 text-xs"
                        />
                      )}
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveFilter(index)}
                      className="h-8 w-8 p-0 shrink-0"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )
              })}
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleAddFilter}
            className="w-full gap-2"
          >
            <Plus className="h-4 w-4" />
            Añadir filtro
          </Button>

          <div className="flex gap-2 pt-2 border-t border-border">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} className="flex-1">
              Cancelar
            </Button>
            <Button size="sm" onClick={handleApply} className="flex-1 gap-2">
              <Check className="h-4 w-4" />
              Aplicar filtros
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
