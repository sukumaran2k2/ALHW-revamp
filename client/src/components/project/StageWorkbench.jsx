import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Lock, Check } from 'lucide-react'
import { projectStageOf } from '../../lib/projectWorkflow'
import { useMasters } from '../../stores/useMasterStore'

// Cards of the workbench; ids match mmt_project_stage.stage_id (0 = details)
const CARDS = [
  { key: 'details', id: 0, label: 'Project Details', hint: 'Details & location' },
  { key: 'planning', id: 1, label: 'Prefeasibility / DPR', hint: 'Survey & DPR preparation' },
  { key: 'tendering', id: 2, label: 'Tendering / Award', hint: 'Tender & award of contract' },
  { key: 'implementation', id: 3, label: 'Under Implementation', hint: 'Progress, expenditure' },
  { key: 'completion', id: 4, label: 'Project Completion', hint: 'Completion date & certificate' },
]
const idxOf = (key) => CARDS.findIndex((c) => c.key === key)

/**
 * Frame of the project form: a header strip (ID, stage, name) with the stage
 * cards under it, then the open stage. Stages after the project's current
 * stage are locked; earlier ones are done and can be reopened.
 */
export default function StageWorkbench({
  project,
  statusBadge,
  currentKey,
  activeKey,
  onOpen,
  children,
}) {
  const [lockNotice, setLockNotice] = useState('')
  const { stages } = useMasters() // only for the stage text in the header
  const currentIdx = idxOf(currentKey)
  const completed = currentKey === 'completion'
  // Completion is entered while the work is under implementation
  const reachableIdx = currentKey === 'implementation' ? currentIdx + 1 : currentIdx

  const stateOf = (card) => {
    const idx = idxOf(card.key)
    if (card.key === 'details') return card.key === activeKey ? 'active' : 'done'
    if (idx > reachableIdx) return 'locked'
    const done = idx < currentIdx || (completed && card.key === 'completion')
    if (card.key === activeKey) return done ? 'doneActive' : 'active'
    return done ? 'done' : 'current'
  }

  const cardCls = {
    locked: 'cursor-not-allowed border-white/10 bg-white/5 text-white/45',
    done: 'border-sea/50 bg-sea/25 text-white hover:bg-sea/35',
    doneActive: 'border-sea bg-sea text-white shadow-md ring-2 ring-sea/50',
    active: 'border-white bg-ivory text-seal shadow-md ring-2 ring-white/50',
    current: 'border-white/40 bg-white/15 text-white hover:bg-white/25',
  }

  const open = (card) => {
    if (stateOf(card) === 'locked') {
      const prev = CARDS[idxOf(card.key) - 1]
      setLockNotice(`"${card.label}" opens once "${prev.label}" is submitted.`)
      return
    }
    setLockNotice('')
    onOpen(card.key)
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-ink/10 bg-ivory shadow-sm">
      <div className="space-y-4 p-5 text-white" style={{ background: 'linear-gradient(120deg, var(--color-brown) 0%, var(--color-brown-deep) 100%)' }}>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-white/15 bg-white/15 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider">
                {project ? `${project.status === 0 ? 'View' : 'Edit'} Project: ${project.projectCode}` : 'New Project'}
              </span>
              {/* {project && <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold"> {projectStageOf(stages, currentKey) || `${currentKey}`}</span>} */}
              {project && (
                <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                  {stages?.find(
                    (stage) => Number(stage.id ?? stage.stage_id) === Number(project.currentStageId ?? project.current_stage_id)
                  )?.stage_name || stages?.find(
                    (stage) => Number(stage.id ?? stage.stage_id) === Number(project.currentStageId ?? project.current_stage_id)
                  )?.name || ''}
                </span>
              )}
              {statusBadge && <span className="inline-flex rounded-full bg-white p-0.5 shadow-sm">{statusBadge}</span>}
            </div>
            <h1 className="text-base font-bold leading-snug sm:text-lg">{project?.name ?? 'Add Project'}</h1>
         </div>

     
          <Link
            to="/projects"
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white/90 hover:bg-white/20 sm:self-center"
          >
            <ArrowLeft size={13} aria-hidden="true" /> Back to Project List
          </Link>
        </div>

        {project && (
          <nav aria-label="Project stages" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {CARDS.map((card) => {
              const state = stateOf(card)
              const isDone = state === 'done' || state === 'doneActive'
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => open(card)}
                  aria-current={card.key === activeKey ? 'step' : undefined}
                  aria-disabled={state === 'locked'}
                  title={state === 'locked' ? 'Locked' : card.label}
                  className={`flex flex-col justify-between rounded-xl border p-2.5 text-left transition-colors ${cardCls[state]}`}
                >
                  <span className="flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-widest opacity-80">
                      {card.key === 'details' ? 'DETAILS' : `STAGE 0${card.id}`}
                    </span>
                    <span
                      className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold ${
                        state === 'active' ? 'bg-seal text-cream' : 'bg-white/25'
                      }`}
                      aria-hidden="true"
                    >
                      {state === 'locked' ? <Lock size={10} /> : isDone ? <Check size={11} strokeWidth={3} /> : card.id}
                    </span>
                  </span>
                  <span className="mt-1.5 text-xs font-bold leading-tight">{card.label}</span>
                  <span className="mt-0.5 truncate text-[10px] opacity-75">{state === 'locked' ? 'Locked' : card.hint}</span>
                </button>
              )
            })}
          </nav>
        )}
      </div>

      {lockNotice && (
        <p role="status" className="mx-5 mt-4 flex items-center gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800">
          <AlertCircle size={14} aria-hidden="true" /> {lockNotice}
        </p>
      )}

      <div className="p-4 sm:p-6">{children}</div>
      
    </div>
  )
}