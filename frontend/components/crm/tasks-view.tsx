'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CheckCircle2, Circle, Clock, Plus, Trash2, Calendar as CalendarIcon, Link as LinkIcon } from 'lucide-react'
import { useCRM } from '@/lib/crm-context'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

interface TasksViewProps {
    onNavigate: (view: string) => void
}

export function TasksView({ onNavigate }: TasksViewProps) {
    const { tasks, addTask, updateTask, deleteTask, modules, records } = useCRM()
    const [isAddOpen, setIsAddOpen] = useState(false)
    const [newTaskTitle, setNewTaskTitle] = useState('')
    const [newTaskDesc, setNewTaskDesc] = useState('')
    const [newTaskDate, setNewTaskDate] = useState('')

    const handleAddSubmit = async () => {
        if (!newTaskTitle.trim()) return

        await addTask({
            title: newTaskTitle.trim(),
            description: newTaskDesc.trim() || undefined,
            due_date: newTaskDate ? new Date(newTaskDate) : undefined,
            status: 'pending'
        })

        setNewTaskTitle('')
        setNewTaskDesc('')
        setNewTaskDate('')
        setIsAddOpen(false)
    }

    const toggleStatus = (taskId: string, currentStatus: string) => {
        updateTask(taskId, { status: currentStatus === 'pending' ? 'completed' : 'pending' })
    }

    // Helper to find associated record name
    const getRecordName = (recordId?: string) => {
        if (!recordId) return null
        for (const modId of Object.keys(records)) {
            const rec = records[modId]?.find(r => r.id === recordId)
            if (rec && rec.data.name) {
                return { name: String(rec.data.name), moduleId: modId }
            }
        }
        return null
    }

    const pendingTasks = tasks.filter(t => t.status === 'pending').sort((a, b) => {
        if (!a.due_date) return 1
        if (!b.due_date) return -1
        return a.due_date.getTime() - b.due_date.getTime()
    })
    const completedTasks = tasks.filter(t => t.status === 'completed').sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime())

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold text-foreground">Mis Tareas</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Gestiona tus tareas pendientes y próximas llamadas.
                    </p>
                </div>
                <Button onClick={() => setIsAddOpen(true)} className="gap-2">
                    <Plus className="h-4 w-4" />
                    Nueva Tarea
                </Button>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
                {/* Pending Tasks */}
                <Card className="shadow-sm border-border/50">
                    <CardHeader className="pb-3 border-b border-border/50">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-base font-semibold flex items-center gap-2">
                                <Clock className="h-4 w-4 text-amber-500" />
                                Pendientes
                            </CardTitle>
                            <Badge variant="secondary">{pendingTasks.length}</Badge>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        {pendingTasks.length === 0 ? (
                            <div className="p-8 text-center text-muted-foreground text-sm">
                                No tienes tareas pendientes. ¡Buen trabajo!
                            </div>
                        ) : (
                            <div className="divide-y divide-border/50">
                                {pendingTasks.map(task => {
                                    const linked = getRecordName(task.record_id)
                                    const isOverdue = task.due_date && task.due_date < new Date(new Date().setHours(0, 0, 0, 0))

                                    return (
                                        <div key={task.id} className="p-4 hover:bg-secondary/20 transition-colors group flex gap-3">
                                            <button
                                                onClick={() => toggleStatus(task.id, task.status)}
                                                className="mt-0.5 text-muted-foreground hover:text-primary shrink-0 transition-colors"
                                            >
                                                <Circle className="h-5 w-5" />
                                            </button>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-foreground">{task.title}</p>
                                                {task.description && (
                                                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1">{task.description}</p>
                                                )}
                                                <div className="flex items-center gap-3 mt-2">
                                                    {task.due_date && (
                                                        <span className={cn(
                                                            "text-[11px] flex items-center gap-1 font-medium",
                                                            isOverdue ? "text-destructive" : "text-muted-foreground"
                                                        )}>
                                                            <CalendarIcon className="h-3 w-3" />
                                                            {task.due_date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                                                            {isOverdue && " (Atrasada)"}
                                                        </span>
                                                    )}
                                                    {linked && (
                                                        <button
                                                            onClick={() => onNavigate(`record:${linked.moduleId}:${task.record_id}`)}
                                                            className="text-[11px] text-primary hover:underline flex items-center gap-1"
                                                        >
                                                            <LinkIcon className="h-3 w-3" />
                                                            {linked.name}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => deleteTask(task.id)}
                                                className="opacity-0 group-hover:opacity-100 p-2 text-muted-foreground hover:text-destructive transition-all shrink-0 self-start"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </button>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Completed Tasks */}
                <Card className="shadow-sm border-border/50">
                    <CardHeader className="pb-3 border-b border-border/50">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-base font-semibold flex items-center gap-2">
                                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                Completadas
                            </CardTitle>
                            <Badge variant="secondary">{completedTasks.length}</Badge>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        {completedTasks.length === 0 ? (
                            <div className="p-8 text-center text-muted-foreground text-sm">
                                Aún no has completado tareas.
                            </div>
                        ) : (
                            <div className="divide-y divide-border/50 max-h-[500px] overflow-y-auto">
                                {completedTasks.map(task => (
                                    <div key={task.id} className="p-4 opacity-60 group flex gap-3">
                                        <button
                                            onClick={() => toggleStatus(task.id, task.status)}
                                            className="mt-0.5 text-emerald-500 hover:text-muted-foreground shrink-0 transition-colors"
                                        >
                                            <CheckCircle2 className="h-5 w-5" />
                                        </button>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-foreground line-through">{task.title}</p>
                                            <div className="mt-1">
                                                <span className="text-[11px] text-muted-foreground">
                                                    Completada el {task.updated_at.toLocaleDateString('es-ES')}
                                                </span>
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => deleteTask(task.id)}
                                            className="opacity-0 group-hover:opacity-100 p-2 text-muted-foreground hover:text-destructive transition-all shrink-0 self-start"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Nueva Tarea</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium">Título</label>
                            <Input
                                value={newTaskTitle}
                                onChange={(e) => setNewTaskTitle(e.target.value)}
                                placeholder="Ej. Llamar a cliente potencial..."
                                autoFocus
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-sm font-medium">Descripción (opcional)</label>
                            <Input
                                value={newTaskDesc}
                                onChange={(e) => setNewTaskDesc(e.target.value)}
                                placeholder="Detalles de la tarea..."
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-sm font-medium">Fecha de Vencimiento (opcional)</label>
                            <Input
                                type="date"
                                value={newTaskDate}
                                onChange={(e) => setNewTaskDate(e.target.value)}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancelar</Button>
                        <Button onClick={handleAddSubmit} disabled={!newTaskTitle.trim()}>Guardar Tarea</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
