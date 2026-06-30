import { useState } from 'react'
import { toast } from 'sonner'
import { Check, X, Copy, RefreshCw } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface ChangePasswordDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  targetProfileId?: string // If omitted, defaults to logged-in user's profile ID
  targetName?: string // Optional display name in title
  isForceReset?: boolean // If true, hides cancel button and makes non-dismissible
}

function generateTempPassword() {
  const chars = 'abcdefghijklmnopqrstuvwxyz'
  const caps = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const nums = '0123456789'
  const spec = '!@#$%^&*()'
  
  let pass = ''
  // Ensure at least one of each to meet complexity
  pass += chars[Math.floor(Math.random() * chars.length)]
  pass += caps[Math.floor(Math.random() * caps.length)]
  pass += nums[Math.floor(Math.random() * nums.length)]
  pass += spec[Math.floor(Math.random() * spec.length)]
  
  const all = chars + caps + nums + spec
  for (let i = 0; i < 8; i++) {
    pass += all[Math.floor(Math.random() * all.length)]
  }
  
  return pass.split('').sort(() => 0.5 - Math.random()).join('')
}

export function ChangePasswordDialog({
  open,
  onOpenChange,
  targetProfileId,
  targetName,
  isForceReset = false,
}: ChangePasswordDialogProps) {
  const { profile, fetchProfile } = useAuthStore()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [forceReset, setForceReset] = useState(true)
  const [generatedPass, setGeneratedPass] = useState('')
  const [loading, setLoading] = useState(false)

  const isSelfChange = !targetProfileId || targetProfileId === profile?.id
  const targetId = targetProfileId || profile?.id

  // Password Validation Checks
  const hasMinLength = newPassword.length >= 8
  const hasUppercase = /[A-Z]/.test(newPassword)
  const hasLowercase = /[a-z]/.test(newPassword)
  const hasNumber = /[0-9]/.test(newPassword)
  const hasSpecialChar = /[^A-Za-z0-9]/.test(newPassword)
  const passwordsMatch = newPassword === confirmPassword && confirmPassword !== ''

  const isValid =
    hasMinLength &&
    hasUppercase &&
    hasLowercase &&
    hasNumber &&
    hasSpecialChar &&
    passwordsMatch &&
    (!isSelfChange || currentPassword !== '')

  const handleGeneratePassword = () => {
    const tempPass = generateTempPassword()
    setNewPassword(tempPass)
    setConfirmPassword(tempPass)
    setGeneratedPass(tempPass)
    toast.success('Temporary password generated!')
  }

  const handleCopy = () => {
    if (generatedPass) {
      navigator.clipboard.writeText(generatedPass)
      toast.success('Password copied to clipboard!')
    }
  }

  const handleSave = async () => {
    if (!isValid) return

    setLoading(true)
    try {
      if (!targetId) throw new Error('No target user identified')

      const body: any = {
        target_user_id: targetId,
        new_password: newPassword,
      }

      if (isSelfChange) {
        body.current_password = currentPassword
      } else {
        body.first_login = forceReset
      }

      const { data, error } = await supabase.functions.invoke('change-password', {
        body,
      })

      if (error) {
        throw new Error(error.message || 'Failed to change password')
      }

      if (data && data.success) {
        toast.success('Password updated successfully')
        if (isSelfChange) {
          await fetchProfile() // Refresh local profile first_login status
        }
        handleClose()
      } else {
        throw new Error(data?.error || 'Failed to update password')
      }
    } catch (err: any) {
      toast.error(err.message || 'An error occurred while changing password')
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setForceReset(true)
    setGeneratedPass('')
    onOpenChange(false)
  }

  const checkItem = (label: string, met: boolean) => (
    <div className="flex items-center gap-2 text-xs">
      {met ? (
        <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
      ) : (
        <X className="h-3.5 w-3.5 text-red-400/70 shrink-0" />
      )}
      <span className={met ? 'text-muted-foreground line-through decoration-emerald-500/30' : 'text-foreground/80'}>
        {label}
      </span>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !isForceReset && handleClose()}>
      <DialogContent className="max-w-sm" onPointerDownOutside={(e) => isForceReset && e.preventDefault()} onEscapeKeyDown={(e) => isForceReset && e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>
            {isSelfChange ? 'Change Your Password' : `Reset Password for ${targetName ?? 'User'}`}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          {isSelfChange && (
            <div className="space-y-2">
              <Label htmlFor="current_password">Current Password</Label>
              <Input
                id="current_password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
          )}

          {!isSelfChange && (
            <div className="flex justify-between items-center">
              <span className="text-xs text-muted-foreground font-medium">Generate Password Flow</span>
              <Button type="button" variant="outline" size="sm" onClick={handleGeneratePassword} className="h-7 gap-1">
                <RefreshCw className="h-3.5 w-3.5" /> Generate Temporary
              </Button>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="new_password">New Password</Label>
            <Input
              id="new_password"
              type="password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value)
                if (generatedPass) setGeneratedPass('')
              }}
              placeholder="••••••••"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="confirm_password">Confirm Password</Label>
            <Input
              id="confirm_password"
              type="password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value)
                if (generatedPass) setGeneratedPass('')
              }}
              placeholder="••••••••"
            />
          </div>

          {generatedPass && (
            <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-3 space-y-2">
              <p className="text-[11px] font-bold text-violet-500 uppercase tracking-wider">
                Temporary Password Generated
              </p>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs font-mono select-all text-foreground font-semibold break-all">
                  {generatedPass}
                </code>
                <Button type="button" variant="ghost" size="icon" onClick={handleCopy} className="h-7 w-7 text-violet-500 shrink-0">
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Copy this password and share it with the user.
              </p>
            </div>
          )}

          {!isSelfChange && (
            <div className="flex items-center gap-2 pt-1">
              <input
                id="force_reset"
                type="checkbox"
                checked={forceReset}
                onChange={(e) => setForceReset(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-violet-600 focus:ring-violet-500"
              />
              <Label htmlFor="force_reset" className="text-xs font-medium cursor-pointer select-none">
                Force user to change password at next login
              </Label>
            </div>
          )}

          <div className="rounded-xl border border-border/40 bg-muted/20 p-3 space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Password Requirements
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {checkItem('At least 8 characters', hasMinLength)}
              {checkItem('At least one uppercase letter (A-Z)', hasUppercase)}
              {checkItem('At least one lowercase letter (a-z)', hasLowercase)}
              {checkItem('At least one number (0-9)', hasNumber)}
              {checkItem('At least one special character (!@#$ etc.)', hasSpecialChar)}
              {checkItem('Passwords match', passwordsMatch)}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            {!isForceReset && (
              <Button type="button" variant="outline" onClick={handleClose}>
                Cancel
              </Button>
            )}
            <Button
              type="button"
              disabled={!isValid || loading}
              onClick={handleSave}
              className="flex-1 sm:flex-none"
            >
              {loading ? 'Saving...' : 'Save Password'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
