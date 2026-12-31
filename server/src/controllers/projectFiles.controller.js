const { ProjectFile } = require('../models')
const { FILE_CATEGORIES } = require('../constants/projects')
const { badRequest, notFound } = require('../utils/httpError')
const { parseId, optionalText } = require('../utils/validate')
const { findProject, findEditableProject, fileIncludes, fileToResponse } = require('../services/project.service')
const { activeSubstages } = require('../services/master.service')
const { UPLOAD_DIR, checkUpload, saveFile, removeFile } = require('../services/fileStore.service')
const { scanBuffer } = require('../utils/clamav')

// The original file name, sent URI-encoded in X-File-Name
function originalNameOf(req) {
  let name
  try {
    name = decodeURIComponent(req.get('x-file-name') || '')
  } catch {
    throw badRequest('Invalid file name')
  }
  // Keep only the last path part and drop control characters
  name = name.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim()
  if (!name) throw badRequest('The file name is missing')
  return name.slice(-255)
}

// POST /projects/:id/files?category=document&title=...  (or &substage=dpr)
// Body: the file's bytes
// Checks a file with ClamAV without saving it
exports.scanFile = async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('No file received')

  const result = await scanBuffer(req.body)
  if (result.status === 'infected') {
    return res.status(422).json({ error: 'This file is malicious. Please choose a different file.' })
  }
  if (result.status !== 'clean') {
    return res.status(503).json({ error: 'Could not scan the file. Please try again.' })
  }
  res.json({ clean: true })
}
exports.uploadFile = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const { category, substage } = req.query

  if (!FILE_CATEGORIES[category]) throw badRequest('Unknown file category')

  const master =
    category === 'substage'
      ? (await activeSubstages()).find((s) => Number(s.id) === Number(substage))
      : null

  if (category === 'substage' && !master) throw badRequest('Unknown sub-stage')

  const title = category === 'document'
    ? optionalText(req.query.title ?? '', 'Document Name', 200)
    : null

  if (category === 'document' && !title) {
    throw badRequest('Document Name is required')
  }

  const originalName = originalNameOf(req)

  const { ext, mimeType } = checkUpload(req.body, originalName, {
    imagesOnly: category === 'image'
  })

  // Step 1: Scan the uploaded file before saving
  const scanResult = await scanBuffer(req.body)

  // Step 2: Reject infected files
  if (scanResult.status === 'infected') {
    return res.status(422).json({
      error: 'File rejected: malware or threat detected.',
      threat: scanResult.threat
    })
  }

  // Step 3: Do not allow upload if ClamAV is unavailable
  if (scanResult.status === 'error') {
    console.error('[ClamAV] Upload blocked:', scanResult.message)

    return res.status(503).json({
      error: 'File upload temporarily unavailable. Antivirus scanning failed.'
    })
  }

  // Step 4: Save only clean files
  const storedName = await saveFile(project.id, ext, req.body)

  try {
    const file = await ProjectFile.create({
      projectId: project.id,
      category,
      substageId: master?.id ?? null,
      title,
      originalName,
      storedName,
      mimeType,
      sizeBytes: req.body.length,
      uploadedBy: req.user.id,
    })

    res.status(201).json(
      fileToResponse(
        await ProjectFile.findByPk(file.id, { include: fileIncludes })
      )
    )
  } catch (err) {
    await removeFile(storedName)
    throw err
  }
}


async function findFile(projectId, fileId) {
  const file = await ProjectFile.findOne({ where: { id: parseId(fileId, 'file id'), projectId } })
  if (!file) throw notFound('File not found')
  return file
}

// Downloads are signed-in requests; the browser gets the bytes as a blob
exports.downloadFile = async (req, res) => {
  const project = await findProject(req.params.id)
  const file = await findFile(project.id, req.params.fileId)
  res.set({
    'Content-Type': file.mimeType,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    'Cache-Control': 'private, no-store',
  })
  res.sendFile(file.storedName, { root: UPLOAD_DIR, dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'The file is no longer available' })
  })
}

exports.deleteFile = async (req, res) => {
  const project = await findEditableProject(req.params.id)
  const file = await findFile(project.id, req.params.fileId)
  await file.destroy()
  await removeFile(file.storedName)
  res.status(204).end()
}
