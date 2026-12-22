import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, Check } from 'lucide-react'
import {
  deleteProjectFile,
  downloadProjectFile,
  getProject,
  getProjectRecords,
  updateProject,
  uploadProjectFile,
  } from '../api/projects'
import { useProjectStore } from '../stores/useProjectStore'
import { Alert, PageTitle, StatusBadge } from '../components/ui'
import StageWorkbench from '../components/project/StageWorkbench'
import DetailsStage from '../components/project/DetailsStage'
import ImplementationStage from '../components/project/ImplementationStage'
import { CompletionStage, PlanningStage, TenderingStage } from '../components/project/DateStages'
import { ProjectFilesContext } from '../components/project/projectFiles'
import { currentStageKey, STAGE_KEY_BY_ID } from '../lib/projectWorkflow'
import { useMasters } from '../stores/useMasterStore'
import { saveBlob } from '../lib/download'
import { projectStatus } from '../lib/projectStatus'
import { withDropState } from '../lib/projectActive'

function Workbench({ project, initialRecords, onSaved }) {
  const { stages } = useMasters()
  const navigate = useNavigate()
  const currentKey = currentStageKey(project)
  const [activeKey, setActiveKey] = useState(currentKey)
  const [records, setRecords] = useState(initialRecords)
  // Merges changes into the records: an object, or a function of the current records
  const updateRecords = useCallback(
    (changes) => setRecords((r) => ({ ...r, ...(typeof changes === 'function' ? changes(r) : changes) })),
    []
  )
  const dropped = project.status === 'Dropped'
  const completed = !dropped && currentKey === 'completion'
  // Dropped and completed projects are read-only
  const disabled = dropped || completed
  const projectId = project.id

  const fileActions = useMemo(
    () => ({
      files: records.files,
      // Uploads one by one, so each file that made it is listed even if a later one fails
      upload: async (category, fileList, extra = {}) => {
        for (const file of fileList) {
          const saved = await uploadProjectFile(projectId, file, { category, ...extra })
          updateRecords((r) => ({ files: [...r.files, saved] }))
        }
      },
      remove: async (file) => {
        if (!window.confirm(`Remove "${file.originalName}"? This cannot be undone.`)) return
        await deleteProjectFile(projectId, file.id)
        updateRecords((r) => ({ files: r.files.filter((f) => f.id !== file.id) }))
      },
      open: async (file) => saveBlob(await downloadProjectFile(projectId, file.id), file.originalName),
      blob: (file) => downloadProjectFile(projectId, file.id),
    }),
    [records.files, projectId, updateRecords]
  )

  const saveProject = async (changes) => onSaved(await updateProject(project.id, changes))

  // Saves the changes; the server decides the stage, and that stage is opened.
  // Completing the project goes back to the Completed tab of the Project List.
  const [submitting, setSubmitting] = useState(false)

  const advance = async (stageKey, extra = {}) => {
    if (submitting) return

    setSubmitting(true)

    try {
      const saved = await updateProject(project.id, {
        ...extra,
        submitMove: true,
      })

      onSaved(saved)

      if (currentStageKey(saved) === 'completion') {
        navigate('/projects?stage=completion', {
          state: { notice: { type: 'success', text: `Project ${saved.projectCode} has been completed.` } },
        })
        return
      }

      setActiveKey(stageKey)
    } catch (error) {
      console.error('Stage transition failed:', error)
      throw error
    } finally {
      setSubmitting(false)
    }
  }

  const { label, tone } = projectStatus(project)
  const common = {
    project,
    records,
    updateRecords,
    saveProject,
    onSaved,
    disabled,
    onAdvance: advance,
    submitting,
  }

  return (
    <ProjectFilesContext.Provider value={fileActions}>
    <StageWorkbench
  project={project}
  statusBadge={<StatusBadge tone={tone}>{label}</StatusBadge>}
  currentKey={currentKey}
  activeKey={activeKey}
  onOpen={setActiveKey}
  submitting={submitting}
>
      {completed && (
        <Alert type="success" className="mb-5">
          This project has been completed. Its details are frozen and can no longer be edited.
        </Alert>
      )}
      {dropped && (
        <Alert type="warning" className="mb-5">
          This project has been dropped and can no longer be edited.
        </Alert>
      )}
      {activeKey === 'details' && (
        <DetailsStage {...common} />
      )}
      {activeKey === 'planning' && <PlanningStage {...common} isCurrent={currentKey === 'planning'} />}
      {activeKey === 'tendering' && <TenderingStage {...common} isCurrent={currentKey === 'tendering'} />}
      {activeKey === 'implementation' && <ImplementationStage {...common} />}
      {activeKey === 'completion' && <CompletionStage {...common} isCurrent={currentKey === 'implementation'} />}
    </StageWorkbench>
    </ProjectFilesContext.Provider>
  )
}

export default function ProjectEditPage() {
  const { id } = useParams()
  const masters = useMasters()
  const upsertProject = useProjectStore((s) => s.upsertProject)

  // What was loaded, and for which project: a result for another id counts as still loading
  const [loaded, setLoaded] = useState({ id: null, project: null, records: null, error: '' })

  useEffect(() => {
    let cancelled = false
    Promise.all([getProject(id), getProjectRecords(id)])
      .then(([project, records]) => {
        if (cancelled) return
        setLoaded({ id, project: withDropState(project), records, error: '' })
        upsertProject(project)
      })
      .catch((err) => !cancelled && setLoaded({ id, project: null, records: null, error: err.message }))
    return () => {
      cancelled = true
    }
  }, [id, upsertProject])

  const handleSaved = (saved) => {
    setLoaded((prev) => ({ ...prev, project: withDropState(saved) }))
    upsertProject(saved)
  }

  const current = loaded.id === id ? loaded : null
  const project = current?.project
  const error = current?.error || (masters.error && `Could not load the choice lists: ${masters.error}`)

  if (error) {
    return (
      <section className="p-3 sm:p-5 lg:p-6">
        <PageTitle
          title="Project"
          actions={
            <Link to="/projects" className="flex items-center gap-1.5 text-sm font-medium text-seal hover:underline">
              <ArrowLeft size={14} aria-hidden="true" /> Back to Project List
            </Link>
          }
        />
        <Alert type="error">{error}</Alert>
      </section>
    )
  }

  // The stages and sub-stages come from the master lists
  if (!project || !masters.ready) {
    return (
      <p className="flex items-center justify-center gap-2 py-16 text-sm text-ink-dim">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading project…
      </p>
    )
  }

  return (
    <section className="p-3 sm:p-5 lg:p-6">
      <Workbench key={project.id} project={project} initialRecords={current.records} onSaved={handleSaved} />
    </section>
  )
}