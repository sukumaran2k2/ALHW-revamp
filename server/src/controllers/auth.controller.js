const { sequelize, User, UserSession } = require('../models')
const config = require('../config/auth')
const { verifyRecaptcha } = require('../services/recaptcha.service')
const sessions = require('../services/session.service')
const { issuePasswordReset, findUsableResetToken,notifyPasswordChanged } = require('../services/passwordReset.service')
const { checkPassword } = require('../utils/passwordPolicy')
const { HttpError, badRequest, unauthorized } = require('../utils/httpError')
const { requireString } = require('../utils/validate')

const INVALID_CREDENTIALS = 'Invalid email or password'
const SESSION_ID = /^[0-9a-f-]{36}$/i

function sessionIdFrom(req) {
  const id = req.body?.sessionId
  return typeof id === 'string' && SESSION_ID.test(id) ? id : null
}

// What the browser gets after sign-in or refresh
function sessionResponse(user, session) {
  return {
    accessToken: sessions.signAccessToken(user, session),
    expiresInSec: config.accessTokenTtlMin * 60,
    sessionId: session.id,
    user: user.toPublic(),
  }
}

async function recordFailedLogin(user) {
  const failed = user.failedLoginCount + 1
  const lock = failed >= config.lockout.maxFailedAttempts
  await user.update({
    failedLoginCount: lock ? 0 : failed,
    lockedUntil: lock ? new Date(Date.now() + config.lockout.lockMinutes * 60 * 1000) : user.lockedUntil,
  })
}

exports.login = async (req, res) => {
  const { email, password, captchaToken } = req.body ?? {}
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    throw badRequest('Email and password are required')
  }

  await verifyRecaptcha(captchaToken, 'login', req.ip)

  // Emails are stored in lower case; compare in lower case so the match
  // does not depend on the database collation
  const user = await User.scope('withSecrets').findOne({
    where: { email: email.trim().toLowerCase() },
  })

  if (!user) throw unauthorized(INVALID_CREDENTIALS)

  if (user.isLocked()) {
    const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000)
    throw new HttpError(423, `Too many wrong attempts. The account is locked for ${minutesLeft} more minute(s).`)
  }

  if (!(await user.checkPassword(password))) {
    await recordFailedLogin(user)
    // Shown on the sign-in page so the user can tell whether the password was
    // changed recently (null: never reset since the account was created)
    throw new HttpError(401, INVALID_CREDENTIALS, {
      lastPasswordResetAt: user.passwordChangedAt ? user.passwordChangedAt.toISOString() : null,
    })
  }

  if (!user.active) throw new HttpError(403, 'This account has been deactivated. Contact the administrator.')

  await user.update({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() })

  const { session, token } = await sessions.createSession(user, req)
  sessions.setRefreshCookie(res, session, token)
  res.json(sessionResponse(user, session))
}

// Gives the tab a new access token. The tab names its session; the matching
// httpOnly cookie proves it owns it.
exports.refresh = async (req, res) => {
  const sessionId = sessionIdFrom(req)
  const presented = sessionId && sessions.readRefreshCookie(req, sessionId)
  if (!presented) throw unauthorized('Session ended')

  const session = await UserSession.findByPk(sessionId)
  if (!session || !session.isUsable()) {
    sessions.clearRefreshCookie(res, sessionId)
    throw unauthorized('Session ended')
  }

  const user = await User.findByPk(session.userId)
  if (!user || !user.active) {
    await sessions.revokeSession(session, 'user_inactive')
    sessions.clearRefreshCookie(res, sessionId)
    throw unauthorized('Account is inactive')
  }

  const token = await sessions.rotateSession(session, presented)
  if (!token) {
    sessions.clearRefreshCookie(res, sessionId)
    throw unauthorized('Session ended')
  }

  sessions.setRefreshCookie(res, session, token)
  res.json(sessionResponse(user, session))
}

// Ends the tab's session. Needs no valid access token (it may have expired),
// only the session's own refresh cookie, so nobody can end someone else's.
exports.logout = async (req, res) => {
  const sessionId = sessionIdFrom(req)
  if (sessionId) {
    const presented = sessions.readRefreshCookie(req, sessionId)
    const session = presented && (await UserSession.findByPk(sessionId))
    if (session) {
      const hash = sessions.sha256(presented)
      if (hash === session.refreshTokenHash || hash === session.previousTokenHash) {
        await sessions.revokeSession(session, req.body?.reason === 'idle' ? 'idle_timeout' : 'logout')
      }
    }
    sessions.clearRefreshCookie(res, sessionId)
  }
  res.status(204).end()
}

exports.me = async (req, res) => {
  res.json(req.user.toPublic())
}

const RESET_REQUESTED =
  'If an active account uses this email, a password reset link has been sent to it. The link expires in ' +
  `${config.passwordReset.ttlMin} minutes.`

// Always answers the same way, so it cannot be used to find out which emails
// have accounts
exports.forgotPassword = async (req, res) => {
  const email = requireString(req.body?.email, 'Email')
  await verifyRecaptcha(req.body?.captchaToken, 'forgot_password', req.ip)

  const user = await User.findOne({ where: { email, active: true } })
  if (user) {
    try {
      await issuePasswordReset(user)
    } catch (err) {
      console.error('[auth] could not send password reset email:', err.message)
      throw new HttpError(503, 'Could not send the email right now. Please try again later.')
    }
  }
  res.json({ message: RESET_REQUESTED })
}

exports.checkResetToken = async (req, res) => {
  const record = await findUsableResetToken(req.body?.token)
  res.json({ valid: !!record })
}

exports.resetPassword = async (req, res) => {
  const { token, password } = req.body ?? {}
  const policyError = checkPassword(password)
  if (policyError) throw badRequest(policyError)

  const record = await findUsableResetToken(token)
  if (!record) throw badRequest('This reset link is invalid, already used or expired. Please request a new one.')

  const user = await User.scope('withSecrets').findByPk(record.userId)
  if (!user || !user.active) throw badRequest('This account is inactive. Contact the administrator.')

  await sequelize.transaction(async (transaction) => {
    user.password = password
    user.failedLoginCount = 0
    user.lockedUntil = null
    await user.save({ transaction })
    await record.update({ usedAt: new Date() }, { transaction })
  })
  await sessions.revokeUserSessions(user.id, 'password_reset')
  notifyPasswordChanged(user) 
  res.json({ message: 'Your password has been changed. Please sign in with the new password.' })
}
