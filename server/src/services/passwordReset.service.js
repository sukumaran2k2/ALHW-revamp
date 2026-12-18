const crypto = require('crypto')
const { Op } = require('sequelize')
const { User, PasswordResetToken } = require('../models')
const { sendMail, isEmailEnabled } = require('./mail.service')
const { revokeUserSessions } = require('./session.service')
const { badRequest } = require('../utils/httpError')

const TTL_MS = {
  reset: 10 * 60 * 1000, //       30 minutes for "forgot / reset password"
  invite: 72 * 60 * 60 * 1000, // 3 days for a brand-new account
}
const MIN_PASSWORD = 8
const MAX_PASSWORD = 72 // bcrypt ignores bytes after 72

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex')

const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function appUrl() {
  const url = process.env.APP_URL
  if (!url) throw new Error('APP_URL is not set — cannot build the reset link')
  return url.replace(/\/+$/, '')
}

function buildEmail({ user, link, purpose, minutes }) {
  const isInvite = purpose === 'invite'
  const appName = process.env.APP_NAME || 'the portal'
  const subject = isInvite ? `Set your password for ${appName}` : `Reset your password for ${appName}`
  const intro = isInvite
    ? `An account has been created for you on ${appName}.  Your login email is ${user.email}.`
    : `We received a request to reset the password for your account (${user.email}).`
  const action = isInvite ? 'Set password' : 'Reset password'
  const validity = minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`

  const text = [
    `Hello ${user.userName},`,
    '',
    intro,
    `Open this link to ${action.toLowerCase()} (valid for ${validity}, single use):`,
    link,
    '',
    "If you didn't expect this email, you can ignore it — your password won't change.",
  ].join('\n')

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#f4f4f5;padding:24px">
    <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden">
      <tr><td style="background:#0b3a5b;color:#fff;padding:18px 24px;font-size:18px;font-weight:bold">${escapeHtml(appName)}</td></tr>
      <tr><td style="padding:24px;color:#1f2937;font-size:14px;line-height:1.6">
        <p style="margin:0 0 12px">Hello ${escapeHtml(user.userName)},</p>
        <p style="margin:0 0 20px">${escapeHtml(intro)}</p>
        <p style="margin:0 0 24px;text-align:center">
          <a href="${escapeHtml(link)}" style="display:inline-block;background:#0b3a5b;color:#fff;text-decoration:none;padding:11px 26px;border-radius:6px;font-weight:bold">${action}</a>
        </p>
        <p style="margin:0 0 8px;color:#6b7280;font-size:12px">This link is valid for ${validity} and can be used once.</p>
        <p style="margin:0 0 8px;color:#6b7280;font-size:12px">If the button doesn't work, copy this link into your browser:<br>
          <span style="word-break:break-all;color:#0b3a5b">${escapeHtml(link)}</span></p>
        <p style="margin:16px 0 0;color:#6b7280;font-size:12px">If you didn't expect this email, ignore it — your password won't change.</p>
      </td></tr>
    </table>
  </div>`

  return { subject, text, html }
}

/**
 * Creates a single-use link and emails it.
 * Returns true if emailed, false if email is turned off on this server.
 * Any older unused link for the same user stops working.
 */
async function issuePasswordReset(user, { purpose = 'reset' } = {}) {
  const ttl = TTL_MS[purpose] ?? TTL_MS.reset

  await PasswordResetToken.update(
    { usedAt: new Date() },
    { where: { userId: user.id, usedAt: null } }
  )

  const token = crypto.randomBytes(32).toString('base64url')
  await PasswordResetToken.create({
    userId: user.id,
    tokenHash: hashToken(token),
    purpose,
    expiresAt: new Date(Date.now() + ttl),
  })

  const link = `${appUrl()}/reset-password?token=${token}`

  if (!isEmailEnabled()) {
    // Development convenience only — never print links in production
    if (process.env.NODE_ENV !== 'production') console.log(`[passwordReset] email off; link for ${user.loginId}: ${link}`)
    return false
  }

  const mail = buildEmail({ user, link, purpose, minutes: Math.round(ttl / 60000) })
  return sendMail({ to: user.email, ...mail })
}

