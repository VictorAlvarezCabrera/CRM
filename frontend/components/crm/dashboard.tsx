'use client'

import { useCRM } from '@/lib/crm-context'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Users, Building2, Blocks, TrendingUp, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface DashboardProps {
  onNavigate: (view: string) => void
}

export function Dashboard({ onNavigate }: DashboardProps) {
  const { modules, records } = useCRM()

  const totalRecords = Object.values(records).reduce((acc, r) => acc + r.length, 0)

  const stats = [
    {
      title: 'Total Modules',
      value: modules.length,
      icon: Blocks,
      description: 'Custom data entities',
      color: 'text-primary',
      bgColor: 'bg-primary/10',
    },
    {
      title: 'Total Records',
      value: totalRecords,
      icon: Users,
      description: 'Across all modules',
      color: 'text-success',
      bgColor: 'bg-success/10',
    },
    {
      title: 'Associations',
      value: records['associations']?.length || 0,
      icon: Building2,
      description: 'Active associations',
      color: 'text-chart-1',
      bgColor: 'bg-chart-1/10',
    },
    {
      title: 'Growth',
      value: '+12%',
      icon: TrendingUp,
      description: 'This month',
      color: 'text-success',
      bgColor: 'bg-success/10',
    },
  ]

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Welcome back! Here's an overview of your CRM.
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.title} className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {stat.title}
              </CardTitle>
              <div className={`p-2 rounded-lg ${stat.bgColor}`}>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{stat.value}</div>
              <p className="text-xs text-muted-foreground mt-1">{stat.description}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button 
              variant="outline" 
              className="w-full justify-between"
              onClick={() => onNavigate('module-builder')}
            >
              <span className="flex items-center gap-2">
                <Blocks className="h-4 w-4" />
                Create New Module
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button 
              variant="outline" 
              className="w-full justify-between"
              onClick={() => onNavigate('module:associations')}
            >
              <span className="flex items-center gap-2">
                <Users className="h-4 w-4" />
                View Associations
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button 
              variant="outline" 
              className="w-full justify-between"
              onClick={() => onNavigate('module:companies')}
            >
              <span className="flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                View Companies
              </span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Recent Activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              { action: 'New record added', module: 'Asociaciones', time: '2 min ago' },
              { action: 'Module updated', module: 'Empresas', time: '1 hour ago' },
              { action: 'Record deleted', module: 'Asociaciones', time: '3 hours ago' },
            ].map((activity, i) => (
              <div key={i} className="flex items-center justify-between text-sm">
                <div>
                  <p className="font-medium text-foreground">{activity.action}</p>
                  <p className="text-muted-foreground">{activity.module}</p>
                </div>
                <span className="text-xs text-muted-foreground">{activity.time}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
