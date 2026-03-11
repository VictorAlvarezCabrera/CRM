'use client'

import { useEffect, useState, useMemo } from 'react'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  LayoutDashboard,
  Blocks,
  Users,
  Building2,
  Calendar,
  Plus,
  Search,
  ArrowRight,
  Box
} from 'lucide-react'
import { useCRM } from '@/lib/crm-context'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (view: string) => void
  onCreateModule: () => void
  onCreateRecord: (moduleId: string) => void
}

const iconMap: { [key: string]: React.ComponentType<{ className?: string }> } = {
  Users,
  Building2,
  Box,
}

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
  onCreateModule,
  onCreateRecord,
}: CommandPaletteProps) {
  const { modules, records } = useCRM()
  const [search, setSearch] = useState('')

  // Keyboard shortcut to open
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }

    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [open, onOpenChange])

  // Get all records for searching
  const allRecords = useMemo(() => {
    const result: { module: typeof modules[number]; record: typeof records[string][number] }[] = []
    modules.forEach((module) => {
      const moduleRecords = records[module.id] || []
      moduleRecords.forEach((record) => {
        result.push({ module, record })
      })
    })
    return result
  }, [modules, records])

  // Filter records based on search
  const filteredRecords = useMemo(() => {
    if (!search) return allRecords.slice(0, 5)
    return allRecords.filter(({ record }) => {
      const name = String(record.data.name || '').toLowerCase()
      const email = String(record.data.email || '').toLowerCase()
      return name.includes(search.toLowerCase()) || email.includes(search.toLowerCase())
    }).slice(0, 8)
  }, [allRecords, search])

  const handleSelect = (callback: () => void) => {
    callback()
    onOpenChange(false)
    setSearch('')
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder="Buscar registros, navegar o ejecutar comandos..."
        value={search}
        onValueChange={setSearch}
      />
      <CommandList>
        <CommandEmpty>No se encontraron resultados.</CommandEmpty>

        {/* Quick Actions */}
        <CommandGroup heading="Acciones rápidas">
          <CommandItem onSelect={() => handleSelect(onCreateModule)}>
            <Plus className="mr-2 h-4 w-4" />
            <span>Crear nuevo módulo</span>
          </CommandItem>
          {modules.map((module) => (
            <CommandItem
              key={`create-${module.id}`}
              onSelect={() => handleSelect(() => onCreateRecord(module.id))}
            >
              <Plus className="mr-2 h-4 w-4" />
              <span>Crear nuevo en {module.name}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />

        {/* Navigation */}
        <CommandGroup heading="Navegación">
          <CommandItem onSelect={() => handleSelect(() => onNavigate('dashboard'))}>
            <LayoutDashboard className="mr-2 h-4 w-4" />
            <span>Ir al panel</span>
            <ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" />
          </CommandItem>
          <CommandItem onSelect={() => handleSelect(() => onNavigate('module-builder'))}>
            <Blocks className="mr-2 h-4 w-4" />
            <span>Ir al constructor de módulos</span>
            <ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" />
          </CommandItem>
          <CommandItem onSelect={() => handleSelect(() => onNavigate('calendar'))}>
            <Calendar className="mr-2 h-4 w-4" />
            <span>Ir al calendario</span>
            <ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" />
          </CommandItem>
          {modules.map((module) => {
            const IconComponent = iconMap[module.icon] || Box
            return (
              <CommandItem
                key={module.id}
                onSelect={() => handleSelect(() => onNavigate(`module:${module.id}`))}
              >
                <IconComponent className="mr-2 h-4 w-4" />
                <span>Ir a {module.name}</span>
                <ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" />
              </CommandItem>
            )
          })}
        </CommandGroup>

        {filteredRecords.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Registros">
              {filteredRecords.map(({ module, record }) => {
                const IconComponent = iconMap[module.icon] || Box
                return (
                  <CommandItem
                    key={record.id}
                    onSelect={() => handleSelect(() => onNavigate(`record:${module.id}:${record.id}`))}
                  >
                    <IconComponent className="mr-2 h-4 w-4" />
                    <div className="flex flex-col">
                      <span>{String(record.data.name || 'Sin nombre')}</span>
                      <span className="text-xs text-muted-foreground">{module.name}</span>
                    </div>
                    <Search className="ml-auto h-3 w-3 text-muted-foreground" />
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}
