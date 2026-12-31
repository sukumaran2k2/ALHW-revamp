import { useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { createProject, uploadProjectFile } from '../api/projects'
import { Alert } from '../components/ui'
import DetailsStage from '../components/project/DetailsStage'
import StageWorkbench from '../components/project/StageWorkbench'
import { ProjectFilesContext } from '../components/project/projectFiles'
import { usePendingFiles } from '../components/project/usePendingFiles'
import { useMasters } from '../stores/useMasterStore'

// Uploads the files one by one; returns a line for each that failed
async function uploadAll(projectId, files) {
  const failures = []
  for (const { file, category, title } of files) {
    try {
      await uploadProjectFile(projectId, file, { category, title })
    } catch (err) {
      failures.push(`${file.name}: ${err.message}`)
    }
  }
  return failures
}

function resultNotice(project, failures) {
  if (!failures.length) return { type: 'success', text: `Project ${project.projectCode} has been added.` }
  return {
    type: 'warning',
    text: [`Project ${project.projectCode} has been added. These files were not added:`, ...failures].join('\n'),
  }
}

// Adds a project from its Project Details. The stages open once it exists.
export default function ProjectAddPage() {
  const navigate = useNavigate()
  const masters = useMasters()
  const pendingFiles = usePendingFiles()

  // A failed upload must not keep the form open: submitting it again would add the project twice
  const create = async (details) => {
    const project = await createProject(details)
    const failures = await uploadAll(project.id, pendingFiles.files)
    navigate('/projects', { replace: true, state: { notice: resultNotice(project, failures) } })
  }

  if (!masters.ready) {
    return (
      <section className="p-3 sm:p-5 lg:p-6">
        {masters.error ? (
          <Alert type="error">Could not load the choice lists: {masters.error}</Alert>
        ) : (
          <p className="flex items-center justify-center gap-2 py-16 text-sm text-ink-dim">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading…
          </p>
        )}
      </section>
    )
  }

  return (
    <section className="p-3 sm:p-5 lg:p-6">
      <ProjectFilesContext.Provider value={pendingFiles}>
        <StageWorkbench>
          <DetailsStage saveProject={create} />
        </StageWorkbench>
      </ProjectFilesContext.Provider>
    </section>
  )
}