/** Emails a new user their login email and starting password. Returns false if email is off. */
async function sendWelcomeEmail(user, password) {
  if (!isEmailEnabled()) return false

  const appName = process.env.APP_NAME || 'the portal'
  const loginUrl = `${appUrl()}/login`
  const orgLine = 'Andaman Lakshadweep Harbour Works · Ministry of Ports, Shipping & Waterways'
  const subject = `Your account on ${appName} has been created`

  const text = [
    `Hello ${user.userName},`,
    '',
    `Your account on ${appName} has been created successfully. Please find your login credentials below:`,
    '',
    `Login email: ${user.email}`,
    `Password: ${password}`,
    '',
    `Sign in here: ${loginUrl}`,
    '',
    'For security purposes, you are required to change this password when you first sign in.',
    '',
    'Warm regards,',
    orgLine,
  ].join('\n')

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#f4f4f5;padding:24px">
    <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden">
      <tr><td style="background:#0b3a5b;color:#fff;padding:18px 24px;font-size:18px;font-weight:bold">${escapeHtml(appName)}</td></tr>
      <tr><td style="padding:24px;color:#1f2937;font-size:14px;line-height:1.6">
        <p style="margin:0 0 12px">Hello ${escapeHtml(user.userName)},</p>
        <p style="margin:0 0 16px">Your account on ${escapeHtml(appName)} has been created successfully. Please find your login credentials below:</p>
        <table style="margin:0 0 20px;font-size:14px">
          <tr><td style="padding:4px 12px 4px 0;color:#6b7280">Login email</td><td><b>${escapeHtml(user.email)}</b></td></tr>
          <tr><td style="padding:4px 12px 4px 0;color:#6b7280">Password</td><td><b>${escapeHtml(password)}</b></td></tr>
        </table>
        <p style="margin:0 0 24px;text-align:center">
          <a href="${escapeHtml(loginUrl)}" style="display:inline-block;background:#0b3a5b;color:#fff;text-decoration:none;padding:11px 26px;border-radius:6px;font-weight:bold">Sign in</a>
        </p>
        <p style="margin:0 0 12px">For security purposes, you are required to change this password when you first sign in.</p>
        <p style="margin:0 0 20px">If you experience any difficulties or need technical assistance, please contact the support team at
          <a href="mailto:${escapeHtml(supportEmail)}" style="color:#0b3a5b">${escapeHtml(supportEmail)}</a>.</p>
        <p style="margin:0">Warm regards,<br>
          <span style="color:#6b7280;font-size:12px">${escapeHtml(orgLine)}</span></p>
      </td></tr>
    </table>
  </div>`

  return sendMail({ to: user.email, subject, text, html })
}

/** Finds a live (unused, unexpired) token and its active user, or null. */
async function findValidToken(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null
  const record = await PasswordResetToken.findOne({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { [Op.gt]: new Date() } },
  })
  if (!record) return null
  const user = await User.findByPk(record.userId)
  if (!user || !user.active) return null
  return { record, user }
}

/** What auth.controller.js uses: the live token record (has .userId, .update()), or null. */
async function findUsableResetToken(token) {
  const found = await findValidToken(token)
  return found ? found.record : null
}

function checkNewPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    throw badRequest(`Password must be at least ${MIN_PASSWORD} characters`)
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD) throw badRequest('Password is too long')
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw badRequest('Password must contain at least one letter and one number')
  }
}

async function notifyPasswordChanged(user) {
  try {
    const to = process.env.MAIL_TO?.trim()
    if (!to) {
      console.warn('[passwordReset] MAIL_TO is not set; confirmation email skipped')
      return
    }
    const appName = process.env.APP_NAME || 'the portal'
 
    const supportEmail = 'support@ntcpwc.iitm.ac.in'
    const text = [
      'Dear User,',
      '',
      'Welcome to the Alhw Portal!',
      '',
      'Your password has been successfully updated.',
      '',
      `Should you experience any difficulties or require technical assistance, please contact the support team at ${supportEmail}.`,
      '',
      'Warm regards,',
      '',
      'Andaman Lakshadweep Harbour Works · Ministry of Ports, Shipping & Waterways',
    ].join('\n')
 
    const html = `
      <p>Dear User,</p>
      <p>Welcome to the Alhw Portal!</p>
      <p>Your password has been successfully updated.</p>
      <p>Should you experience any difficulties or require technical assistance, please contact the support team at <a href="mailto:${supportEmail}">${supportEmail}</a>.</p>
      <p>Warm regards,</p>
      <p>Andaman Lakshadweep Harbour Works · Ministry of Ports, Shipping &amp; Waterways</p>`
 
    await sendMail({
      to,
      subject: `Password updated successfully - ${appName}`,
      text,
      html,
    })
  } catch (err) {
    console.error('[passwordReset] could not send confirmation email:', err.message)
  }
}

/** Uses the token once, sets the new password and signs the user out everywhere. */
async function resetPassword(token, newPassword) {
  checkNewPassword(newPassword)
  const found = await findValidToken(token)
  if (!found) throw badRequest('This link is invalid or has expired. Ask the administrator for a new one.')

  const { record, user } = found
  await PasswordResetToken.sequelize.transaction(async (transaction) => {
    // Mark used only if still unused — stops two tabs using the same link
    const [count] = await PasswordResetToken.update(
      { usedAt: new Date() },
      { where: { id: record.id, usedAt: null }, transaction }
    )
    if (count === 0) throw badRequest('This link has already been used.')
    // Relies on the User model's beforeCreate/beforeUpdate hook hashing `password`
    await user.update({ password: newPassword }, { transaction })
  })

  await revokeUserSessions(user.id, 'password_reset')
  notifyPasswordChanged(user) // not awaited, so a slow mail server doesn't delay the response
  return user
}

module.exports = { issuePasswordReset, findValidToken, findUsableResetToken, resetPassword, notifyPasswordChanged,sendWelcomeEmail  }