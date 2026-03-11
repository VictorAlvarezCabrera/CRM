export type FieldType =
  | 'text'
  | 'paragraph'
  | 'number'
  | 'dropdown'
  | 'date'
  | 'checkbox'
  | 'email'
  | 'phone'
  | 'url'

export interface ModuleField {
  id: string
  name: string
  type: FieldType
  required?: boolean
  options?: string[] // For dropdown type
}

export interface Module {
  id: string
  name: string
  slug: string
  icon: string
  fields: ModuleField[]
  createdAt: Date
}

export interface Record {
  id: string
  moduleId: string
  data: { [fieldId: string]: string | number | boolean | Date | null }
  createdAt: Date
  updatedAt: Date
  // Kanban stage for associations
  stage?: string
}

export interface ActivityItem {
  id: string
  recordId: string
  moduleId: string
  type: 'note' | 'email' | 'call' | 'status_change' | 'created' | 'updated'
  content: string
  user: string
  createdAt: Date
}

export interface Task {
  id: string
  tenant_id: string
  title: string
  description?: string
  due_date?: Date
  status: 'pending' | 'completed'
  record_id?: string
  assigned_to?: string
  created_at: Date
  updated_at: Date
}

export interface PipelineStage {
  id: string
  name: string
  position: number
  created_at: Date
}

export const FIELD_TYPE_LABELS: { [key in FieldType]: string } = {
  text: 'Short Text',
  paragraph: 'Paragraph',
  number: 'Number',
  dropdown: 'Dropdown',
  date: 'Date',
  checkbox: 'Checkbox',
  email: 'Email',
  phone: 'Phone',
  url: 'URL',
}

export const KANBAN_STAGES = ['Lead', 'Contacted', 'Proposal Sent', 'Won', 'Lost'] as const
export type KanbanStage = typeof KANBAN_STAGES[number]

export interface FilterCondition {
  field: string
  operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than' | 'after' | 'before'
  value: string
}

export interface CalendarEvent {
  id: string
  title: string
  date: Date
  color: string
  description?: string
}
