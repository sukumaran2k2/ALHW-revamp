
const NodeClam = require('clamscan')
const { Readable } = require('stream')

let clamPromise = null

async function getClam() {
  if (!clamPromise) {
    const host = process.env.CLAMD_HOST || '127.0.0.1'
    const port = Number(process.env.CLAMD_PORT || 3310)

    clamPromise = new NodeClam().init({
      removeInfected: false,
      debugMode: false,
      scanRecursively: false,
      clamdscan: {
        socket: false,
        host,
        port,
        timeout: 60000,
        localFallback: false,
        active: true,
      },
      clamscan: {
        active: false,
      },
      preference: 'clamdscan',
    }).catch((err) => {
      clamPromise = null
      throw err
    })
  }

  return clamPromise
}

/**
 * Returns:
 * { status: 'clean' }
 * { status: 'infected', threat }
 * { status: 'error', message }
 */
async function scanBuffer(buffer) {
  try {
    const clam = await getClam()

    const stream = Readable.from([buffer])

    const { isInfected, viruses } = await clam.scanStream(stream)

    if (isInfected === true) {
      return {
        status: 'infected',
        threat: (viruses || []).join(', ') || 'Unknown',
      }
    }

    if (isInfected === false) {
      return { status: 'clean' }
    }

    return {
      status: 'error',
      message: 'Unable to determine file scan result',
    }
  } catch (err) {
    console.error('[ClamAV] Scan error:', err.message)

    return {
      status: 'error',
      message: err.message,
    }
  }
}

module.exports = {
  getClam,
  scanBuffer,
}
