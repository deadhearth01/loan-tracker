import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(date))
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export function generateEmployeeId(): string {
  return `EMP${Date.now().toString().slice(-6)}`
}

export function getTodayStr(): string {
  const now = new Date()
  const offset = now.getTimezoneOffset()
  const localDate = new Date(now.getTime() - (offset * 60 * 1000))
  return localDate.toISOString().split('T')[0]
}

export function isEmiOverdue(emi: { status: string; due_date: string }, currentDateStr?: string): boolean {
  const current = currentDateStr || getTodayStr()
  const statusUpper = (emi.status || '').toUpperCase()
  const due = emi.due_date // YYYY-MM-DD

  return statusUpper === 'OVERDUE' || (due < current && statusUpper !== 'PAID')
}

export function countOverdueEmis(emis: { status: string; due_date: string }[], currentDateStr?: string): number {
  return emis.filter((e) => isEmiOverdue(e, currentDateStr)).length
}
