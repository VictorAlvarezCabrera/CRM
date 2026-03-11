'use client'

import { useCRM } from '@/lib/crm-context'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Users,
  FileText,
  TrendingUp,
  Target,
  Mail,
  Phone,
  Edit3,
  CheckCircle2
} from 'lucide-react'
import { KANBAN_STAGES } from '@/lib/crm-types'

interface AnalyticsDashboardProps {
  onNavigate: (view: string) => void
}

export function AnalyticsDashboard({ onNavigate }: AnalyticsDashboardProps) {
  const { modules, records, activities } = useCRM()

  const getRecordDisplayName = (moduleId: string, recordId: string) => {
    const record = records[moduleId]?.find(r => r.id === recordId)
    if (!record) return 'Registro sin nombre'

    const preferred = [
      record.data.name,
      record.data.nombre,
      record.data.Name,
      record.data.Nombre,
    ].find((value) => typeof value === 'string' && value.trim())

    if (preferred) return String(preferred)

    const firstTextValue = Object.values(record.data).find(
      (value) => typeof value === 'string' && value.trim()
    )

    return firstTextValue ? String(firstTextValue) : 'Registro sin nombre'
  }

  // --- REAL DATA CALCULATIONS ---
  const now = new Date()
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)

  // 1. Total Records (Accross all modules)
  const allRecords = Object.values(records).flat()
  const totalRecordsCount = allRecords.length

  // 2. Growth (Current Month vs Previous Month across all records)
  const currentMonthRecords = allRecords.filter(r => new Date(r.createdAt) >= currentMonthStart)
  const previousMonthRecords = allRecords.filter(r => {
    const d = new Date(r.createdAt)
    return d >= previousMonthStart && d < currentMonthStart
  })

  const growthRate = previousMonthRecords.length === 0
    ? (currentMonthRecords.length > 0 ? 100 : 0)
    : Math.round(((currentMonthRecords.length - previousMonthRecords.length) / previousMonthRecords.length) * 100)

  // 3. Conversion Rate (Assuming 'Won' stage means converted across Kanban/Pipelines)
  const wonDeals = allRecords.filter(r => r.stage?.toLowerCase() === 'won').length
  const endedDeals = allRecords.filter(r => ['won', 'lost'].includes(r.stage?.toLowerCase() || '')).length
  const conversionRate = endedDeals > 0
    ? Math.round((wonDeals / endedDeals) * 100)
    : 0

  // 4. Monthly Data for Bar Chart (Last 6 months)
  const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
  const monthlyData = Array.from({ length: 6 }).map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
    const monthEnd = new Date(now.getFullYear(), now.getMonth() - (4 - i), 0)

    const count = allRecords.filter(r => {
      const recordDate = new Date(r.createdAt)
      return recordDate >= d && recordDate <= monthEnd
    }).length

    return {
      month: monthNames[d.getMonth()],
      value: count
    }
  })
  const maxValue = Math.max(...monthlyData.map(d => d.value), 1) // Ensure at least 1 to avoid NaN division

  // Get recent activities
  const recentActivities = [...activities]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 6)

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'email': return Mail
      case 'call': return Phone
      case 'note': return Edit3
      case 'status_change': return Target
      case 'created': return CheckCircle2
      default: return FileText
    }
  }

  const getActivityColor = (type: string) => {
    switch (type) {
      case 'email': return 'bg-blue-500/10 text-blue-600'
      case 'call': return 'bg-green-500/10 text-green-600'
      case 'note': return 'bg-amber-500/10 text-amber-600'
      case 'status_change': return 'bg-purple-500/10 text-purple-600'
      case 'created': return 'bg-emerald-500/10 text-emerald-600'
      default: return 'bg-muted text-muted-foreground'
    }
  }

  const formatTimeAgo = (date: Date) => {
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 60) return `hace ${diffMins}m`
    if (diffHours < 24) return `hace ${diffHours}h`
    return `hace ${diffDays}d`
  }

  const kpis = [
    {
      title: 'Total de registros',
      value: totalRecordsCount,
      icon: Users,
      change: `+${currentMonthRecords.length} este mes`,
      changeType: currentMonthRecords.length > 0 ? 'positive' as const : 'neutral' as const,
      bgColor: 'bg-primary/10',
      iconColor: 'text-primary',
    },
    {
      title: 'Nuevos este mes',
      value: currentMonthRecords.length,
      icon: FileText,
      change: `${previousMonthRecords.length} el mes pasado`,
      changeType: currentMonthRecords.length >= previousMonthRecords.length ? 'positive' as const : 'neutral' as const,
      bgColor: 'bg-blue-500/10',
      iconColor: 'text-blue-600',
    },
    {
      title: 'Tasa de conversión',
      value: `${conversionRate}%`,
      icon: Target,
      change: `De ${endedDeals} resoluciones`,
      changeType: conversionRate > 50 ? 'positive' as const : 'neutral' as const,
      bgColor: 'bg-emerald-500/10',
      iconColor: 'text-emerald-600',
    },
    {
      title: 'Crecimiento mensual',
      value: `${growthRate > 0 ? '+' : ''}${growthRate}%`,
      icon: TrendingUp,
      change: 'vs mes anterior',
      changeType: growthRate > 0 ? 'positive' as const : growthRate < 0 ? 'negative' as const : 'neutral' as const,
      bgColor: 'bg-amber-500/10',
      iconColor: 'text-amber-600',
    },
  ]

  // Calculate pipeline distribution across all records
  const pipelineData = KANBAN_STAGES.map(stage => ({
    stage,
    count: allRecords.filter(r => r.stage === stage).length,
  })).filter(item => item.count > 0) // Only show stages that have records

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Panel de control</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          ¡Bienvenido de nuevo! Aquí tienes tu resumen del CRM.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.title} className="shadow-sm border-border/50">
            <CardContent className="p-5">
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">{kpi.title}</p>
                  <p className="text-2xl font-bold text-foreground">{kpi.value}</p>
                  <p className={`text-xs ${kpi.changeType === 'positive' ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                    {kpi.change}
                  </p>
                </div>
                <div className={`p-2.5 rounded-lg ${kpi.bgColor}`}>
                  <kpi.icon className={`h-5 w-5 ${kpi.iconColor}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Bar Chart */}
        <Card className="lg:col-span-2 shadow-sm border-border/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Nuevos contactos por mes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-2 h-48 pt-4">
              {monthlyData.map((data) => (
                <div key={data.month} className="flex-1 flex flex-col items-center gap-2">
                  <div className="w-full flex flex-col items-center">
                    <span className="text-xs font-medium text-foreground mb-1">{data.value}</span>
                    <div
                      className="w-full bg-primary rounded-t transition-all duration-500 hover:bg-primary/80"
                      style={{ height: `${(data.value / maxValue) * 140}px` }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">{data.month}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Pipeline Distribution */}
        <Card className="shadow-sm border-border/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Distribución del pipeline</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 pt-2">
              {pipelineData.map((item) => {
                const percentage = totalRecordsCount > 0
                  ? Math.round((item.count / totalRecordsCount) * 100)
                  : 0
                return (
                  <div key={item.stage} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{item.stage}</span>
                      <span className="font-medium text-foreground">{item.count}</span>
                    </div>
                    <div className="h-2 bg-secondary rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all duration-500"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card className="shadow-sm border-border/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold">Actividad reciente</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 pt-2">
            {recentActivities.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                Sin actividad reciente
              </p>
            ) : (
              recentActivities.map((activity) => {
                const Icon = getActivityIcon(activity.type)
                const recordName = getRecordDisplayName(activity.moduleId, activity.recordId)

                return (
                  <div key={activity.id} className="flex items-start gap-3">
                    <div className={`p-2 rounded-lg ${getActivityColor(activity.type)}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {activity.content}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {String(recordName)} • {formatTimeAgo(activity.createdAt)}
                      </p>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
