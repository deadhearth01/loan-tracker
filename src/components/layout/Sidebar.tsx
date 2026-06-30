import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  UserCog,
  UserCheck,
  ClipboardList,
  Wallet,
  IndianRupee,
  BarChart3,
  History,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/types/database'

export interface NavItem {
  title: string
  href: string
  icon: LucideIcon
  end?: boolean
}

const superAdminNav: NavItem[] = [
  { title: 'Dashboard', href: '/super-admin', icon: LayoutDashboard, end: true },
  { title: 'Admin Management', href: '/super-admin/admins', icon: UserCog },
  { title: 'Agents Overview', href: '/super-admin/agents', icon: Users },
  { title: 'Borrowers Overview', href: '/super-admin/borrowers', icon: UserCheck },
  { title: 'Applications', href: '/super-admin/applications', icon: ClipboardList },
  { title: 'Loans', href: '/super-admin/loans', icon: Wallet },
  { title: 'Collections', href: '/super-admin/collections', icon: IndianRupee },
  { title: 'Reports', href: '/super-admin/reports', icon: BarChart3 },
  { title: 'Audit Logs', href: '/super-admin/audit', icon: History },
  { title: 'Settings', href: '/super-admin/settings', icon: Settings },
]

const adminNav: NavItem[] = [
  { title: 'Dashboard', href: '/admin', icon: LayoutDashboard, end: true },
  { title: 'Master Dashboard', href: '/admin/agent-dashboard', icon: LayoutDashboard },
  { title: 'Agents', href: '/admin/agents', icon: Users },
  { title: 'Fund Requests', href: '/admin/fund-requests', icon: Wallet },
]

const agentNav: NavItem[] = [
  { title: 'Dashboard', href: '/agent', icon: LayoutDashboard, end: true },
  { title: 'Customers', href: '/agent/borrowers', icon: UserCheck },
]

export function getNavItems(role: UserRole): NavItem[] {
  switch (role) {
    case 'SUPER_ADMIN':
      return superAdminNav
    case 'ADMIN':
      return adminNav
    case 'AGENT':
      return agentNav
    default:
      return []
  }
}

interface SidebarProps {
  role: UserRole
  collapsed?: boolean
  onNavigate?: () => void
  className?: string
}

export function Sidebar({ role, collapsed = false, onNavigate, className }: SidebarProps) {
  const items = getNavItems(role)

  return (
    <nav className={cn('flex flex-col gap-3 p-4', className)}>
      {items.map((item) => (
        <NavLink
          key={item.href}
          to={item.href}
          end={item.end}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'group flex items-center gap-3 rounded-xl px-4 py-3.5 text-sm font-semibold transition-all',
              isActive
                ? 'bg-white text-[#1565C0] shadow-[0_4px_12px_rgba(0,0,0,0.08)]'
                : 'text-[#334155] hover:bg-white/60 hover:text-[#1565C0]'
            )
          }
        >
          {({ isActive }) => (
            <>
              <item.icon
                className={cn(
                  'h-5 w-5 shrink-0 transition-colors',
                  isActive ? 'text-[#1565C0]' : 'text-muted-foreground group-hover:text-[#1565C0]'
                )}
              />
              {!collapsed && <span className="truncate">{item.title}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
