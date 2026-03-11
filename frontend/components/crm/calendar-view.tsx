'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChevronLeft, ChevronRight, Plus, X, CheckSquare } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCRM } from '@/lib/crm-context'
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

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
]

const EVENT_COLORS = [
  { value: 'bg-blue-500', label: 'Azul' },
  { value: 'bg-emerald-500', label: 'Verde' },
  { value: 'bg-amber-500', label: 'Amarillo' },
  { value: 'bg-purple-500', label: 'Morado' },
  { value: 'bg-rose-500', label: 'Rojo' },
  { value: 'bg-cyan-500', label: 'Cian' },
]

export function CalendarView() {
  const { events, tasks, addEvent, deleteEvent } = useCRM()
  const [currentDate, setCurrentDate] = useState(new Date(2026, 2, 1)) // March 2026
  const [isAddEventOpen, setIsAddEventOpen] = useState(false)
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [newEventTitle, setNewEventTitle] = useState('')
  const [newEventColor, setNewEventColor] = useState('bg-blue-500')

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()

  // Get first day of month and total days
  const firstDayOfMonth = new Date(year, month, 1)
  const lastDayOfMonth = new Date(year, month + 1, 0)
  const daysInMonth = lastDayOfMonth.getDate()

  // Get the day of week for the first day (0 = Sunday, convert to Monday = 0)
  let startDay = firstDayOfMonth.getDay() - 1
  if (startDay === -1) startDay = 6 // Sunday becomes 6

  // Build calendar grid
  const calendarDays: (number | null)[] = []
  for (let i = 0; i < startDay; i++) {
    calendarDays.push(null)
  }
  for (let day = 1; day <= daysInMonth; day++) {
    calendarDays.push(day)
  }

  const goToPreviousMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1))
  }

  const goToNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1))
  }

  const getItemsForDay = (day: number) => {
    const dayEvents = events.filter(event =>
      event.date.getFullYear() === year &&
      event.date.getMonth() === month &&
      event.date.getDate() === day
    ).map(e => ({ ...e, itemType: 'event' as const }))

    const dayTasks = tasks.filter(task =>
      task.due_date &&
      task.due_date.getFullYear() === year &&
      task.due_date.getMonth() === month &&
      task.due_date.getDate() === day
    ).map(t => ({ ...t, itemType: 'task' as const }))

    return [...dayEvents, ...dayTasks]
  }

  const today = new Date()
  const isToday = (day: number) =>
    day === today.getDate() &&
    month === today.getMonth() &&
    year === today.getFullYear()

  const handleDayClick = (day: number) => {
    const clickedDate = new Date(year, month, day)
    setSelectedDate(clickedDate)
    setIsAddEventOpen(true)
  }

  const handleAddEvent = () => {
    if (!newEventTitle.trim() || !selectedDate) return

    addEvent({
      title: newEventTitle.trim(),
      date: selectedDate,
      color: newEventColor,
    })

    setNewEventTitle('')
    setNewEventColor('bg-blue-500')
    setIsAddEventOpen(false)
    setSelectedDate(null)
  }

  const openNewEventDialog = () => {
    setSelectedDate(new Date(year, month, 1))
    setIsAddEventOpen(true)
  }

  // Sort items by date for upcoming list
  const upcomingItems = [
    ...events.map(e => ({ id: e.id, title: e.title, date: e.date, color: e.color, type: 'event' as const })),
    ...tasks.filter(t => t.due_date).map(t => ({ id: t.id, title: t.title, date: t.due_date!, color: t.status === 'completed' ? 'bg-emerald-500' : 'bg-slate-400', type: 'task' as const, status: t.status }))
  ]
    .filter(item => item.date >= new Date(year, month, 1))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 5)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Calendario</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gestiona tu agenda y citas
          </p>
        </div>
        <Button className="gap-2" onClick={openNewEventDialog}>
          <Plus className="h-4 w-4" />
          Nuevo evento
        </Button>
      </div>

      {/* Calendar Card */}
      <Card className="shadow-sm border-border/50">
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg font-semibold">
              {MONTHS[month]} {year}
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={goToPreviousMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={goToNextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Days header */}
          <div className="grid grid-cols-7 mb-2">
            {DAYS.map((day) => (
              <div key={day} className="text-center text-xs font-medium text-muted-foreground py-2">
                {day}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((day, index) => {
              const dayItems = day ? getItemsForDay(day) : []

              return (
                <div
                  key={index}
                  onClick={() => day && handleDayClick(day)}
                  className={cn(
                    'min-h-[100px] p-2 rounded-lg border border-transparent transition-colors',
                    day ? 'hover:bg-secondary/50 cursor-pointer' : '',
                    isToday(day || 0) && 'bg-primary/5 border-primary/20'
                  )}
                >
                  {day && (
                    <>
                      <span className={cn(
                        'text-sm font-medium',
                        isToday(day) ? 'text-primary' : 'text-foreground'
                      )}>
                        {day}
                      </span>
                      <div className="mt-1 space-y-1">
                        {dayItems.slice(0, 2).map((item) => (
                          item.itemType === 'event' ? (
                            <div
                              key={`event-${item.id}`}
                              className={cn(
                                'text-xs px-1.5 py-0.5 rounded text-white truncate group relative',
                                item.color
                              )}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="truncate">{item.title}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  deleteEvent(item.id)
                                }}
                                className="absolute right-0.5 top-0.5 hidden group-hover:block p-0.5 rounded hover:bg-white/20"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          ) : (
                            <div
                              key={`task-${item.id}`}
                              className={cn(
                                'text-[11px] px-1.5 py-0.5 rounded border truncate relative',
                                item.status === 'completed'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 line-through opacity-70'
                                  : 'bg-background text-foreground border-border'
                              )}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center gap-1 truncate">
                                <CheckSquare className="h-3 w-3 shrink-0" />
                                <span className="truncate">{item.title}</span>
                              </div>
                            </div>
                          )
                        ))}
                        {dayItems.length > 2 && (
                          <div className="text-xs text-muted-foreground px-1.5">
                            +{dayItems.length - 2} más
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* Upcoming Events */}
      <Card className="shadow-sm border-border/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold">Próximos eventos y tareas</CardTitle>
        </CardHeader>
        <CardContent>
          {upcomingItems.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">Sin próximos eventos ni tareas</p>
          ) : (
            <div className="space-y-3">
              {upcomingItems.map((item) => (
                <div key={item.id} className="flex items-center gap-3 group">
                  {item.type === 'event' ? (
                    <div className={cn('w-1 h-10 rounded-full', item.color)} />
                  ) : (
                    <div className="w-1 h-10 flex flex-col justify-center">
                      <CheckSquare className={cn('h-4 w-4', item.status === 'completed' ? 'text-emerald-500' : 'text-slate-400')} />
                    </div>
                  )}
                  <div className="flex-1 ml-2">
                    <p className={cn("text-sm font-medium text-foreground", item.type === 'task' && item.status === 'completed' && "line-through opacity-70")}>{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.type === 'task' && <span className="font-semibold text-primary mr-1">Tarea</span>}
                      {item.date.toLocaleDateString('es-ES', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short'
                      })}
                    </p>
                  </div>
                  {item.type === 'event' && (
                    <button
                      onClick={() => deleteEvent(item.id)}
                      className="opacity-0 group-hover:opacity-100 p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-secondary transition-all"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Event Dialog */}
      <Dialog open={isAddEventOpen} onOpenChange={setIsAddEventOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo evento</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">
                Título del evento
              </label>
              <Input
                value={newEventTitle}
                onChange={(e) => setNewEventTitle(e.target.value)}
                placeholder="Título del evento..."
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">
                Fecha
              </label>
              <Input
                type="date"
                value={selectedDate
                  ? `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`
                  : ''}
                onChange={(e) => {
                  // Parse as LOCAL date to avoid UTC off-by-one in timezones like UTC+1
                  const [y, m, d] = e.target.value.split('-').map(Number)
                  if (y && m && d) setSelectedDate(new Date(y, m - 1, d))
                }}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">
                Color
              </label>
              <Select value={newEventColor} onValueChange={setNewEventColor}>
                <SelectTrigger>
                  <SelectValue>
                    <div className="flex items-center gap-2">
                      <div className={cn('w-3 h-3 rounded-full', newEventColor)} />
                      {EVENT_COLORS.find(c => c.value === newEventColor)?.label}
                    </div>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {EVENT_COLORS.map((color) => (
                    <SelectItem key={color.value} value={color.value}>
                      <div className="flex items-center gap-2">
                        <div className={cn('w-3 h-3 rounded-full', color.value)} />
                        {color.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddEventOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleAddEvent} disabled={!newEventTitle.trim()}>
              Añadir evento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
