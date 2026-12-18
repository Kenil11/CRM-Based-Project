import { useState, type FormEvent } from 'react'
import { Button, Input, Modal, Select } from '../components/ui'
import { api } from '../core/api'

interface Invitation { inviteCode: string; expiresAt: string }

export default function InviteMemberDialog({ onClose }: { onClose: () => void }) {
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const role = new FormData(event.currentTarget).get('role')
    setBusy(true)
    setError('')
    try {
      setInvitation(await api<Invitation>('/users/invitations', { method: 'POST', body: { email: email.trim(), role } }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate an invitation.')
    } finally {
      setBusy(false)
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setError('')
    } catch {
      setError('Select the invite code and copy it manually.')
    }
  }

  return <Modal open onClose={onClose} title="Invite a team member">
    {invitation ? <div className="grid gap-4 text-sm">
      <p>Share this code privately with <strong>{email}</strong>. They can enter it on the registration page until {new Date(invitation.expiresAt).toLocaleString()}.</p>
      <label className="grid gap-2">Invite code
        <Input readOnly value={invitation.inviteCode} className="font-mono" onFocus={event => event.target.select()} />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => void copy(invitation.inviteCode)}>{copied ? 'Copied' : 'Copy code'}</Button>
        <Button onClick={onClose}>Done</Button>
      </div>
    </div> : <form className="grid gap-4 text-sm" onSubmit={submit}>
      <label className="grid gap-2">Work email
        <Input required type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} />
      </label>
      <label className="grid gap-2">Role
        <Select name="role"><option value="viewer">Viewer</option><option value="editor">Editor</option></Select>
      </label>
      <p className="text-muted">Each code works once and expires in 48 hours. Generating a new code replaces the previous one for this email.</p>
      <Button type="submit" loading={busy}>Generate invite code</Button>
    </form>}
    {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
  </Modal>
}
