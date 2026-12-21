const crypto = require('crypto')
const { User } = require('../models')
const { ROLES } = require('../constants/roles')
const { issuePasswordReset ,sendWelcomeEmail } = require('../services/passwordReset.service')
const { revokeUserSessions } = require('../services/session.service')
const { checkMasterValues, activeRoleNames } = require('../services/master.service')
const { badRequest, conflict, notFound } = require('../utils/httpError')
const { pick, requireString, parseId, checkPhone } = require('../utils/validate')

const EDITABLE = ['title', 'userName', 'designation', 'email', 'phone', 'role']

// Checks a new role and title against their master tables. user: the row being
// changed, which may keep a value that has since been switched off.
async function checkChoices({ role, title }, user) {
  if (role !== undefined && role !== user?.role) {
    const roles = await activeRoleNames()
    if (!roles.includes(role)) throw badRequest(`Role must be one of: ${roles.join(', ')}`)
  }
  if (title !== user?.title) await checkMasterValues([[title, 'titles', 'Title']])
}

async function ensureEmailFree(email, exceptId) {
  const existing = await User.findOne({ where: { email: email.trim().toLowerCase() } })
  if (existing && existing.id !== exceptId) throw conflict('A user with this email already exists')
}

async function findUser(id) {
  const user = await User.findByPk(parseId(id, 'user id'))
  if (!user) throw notFound('User not found')
  return user
}

// A Super Admin cannot demote or deactivate themselves, so the portal always
// keeps at least one
function guardSelf(req, user, { role, active }) {
  if (user.id !== req.user.id) return
  if (role !== undefined && role !== ROLES.SUPER_ADMIN) throw badRequest('You cannot change your own role')
  if (active === false) throw badRequest('You cannot deactivate your own account')
}

exports.listUsers = async (req, res) => {
  const users = await User.findAll({ order: [['id', 'ASC']] })
  res.json(users.map((u) => u.toPublic()))
}

// New accounts get an unguessable random password and an emailed link to set
// their own; nobody (the Super Admin included) ever knows it.
exports.createUser = async (req, res) => {
  const defaultPassword = process.env.DEFAULT_USER_PASSWORD
  if (!defaultPassword) throw new Error('DEFAULT_USER_PASSWORD is not set')

  const data = pick(req.body, EDITABLE)
  requireString(data.userName, 'Name')
  requireString(data.email, 'Email')
  requireString(data.role, 'Role')
  await checkChoices(data)
  checkPhone(data.phone)
  await ensureEmailFree(data.email)

  let user
  try {
    user = await User.create({
      ...data,
      password: defaultPassword,   // hashed by the User model hook
      mustChangePassword: true,
      active: true,
    })
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') throw conflict('A user with this email already exists')
    throw err
  }

  let emailSent = false
  try {
    emailSent = await sendWelcomeEmail(user, defaultPassword)
  } catch (err) {
    console.error('[users] could not send the welcome email:', err.message)
  }

  res.status(201).json({ ...user.toPublic(), emailSent })
}

exports.updateUser = async (req, res) => {
  const user = await findUser(req.params.id)
  const changes = pick(req.body, EDITABLE)
  if (changes.userName !== undefined) requireString(changes.userName, 'Name')
  if (changes.email !== undefined) {
    requireString(changes.email, 'Email')
    await ensureEmailFree(changes.email, user.id)
  }
  await checkChoices(changes, user)
  checkPhone(changes.phone)
  guardSelf(req, user, changes)

  const roleChanged = changes.role !== undefined && changes.role !== user.role
  await user.update(changes)
  // A new role must not keep working under the old one's open sessions
  if (roleChanged) await revokeUserSessions(user.id, 'role_changed')

  res.json(user.toPublic())
}

exports.setUserStatus = async (req, res) => {
  const { active } = req.body ?? {}
  if (typeof active !== 'boolean') throw badRequest('active must be true or false')

  const user = await findUser(req.params.id)
  guardSelf(req, user, { active })

  await user.update({ active })
  if (!active) await revokeUserSessions(user.id, 'deactivated')

  res.json(user.toPublic())
}

exports.sendResetLink = async (req, res) => {
  const user = await findUser(req.params.id)
  if (!user.active) throw badRequest('Activate the account before sending a reset link')
  const sent = await issuePasswordReset(user)
  await user.update({ passwordLastResetBy: req.user.id })
  res.json({
    sent,
    message: sent
      ? `A password reset link has been emailed to ${user.email}.`
      : 'A reset link was created, but email is turned off on this server, so nothing was sent.',
  })
}
