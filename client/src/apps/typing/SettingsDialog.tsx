import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { BookmarkPlus, Trash2 } from 'lucide-react'
import { Button, IconButton, Input, Modal, Select } from '../../components/ui'
import { api } from '../../core/api'
import { queryClient } from '../../core/query'
import { modes, type Preset, type Settings } from './types'

const flags = [
  ['punctuation', 'Punctuation', 'Include punctuation marks.'],
  ['numbers', 'Numbers', 'Mix numbers into the text.'],
  ['capitals', 'Capital letters', 'Practice uppercase letters.'],
  ['stopOnError', 'Stop on error', 'Wait for the correct key.'],
  ['blind', 'Blind mode', 'Hide mistakes until results.'],
  ['noBackspace', 'No backspace', 'Disable corrections.'],
] as const

interface Props {
  settings: Settings
  room?: boolean
  onClose: () => void
  apply: (settings: Settings) => void
}

export function SettingsDialog({ settings, room, onClose, apply }: Props) {
  const [draft, setDraft] = useState(settings)
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')
  const content = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const custom = useRef<HTMLTextAreaElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const update = (patch: Partial<Settings>) => setDraft(s => ({ ...s, ...patch }))
  const presets = useQuery({
    queryKey: ['typing-presets'],
    queryFn: () => api<{ items: Preset[] }>('/typing/presets'),
  })
  const mutation = useMutation({
    mutationFn: async (id?: string) => {
      if (id) await api('/typing/presets/' + id, { method: 'DELETE' })
      else await api('/typing/presets', { method: 'POST', body: { name: name.trim(), settings: draft } })
    },
    onSuccess: async (_, id) => {
      setNotice(id ? 'Preset deleted' : 'Preset saved')
      await queryClient.invalidateQueries({ queryKey: ['typing-presets'] })
    },
  })
  useEffect(() => {
    const dialog = content.current?.closest('[role="dialog"]')
    function contain(event: KeyboardEvent) {
      if (!dialog || event.key !== 'Tab') return
      const targets = Array.from(dialog.querySelectorAll<HTMLElement>('button:enabled, input:enabled, select:enabled, textarea:enabled'))
      const first = targets[0]
      const last = targets.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', contain)
    return () => document.removeEventListener('keydown', contain)
  }, [])

  function valid() {
    custom.current?.setCustomValidity(draft.customText && !draft.customText.trim() ? 'Enter some text or clear the field.' : '')
    return form.current?.reportValidity()
  }
  const generated = !draft.customText && (draft.mode === 'time' || draft.mode === 'words')
  const time = draft.mode === 'time'
  const list = presets.data?.items ?? []
  const replacing = list.some(p => p.name === name.trim())
  return (
    <Modal open onClose={onClose} size="lg" title="Customize"
      description={room ? 'Changing settings clears all ready states.' : 'Applying settings restarts your test.'}
      footer={<div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={() => {
          if (valid()) apply({ ...draft, customText: draft.customText.trim().replace(/\s+/gu, ' ') })
        }}>Apply settings</Button>
      </div>}>
      <div ref={content} className="space-y-5 text-sm">
        {presets.isLoading && <p role="status">Loading presets…</p>}
        {presets.isError && <p role="alert">Could not load presets. <Button variant="ghost" onClick={() => void presets.refetch()}>Retry</Button></p>}
        {!!list.length && <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted">Presets</span>
          {list.map(p => (
            <div key={p.id} className="flex max-w-full items-center rounded-lg border border-line">
              <Button variant="ghost" size="sm" disabled={room && p.settings.mode === 'zen'} onClick={() => {
                setName(p.name)
                setDraft(p.settings)
                setNotice('Loaded ' + p.name)
              }}><span className="max-w-40 truncate">{p.name}</span></Button>
              <IconButton label={'Delete ' + p.name} size="icon-sm" disabled={mutation.isPending} onClick={() => mutation.mutate(p.id)}>
                <Trash2 size={14} />
              </IconButton>
            </div>
          ))}
        </div>}
        <form ref={form} className="space-y-4" onSubmit={event => event.preventDefault()}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">Mode
              <Select value={draft.mode} onChange={e => update({ mode: e.target.value as Settings['mode'], customText: '' })}>
                {modes.filter(m => !room || m !== 'zen').map(m => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
              </Select>
            </label>
            {generated && <>
              <label className="grid gap-1">{time ? 'Duration (seconds)' : 'Word count'}
                <Input type="number" min={time ? 5 : 1} max={time ? 300 : 500} step={1} required
                  value={(time ? draft.seconds : draft.words) || ''}
                  onChange={e => update({ [time ? 'seconds' : 'words']: Number(e.target.value) })} />
              </label>
              <label className="grid gap-1">Word list
                <Select value={draft.list} onChange={e => update({ list: e.target.value as Settings['list'] })}>
                  <option value="everyday">English · Everyday</option><option value="technical">English · Technical</option>
                </Select>
              </label>
              <label className="grid gap-1">Difficulty
                <Select value={draft.difficulty} onChange={e => update({ difficulty: e.target.value as Settings['difficulty'] })}>
                  <option value="common">Common</option><option value="medium">Medium</option><option value="hard">Hard</option>
                </Select>
              </label>
            </>}
          </div>
          <label className="grid gap-1">Custom text
            <textarea aria-label="Custom text" className="min-h-20 rounded-lg border border-line bg-panel px-3 py-2 focus-visible:outline-brand"
              ref={custom} value={draft.customText} maxLength={2000} placeholder="Paste a passage to practice"
              onChange={e => update({ customText: e.target.value, mode: 'quote' })} />
          </label>
          <p className="text-xs leading-relaxed text-muted">Pasting switches to Quote and replaces generated text. Spaces are normalized. Room members can see this text.</p>
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-3 font-semibold">Typing rules</legend>
            {flags.map(([key, label, hint], i) => {
              if ((i < 3 && !generated) || (draft.mode === 'zen' && key !== 'noBackspace')) return null
              return <label className="flex cursor-pointer items-start gap-2" key={key}>
                <input aria-label={label} type="checkbox" checked={draft[key]} className="mt-0.5 size-4 accent-brand"
                  onChange={e => update({ [key]: e.target.checked })} />
                <span>{label}<span className="block text-xs text-muted">{hint}</span></span>
              </label>
            })}
          </fieldset>
        </form>
        <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
          <label className="min-w-36 flex-1">Preset name
            <Input ref={nameField} value={name} required maxLength={40} pattern=".*\S.*" placeholder="e.g. Morning practice" onChange={e => setName(e.target.value)} />
          </label>
          <Button variant="secondary" loading={mutation.isPending}
            onClick={() => { if (valid() && nameField.current?.reportValidity()) mutation.mutate(undefined) }}>
            <BookmarkPlus size={16} />{replacing ? 'Replace preset' : 'Save preset'}
          </Button>
        </div>
        {mutation.isError ? <p role="alert" className="text-danger">{mutation.error.message}</p> : <p role="status" className="text-muted">{notice}</p>}
      </div>
    </Modal>
  )
}
