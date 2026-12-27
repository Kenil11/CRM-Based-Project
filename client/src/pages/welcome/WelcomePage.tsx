import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, Menu, Play, X } from 'lucide-react'
import { appModules } from '../../apps/registry'
import { useDismissibleLayer } from '../../hooks/useDismissibleLayer'
import { Brand } from './Brand'
import { WorkspaceArt } from './WorkspaceArt'

const tour: Record<string, string> = {
  documents: 'Write a first draft together, leave comments for teammates, and return to an earlier version whenever you need it.',
  notes: 'Capture a thought before it slips away. Color-code your notes, pin the important ones, and share them with a teammate.',
  spreadsheets: 'Plan a budget or track a launch. Use formulas to keep totals up to date and share the sheet with your team.',
  whiteboards: 'Sketch an idea, draw a workflow, or map out a project. Keep related sketches together on separate pages.',
  calendar: 'Plan your day by the hour. Invite teammates, set reminders, and attach the document or whiteboard you need.',
  typing: 'Take a timed typing test, track your speed and accuracy, or invite teammates to a live race.',
}
const tools = Object.keys(tour).flatMap(id => appModules.find(app => app.id === id) ?? [])
const questions = [
  ['How do I join my team?', 'Ask an administrator for an invite code for your work email. Select Get started, enter the code, and choose a password. If you already have an account, select Sign in.'],
  ['Who can see my work?', 'Your workspace administrators can see all team content. Other members can only see files they own or that someone has shared with them.'],
  ['Can we work on a document at the same time?', 'Yes. Share a document with a teammate who has editing access and open it together. You can both type, leave comments, and review earlier versions.'],
  ['Where do I find a file I worked on?', 'Your dashboard lists recent documents and pinned notes. Use the search box or press ⌘ K on Mac or Ctrl K on Windows to find other work.'],
]

function ToolIcon({ index }: { index: number }) {
  const { id, icon: Icon } = tools[index]
  return <span className="ns-tool-icon" data-tool={id}><Icon aria-hidden="true" size={21} strokeWidth={2.15} /></span>
}

export default function WelcomePage() {
  const [selected, setSelected] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const menuRef = useDismissibleLayer(menu, () => setMenu(false))
  const faq = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const active = selected === null ? null : tools[selected]

  useEffect(() => {
    document.title = active ? active.label + ' · Northstar' : 'Northstar · Team workspace'
  }, [active])

  function show(index: number | null) {
    setSelected(index)
    setMenu(false)
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }
  function openFAQ() {
    setMenu(false)
    faq.current?.showModal()
  }

  return <div className="ns-public ns-welcome">
    <header className="ns-header">
      <Brand onClick={() => show(null)} />
      <nav aria-label="Explore Northstar" className="ns-nav" ref={menuRef}>
        <button type="button" className="ns-overview" aria-current={!active ? 'page' : undefined} onClick={() => show(null)}>Overview</button>
        <button type="button" aria-expanded={menu} aria-controls="tools-menu" onClick={() => setMenu(!menu)} className="ns-tools-toggle">
          <span>Tools</span><ChevronDown size={15} className="ns-chevron" /><Menu className="ns-mobile-menu" aria-label="Menu" size={22} />
        </button>
        <button type="button" className="ns-faq" onClick={openFAQ}>FAQ</button>
        {menu && <div className="ns-popover" id="tools-menu">
          {tools.map((tool, index) => <button type="button" key={tool.id} onClick={() => show(index)}>
            <ToolIcon index={index} />{tool.label}
          </button>)}
          <button type="button" onClick={openFAQ} className="ns-mobile-faq">FAQ</button>
        </div>}
      </nav>
      <div className="ns-account">
        <Link to="/login">Sign in</Link>
        <Link to="/register" className="ns-action ns-dark">Get started <ArrowUpRight size={17} /></Link>
      </div>
    </header>

    <main className="ns-hero">
      <div className="ns-copy" key={active?.id ?? 'intro'}>
        {selected !== null && active ? <>
          <button type="button" className="ns-back" onClick={() => show(null)}><ArrowLeft size={17} /> Overview</button>
          <h1 className="ns-feature-title" ref={heading} tabIndex={-1}>{active.label}</h1>
          <p>{tour[active.id]}</p>
          <div className="ns-cta">
            <Link className="ns-action ns-primary" to={active.path}>Open {active.label} <ArrowUpRight size={19} /></Link>
            <button type="button" className="ns-action ns-outline" onClick={() => show(selected === tools.length - 1 ? null : selected + 1)}>
              {selected === tools.length - 1 ? 'Finish tour' : 'Next tool'} <ArrowRight size={18} />
            </button>
          </div>
        </> : <>
          <h1 ref={heading} tabIndex={-1}>Your work,<br />in <span>one <em>place.<svg aria-hidden="true" viewBox="0 0 240 22" preserveAspectRatio="none">
            <path d="M2 18C43 3 172-7 236 10Q243 13 235 15C166 7 75 12 4 22Q0 22 2 18Z" />
          </svg></em></span></h1>
          <p>Write documents, capture ideas, and plan projects together in one shared workspace.</p>
          <div className="ns-cta">
            <Link to="/register" className="ns-action ns-primary">Get started <ArrowRight size={19} /></Link>
            <button type="button" className="ns-action ns-outline" onClick={() => show(0)}>
              <Play size={16} strokeWidth={2.1} fill="currentColor" /> Take a tour
            </button>
          </div>
        </>}
      </div>
      <WorkspaceArt focus={active?.id} />
    </main>
    <nav className="ns-tool-strip" aria-label="Workspace tools">
      {tools.map((tool, index) => <button type="button" aria-pressed={selected === index} key={tool.id} onClick={() => show(index)}>
        <ToolIcon index={index} />{tool.label}
      </button>)}
    </nav>
    <dialog className="ns-dialog" ref={faq} aria-labelledby="faq-title" onClick={event => {
      if (event.target === event.currentTarget) faq.current?.close()
    }}>
      <div>
        <button type="button" aria-label="Close questions" onClick={() => faq.current?.close()}><X size={21} /></button>
        <h2 id="faq-title">Common questions</h2>
        {questions.map(([question, answer]) => <details key={question}>
          <summary>{question} <ChevronDown size={18} /></summary><p>{answer}</p>
        </details>)}
      </div>
    </dialog>
  </div>
}
