import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { KeyRound, Plus, Search, ShieldCheck, UserCog } from 'lucide-react'
import { api } from '../core/api'
import { useAuth } from '../core/auth'
import { queryClient } from '../core/query'
import type { Page, Role, User } from '../core/types'
import { useToast } from '../core/toast'
import { Avatar, Badge, Button, Card, EmptyState, Input, InteractiveButton, LoadingState, Modal, Select } from '../components/ui'
import InviteMemberDialog from './InviteMemberDialog'

interface AdminUser extends User { createdAt: string; lastLoginAt: string | null }
export default function AdminUsersPage() {
  const [inviting, setInviting] = useState(false)
  const { user } = useAuth(); const toast = useToast(); const [search, setSearch] = useState(''); const [create, setCreate] = useState(false); const [reset, setReset] = useState<User | null>(null)
  useEffect(() => { document.title = 'User administration · Northstar' }, [])
  const users = useQuery({ queryKey: ['users', search], queryFn: () => api<Page<AdminUser>>(`/users?search=${encodeURIComponent(search)}&limit=100&status=all&sort=displayName&order=asc`), enabled: user?.role === 'admin' })
  const update = useMutation({ mutationFn: ({ id, body }: { id: string; body: object }) => api(`/users/${id}`, { method: 'PATCH', body }), onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['users'] }); toast.push({ title: 'User updated' }) }, onError: (error: Error) => toast.push({ title: 'Could not update user', description: error.message, tone: 'error' }) })
  if (user?.role !== 'admin') return <Navigate to="/" replace />
  return <div className="mx-auto max-w-6xl p-8 lg:p-10">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold text-brand"><ShieldCheck className="size-4" />Administration</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">People</h1>
        <p className="mt-2 text-sm text-muted">Manage organization access, roles, and account status.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setInviting(true)}>Invite member</Button>
        <Button onClick={() => setCreate(true)}><Plus className="size-4" />Add user</Button>
      </div>
    </header>
    {inviting && <InviteMemberDialog onClose={() => setInviting(false)} />}
    <div className="relative mt-8"><Search className="absolute left-3 top-3 size-4 text-muted" /><Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email" /></div><Card className="mt-5 overflow-hidden">{users.isLoading ? <LoadingState /> : users.data?.items.length ? <table className="w-full text-left text-sm"><thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-3">Person</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Security</th></tr></thead><tbody>{users.data.items.map((person) => <tr key={person.id} className="border-b border-line last:border-0"><td className="px-5 py-3"><div className="flex items-center gap-3"><Avatar name={person.displayName} src={person.avatarUrl} /><div><p className="font-medium">{person.displayName}</p><p className="text-xs text-muted">{person.email}</p></div></div></td><td className="px-4"><Select value={person.role} onChange={(e) => update.mutate({ id: person.id, body: { role: e.target.value } })} disabled={person.id === user.id}><option value="admin">Admin</option><option value="editor">Editor</option><option value="viewer">Viewer</option></Select></td><td className="px-4"><InteractiveButton className="rounded-full" onClick={() => update.mutate({ id: person.id, body: { isActive: !person.isActive } })} disabled={person.id === user.id}><Badge tone={person.isActive ? 'success' : 'neutral'}>{person.isActive ? 'Active' : 'Disabled'}</Badge></InteractiveButton></td><td className="px-4"><Button size="sm" variant="ghost" onClick={() => setReset(person)}><KeyRound className="size-3.5" />Reset password</Button></td></tr>)}</tbody></table> : <EmptyState icon={UserCog} title="No people found" description="Try a different search or add a new organization member." />}</Card><CreateUserDialog open={create} onClose={() => setCreate(false)} /><ResetPasswordDialog user={reset} onClose={() => setReset(null)} /></div>
}

function CreateUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast(); const [form, setForm] = useState({ displayName: '', email: '', role: 'editor' as Role, password: '' })
  useEffect(() => { if (!open) setForm({ displayName: '', email: '', role: 'editor', password: '' }) }, [open])
  const create = useMutation({ mutationFn: () => api('/users', { method: 'POST', body: form }), onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['users'] }); toast.push({ title: 'User created' }); setForm({ displayName: '', email: '', role: 'editor', password: '' }); onClose() }, onError: (error: Error) => toast.push({ title: 'Could not create user', description: error.message, tone: 'error' }) })
  return <Modal open={open} onClose={onClose} title="Add organization member" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!form.displayName.trim() || !form.email || form.password.length < 12 || create.isPending} onClick={() => create.mutate()}>Create user</Button></>}><div className="space-y-4"><label className="grid gap-1.5 text-sm font-medium">Full name<Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={100} /></label><label className="grid gap-1.5 text-sm font-medium">Work email<Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label><label className="grid gap-1.5 text-sm font-medium">Role<Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}><option value="admin">Admin</option><option value="editor">Editor</option><option value="viewer">Viewer</option></Select></label><label className="grid gap-1.5 text-sm font-medium">Temporary password<Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><span className="text-xs font-normal text-muted">12+ characters with uppercase, lowercase, number, and symbol.</span></label></div></Modal>
}

function ResetPasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const [password, setPassword] = useState(''); const toast = useToast()
  const reset = useMutation({ mutationFn: () => api(`/users/${user?.id}/reset-password`, { method: 'POST', body: { password } }), onSuccess: () => { toast.push({ title: 'Password reset', description: `${user?.displayName} must sign in again.` }); setPassword(''); onClose() }, onError: (error: Error) => toast.push({ title: 'Could not reset password', description: error.message, tone: 'error' }) })
  return <Modal open={Boolean(user)} onClose={onClose} title={`Reset password for ${user?.displayName ?? ''}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={password.length < 12 || reset.isPending} onClick={() => reset.mutate()}>Reset password</Button></>}><label className="grid gap-1.5 text-sm font-medium">New temporary password<Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /><span className="text-xs font-normal text-muted">Existing sessions will be signed out.</span></label></Modal>
}
