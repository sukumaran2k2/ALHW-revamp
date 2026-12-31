// Brings an existing database up to the current models before sync() runs.
// sync() creates missing tables but never changes existing ones, so this adds
// new columns, drops removed ones and replaces the old two-role rule. Every step checks first and
// is safe to run on every start.
const { ROLES } = require('../constants/roles')
// const { seedStages } = require('./lookups')

const LEGACY_ROLE = 'Site Officer'

// Tables renamed to the Sagarmanthan naming (tbl_ for transaction tables,
// singular). An old table is renamed when the new one does not exist yet, and
// its indexes named <old table>_... become <new table>_...
const RENAMED_TABLES = [
  ['users', 'tbl_user'],
  ['user_sessions', 'tbl_user_session'],
  ['password_reset_tokens', 'tbl_password_reset_token'],
  ['projects', 'tbl_project'],
  ['project_drop_requests', 'tbl_project_drop_request'],
  ['project_cost_revisions', 'tbl_project_cost_revision'],
  ['project_substages', 'tbl_project_substage'],
  ['project_activities', 'tbl_project_activity'],
  ['project_expenditures', 'tbl_project_expenditure'],
  ['project_files', 'tbl_project_file'],
]

const quoteMssql = (name) => `[${name.replace(/]/g, ']]')}]`
const quotePg = (name) => `"${name.replace(/"/g, '""')}"`

async function renameTables(sequelize, qi) {
  const mssql = sequelize.getDialect() === 'mssql'
  for (const [from, to] of RENAMED_TABLES) {
    if (!(await tableExists(qi, from)) || (await tableExists(qi, to))) continue
    await qi.renameTable(from, to)
    console.log(`[db] renamed table ${from} to ${to}`)

    for (const { name } of await qi.showIndex(to)) {
      if (!name?.startsWith(`${from}_`)) continue
      const renamed = `${to}_${name.slice(from.length + 1)}`
      if (mssql) {
        await sequelize.query(`EXEC sp_rename :old, :renamed, N'INDEX'`, {
          replacements: { old: `${quoteMssql(to)}.${quoteMssql(name)}`, renamed },
        })
      } else {
        await sequelize.query(`ALTER INDEX ${quotePg(name)} RENAME TO ${quotePg(renamed)}`)
      }
      console.log(`[db] renamed index ${name} to ${renamed}`)
    }
  }
}

// Columns renamed to the master table spec's names: [table, old, new]. Runs
// before addMissingColumns, which would otherwise add the new name as a second column.
const RENAMED_COLUMNS = [
  ['tbl_user', 'id', 'user_id'],
  ['tbl_project_milestone', 'id', 'milestone_id'],
  ['tbl_project_milestone_stage', 'id', 'milestone_sub_stage_id'],
]

async function renameColumns(qi) {
  for (const [table, from, to] of RENAMED_COLUMNS) {
    if (!(await tableExists(qi, table))) continue
    const existing = await qi.describeTable(table)
    if (!existing[from] || existing[to]) continue
    await qi.renameColumn(table, from, to)
    console.log(`[db] renamed column ${table}.${from} to ${to}`)
  }
}

async function tableExists(qi, table) {
  try {
    await qi.describeTable(table)
    return true
  } catch {
    return false
  }
}

// The user table's role column used to be an ENUM('Nodal Officer', 'Site Officer'):
// a CHECK constraint on SQL Server, an enum type on Postgres. Both would
// reject the new roles.
async function dropRoleEnum(sequelize) {
  if (sequelize.getDialect() === 'mssql') {
    const [constraints] = await sequelize.query(`
      SELECT cc.name FROM sys.check_constraints cc
      JOIN sys.columns c ON c.object_id = cc.parent_object_id AND c.column_id = cc.parent_column_id
      WHERE cc.parent_object_id = OBJECT_ID('tbl_user') AND c.name = 'role'`)
    for (const { name } of constraints) {
      await sequelize.query(`ALTER TABLE [tbl_user] DROP CONSTRAINT [${name.replace(/]/g, ']]')}]`)
      console.log(`[db] dropped old role constraint ${name}`)
    }
  } else {
    const [[column]] = await sequelize.query(
      `SELECT data_type FROM information_schema.columns WHERE table_name = 'tbl_user' AND column_name = 'role'`
    )
    if (column?.data_type === 'USER-DEFINED') {
      await sequelize.query(`ALTER TABLE "tbl_user" ALTER COLUMN "role" DROP DEFAULT`)
      await sequelize.query(`ALTER TABLE "tbl_user" ALTER COLUMN "role" TYPE VARCHAR(30) USING "role"::text`)
      await sequelize.query(`ALTER TABLE "tbl_user" ALTER COLUMN "role" SET DEFAULT '${ROLES.NODAL_OFFICER}'`)
      await sequelize.query(`DROP TYPE IF EXISTS "enum_users_role"`)
      console.log('[db] converted tbl_user.role from enum to text')
    }
  }
}

// Left over from an earlier way of revising sub-stage dates: its history table
// (old and new name) and the revised date columns of tbl_project_substage.
// Revisions are now kept in tbl_project_date_revision.
// Users sign in with their email, so tbl_user.login_id is dropped too, and
// projects no longer record the number of tender calls.
// const REMOVED_TABLES = ['tbl_project_substage_revision', 'project_substage_revisions']
const REMOVED_TABLES = [
  'tbl_project_substage_revision', 'project_substage_revisions', 
  'tbl_project_activity', 'project_activities',
]

const REMOVED_COLUMNS = [
  ['mmt_project_stage', ['stage_key', 'step_label', 'step_hint']],
  ['tbl_project_substage', ['revised_start', 'revised_end']],
  ['tbl_user', ['login_id']],
  // ['tbl_project', ['tender_calls']],
  ['tbl_project', ['tender_calls']],
]


// SQL Server refuses to drop a column that a unique constraint, index or
// default still uses: drop those first. (Postgres drops them with the column.)
async function dropColumnDependencies(sequelize, table, column, transaction) {
  if (sequelize.getDialect() !== 'mssql') return
  const [indexes] = await sequelize.query(
    `SELECT DISTINCT i.name, i.is_unique_constraint, i.is_primary_key FROM sys.indexes i
     JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
     WHERE i.object_id = OBJECT_ID(:table) AND COL_NAME(ic.object_id, ic.column_id) = :column`,
    { replacements: { table, column }, transaction }
  )
  for (const { name, is_unique_constraint: isConstraint, is_primary_key: isKey } of indexes) {
    if (isKey) throw new Error(`Cannot drop ${table}.${column}: it is part of the primary key`)
    await sequelize.query(
      isConstraint
        ? `ALTER TABLE ${quoteMssql(table)} DROP CONSTRAINT ${quoteMssql(name)}`
        : `DROP INDEX ${quoteMssql(name)} ON ${quoteMssql(table)}`,
      { transaction }
    )
  }
  const [defaults] = await sequelize.query(
    `SELECT dc.name FROM sys.default_constraints dc
     JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
     WHERE dc.parent_object_id = OBJECT_ID(:table) AND c.name = :column`,
    { replacements: { table, column }, transaction }
  )
  for (const { name } of defaults) {
    await sequelize.query(`ALTER TABLE ${quoteMssql(table)} DROP CONSTRAINT ${quoteMssql(name)}`, { transaction })
  }
}

async function dropTableIfEmpty(sequelize, qi, table) {
  const quote = sequelize.getDialect() === 'mssql' ? quoteMssql : quotePg
  const [[{ total }]] = await sequelize.query(`SELECT COUNT(*) AS total FROM ${quote(table)}`)
  if (Number(total) > 0) {
    console.warn(`[db] kept table ${table}: it has ${total} row(s)`)
    return
  }
  await qi.dropTable(table)
  console.log(`[db] dropped table ${table}`)
}

async function dropRemovedSchema(qi) {
  for (const table of REMOVED_TABLES) {
    if (!(await tableExists(qi, table))) continue
    await dropTableIfEmpty(qi.sequelize, qi, table)
  }
  for (const [table, columns] of REMOVED_COLUMNS) {
    if (!(await tableExists(qi, table))) continue
    const existing = await qi.describeTable(table)
    for (const column of columns) {
      if (!existing[column]) continue
      await dropColumnDependencies(qi.sequelize, table, column)
      await qi.removeColumn(table, column)
      console.log(`[db] dropped column ${table}.${column}`)
    }
  }
}

// mmt_project_substage was replaced by mmt_project_sub_stage (same ids 1-4).
// Tables whose substage_id still points at the old table are pointed at the new
// one, then the old table is dropped.
const OLD_SUBSTAGE_TABLE = 'mmt_project_substage'
const SUBSTAGE_FKS = [
  ['tbl_project_substage', 'FK_tbl_project_substage_substage'],
  ['tbl_project_date_revision', 'FK_tbl_project_date_revision_substage'],
  ['tbl_project_file', 'FK_tbl_project_file_substage'],
]

async function foreignKeysTo(sequelize, table) {
  const mssql = sequelize.getDialect() === 'mssql'
  const [rows] = await sequelize.query(
    mssql
      ? `SELECT OBJECT_NAME(parent_object_id) AS tbl, name FROM sys.foreign_keys WHERE referenced_object_id = OBJECT_ID(:table)`
      : `SELECT conrelid::regclass::text AS tbl, conname AS name FROM pg_constraint WHERE contype = 'f' AND confrelid = to_regclass(:table)`,
    { replacements: { table } }
  )
  return rows
}

async function retireOldSubstageTable(sequelize, qi) {
  if (!(await tableExists(qi, OLD_SUBSTAGE_TABLE))) return
  if (!(await tableExists(qi, 'mmt_project_sub_stage'))) return

  for (const { tbl, name } of await foreignKeysTo(sequelize, OLD_SUBSTAGE_TABLE)) {
    await qi.removeConstraint(tbl, name)
    console.log(`[db] dropped foreign key ${tbl}.${name} to ${OLD_SUBSTAGE_TABLE}`)
  }
  await dropTableIfEmpty(sequelize, qi, OLD_SUBSTAGE_TABLE)

  const pointing = new Set((await foreignKeysTo(sequelize, 'mmt_project_sub_stage')).map((r) => r.tbl))
  for (const [table, name] of SUBSTAGE_FKS) {
    if (pointing.has(table) || !(await tableExists(qi, table))) continue
    if (!(await qi.describeTable(table)).substage_id) continue
    try {
      await qi.addConstraint(table, {
        type: 'foreign key',
        name,
        fields: ['substage_id'],
        references: { table: 'mmt_project_sub_stage', field: 'sub_stage_id' },
      })
      console.log(`[db] ${table}.substage_id now references mmt_project_sub_stage`)
    } catch (err) {
      // A row whose sub-stage is not in mmt_project_sub_stage: leave the key off, keep starting
      console.warn(`[db] could not add ${name}: ${err.message}`)
    }
  }
}

// Indexes replaced by another one in the models: [table, index]
const REMOVED_INDEXES = [
  // Expenditure is entered per month now, so several rows per quarter
  ['tbl_project_expenditure', 'tbl_project_expenditure_project_year_quarter'],
]

async function dropRemovedIndexes(qi) {
  for (const [table, index] of REMOVED_INDEXES) {
    if (!(await tableExists(qi, table))) continue
    if (!(await qi.showIndex(table)).some((i) => i.name === index)) continue
    await qi.removeIndex(table, index)
    console.log(`[db] dropped index ${index}`)
  }
}

// SQL Server: date-time columns used to be DATETIMEOFFSET (UTC). They are now
// DATETIME holding Indian time, as in the other portals: each value is moved to
// +05:30 first, then the offset is dropped. A default is put back as GETDATE().
async function convertToDatetime(sequelize) {
  if (sequelize.getDialect() !== 'mssql') return
  const offset = sequelize.options.timezone
  const [columns] = await sequelize.query(
    `SELECT c.TABLE_NAME AS tbl, c.COLUMN_NAME AS col, c.IS_NULLABLE AS nullable
     FROM INFORMATION_SCHEMA.COLUMNS c
     JOIN sys.tables t ON t.name = c.TABLE_NAME AND SCHEMA_NAME(t.schema_id) = c.TABLE_SCHEMA
     WHERE c.TABLE_SCHEMA = 'dbo' AND c.DATA_TYPE = 'datetimeoffset'
     ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`
  )
  for (const { tbl, col, nullable } of columns) {
    const table = quoteMssql(tbl)
    const column = quoteMssql(col)
    const [[{ indexed }]] = await sequelize.query(
      `SELECT COUNT(*) AS indexed FROM sys.index_columns
       WHERE object_id = OBJECT_ID(:tbl) AND COL_NAME(object_id, column_id) = :col`,
      { replacements: { tbl, col } }
    )
    if (indexed) {
      console.warn(`[db] ${tbl}.${col} is part of an index: left as DATETIMEOFFSET`)
      continue
    }

    await sequelize.transaction(async (transaction) => {
      const [defaults] = await sequelize.query(
        `SELECT name FROM sys.default_constraints
         WHERE parent_object_id = OBJECT_ID(:tbl) AND COL_NAME(parent_object_id, parent_column_id) = :col`,
        { replacements: { tbl, col }, transaction }
      )
      for (const { name } of defaults) {
        await sequelize.query(`ALTER TABLE ${table} DROP CONSTRAINT ${quoteMssql(name)}`, { transaction })
      }
      await sequelize.query(`UPDATE ${table} SET ${column} = SWITCHOFFSET(${column}, :offset) WHERE ${column} IS NOT NULL`, {
        replacements: { offset },
        transaction,
      })
      await sequelize.query(`ALTER TABLE ${table} ALTER COLUMN ${column} DATETIME ${nullable === 'YES' ? 'NULL' : 'NOT NULL'}`, {
        transaction,
      })
      if (defaults.length) {
        await sequelize.query(
          `ALTER TABLE ${table} ADD CONSTRAINT ${quoteMssql(`DF_${tbl}_${col}`)} DEFAULT (GETDATE()) FOR ${column}`,
          { transaction }
        )
      }
    })
    console.log(`[db] ${tbl}.${col}: DATETIMEOFFSET to DATETIME (${offset})`)
  }
}

// tbl_project.status used to be text ('Active' | 'Dropped'). It is now a number:
// 1 = active, 0 = dropped (PROJECT_STATUS). Any other text stops the start, with
// the column left as it was.
async function convertProjectStatus(sequelize, qi) {
  const table = 'tbl_project'
  if (!(await tableExists(qi, table))) return
  const column = (await qi.describeTable(table)).status
  if (!column || !/CHAR|TEXT/i.test(column.type)) return

  const mssql = sequelize.getDialect() === 'mssql'
  await sequelize.transaction(async (transaction) => {
    const [unknown] = await sequelize.query(
      `SELECT DISTINCT status FROM tbl_project WHERE status IS NULL OR LOWER(status) NOT IN ('active', 'dropped', '1', '0')`,
      { transaction }
    )
    if (unknown.length) {
      throw new Error(`tbl_project.status has values that are neither Active nor Dropped: ${unknown.map((r) => r.status).join(', ')}`)
    }
    if (mssql) {
      await dropColumnDependencies(sequelize, table, 'status', transaction)
      await sequelize.query(
        `UPDATE tbl_project SET status = CASE WHEN LOWER(status) IN ('dropped', '0') THEN '0' ELSE '1' END`,
        { transaction }
      )
      await sequelize.query(`ALTER TABLE tbl_project ALTER COLUMN status TINYINT NOT NULL`, { transaction })
      await sequelize.query(`ALTER TABLE tbl_project ADD CONSTRAINT DF_tbl_project_status DEFAULT (1) FOR status`, { transaction })
    } else {
      await sequelize.query(`ALTER TABLE tbl_project ALTER COLUMN status DROP DEFAULT`, { transaction })
      await sequelize.query(
        `ALTER TABLE tbl_project ALTER COLUMN status TYPE SMALLINT
           USING CASE WHEN LOWER(status) IN ('dropped', '0') THEN 0 ELSE 1 END`,
        { transaction }
      )
      await sequelize.query(`ALTER TABLE tbl_project ALTER COLUMN status SET DEFAULT 1`, { transaction })
    }
  })
  console.log('[db] tbl_project.status: text to number (1 = active, 0 = dropped)')
}

// Adds any model attribute that the existing table lacks
async function addMissingColumns(qi, model) {
  const table = model.getTableName()
  if (!(await tableExists(qi, table))) return
  const existing = await qi.describeTable(table)

  for (const attribute of Object.values(model.getAttributes())) {
    const column = attribute.field || attribute.fieldName
    if (existing[column]) continue
    const { type, allowNull, defaultValue } = attribute
    await qi.addColumn(table, column, { type, allowNull: allowNull !== false, defaultValue })
    console.log(`[db] added column ${table}.${column}`)
  }
}

// These tables used to hold the sub-stage's key as text (substage); they now
// hold the id of its mmt_project_sub_stage row: [table, every row has one].
const SUBSTAGE_TABLES = [
  ['tbl_project_substage', true],
  ['tbl_project_file', false],
]

// Each table changes completely or not at all: a key with no master row stops
// the start, with that table left as it was.
async function migrateSubstageIds(sequelize, qi, { MmtProjectStage, MmtProjectSubstage }) {
  const { type } = MmtProjectSubstage.getAttributes().id
  for (const [table, required] of SUBSTAGE_TABLES) {
    if (!(await tableExists(qi, table))) continue
    const existing = await qi.describeTable(table)
    if (!existing.substage) continue

    await MmtProjectStage.sync()
    await addMissingColumns(qi, MmtProjectStage)
    await MmtProjectSubstage.sync()
    await seedStages()

    await sequelize.transaction(async (transaction) => {
      if (!existing.substage_id) await qi.addColumn(table, 'substage_id', { type, allowNull: true }, { transaction })
      await sequelize.query(
        `UPDATE ${table} SET substage_id =
           (SELECT m.substage_id FROM mmt_project_sub_stage m WHERE m.substage_key = ${table}.substage)`,
        { transaction }
      )
      const [unknown] = await sequelize.query(
        `SELECT DISTINCT substage FROM ${table} WHERE substage IS NOT NULL AND substage_id IS NULL`,
        { transaction }
      )
      if (unknown.length) {
        throw new Error(`${table} has sub-stages that are not in mmt_project_sub_stage: ${unknown.map((r) => r.substage).join(', ')}`)
      }
      if (required) await qi.changeColumn(table, 'substage_id', { type, allowNull: false }, { transaction })
      await dropColumnDependencies(sequelize, table, 'substage', transaction)
      await qi.removeColumn(table, 'substage', { transaction })
      await qi.addConstraint(table, {
        type: 'foreign key',
        name: `FK_${table}_substage`,
        fields: ['substage_id'],
        references: { table: 'mmt_project_sub_stage', field: 'substage_id' },
        transaction,
      })
    })
    console.log(`[db] ${table}: replaced substage (text) with substage_id`)
  }
}
async function copyOldStage(sequelize, qi) {
  if (!(await tableExists(qi, 'tbl_project'))) return
  if (!(await qi.describeTable('tbl_project')).stage) return

  const match = 'LOWER(TRIM(m.stage_name)) = LOWER(TRIM(tbl_project.stage))'
  await sequelize.query(
    `UPDATE tbl_project
     SET current_stage_id = (SELECT m.stage_id FROM mmt_project_stage m WHERE ${match})
     WHERE (current_stage_id IS NULL OR current_stage_id = 1)
       AND EXISTS (SELECT 1 FROM mmt_project_stage m WHERE ${match})`
  )

  const [unknown] = await sequelize.query(
    `SELECT DISTINCT stage FROM tbl_project
     WHERE stage IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM mmt_project_stage m WHERE ${match})`
  )
  if (unknown.length) {
    console.warn(`[db] stages not copied: ${unknown.map((r) => r.stage).join(', ')}`)
  }
}
async function upgradeDatabase(sequelize, models) {
  const qi = sequelize.getQueryInterface()
  await renameTables(sequelize, qi)
  await renameColumns(qi)
  await dropRemovedSchema(qi)
  await retireOldSubstageTable(sequelize, qi)
  await dropRemovedIndexes(qi)
  await convertToDatetime(sequelize)
  await convertProjectStatus(sequelize, qi)

  if (await tableExists(qi, 'tbl_user')) {
    await dropRoleEnum(sequelize)
    const [, meta] = await sequelize.query(`UPDATE tbl_user SET role = :role WHERE role = :legacy`, {
      replacements: { role: ROLES.NODAL_OFFICER, legacy: LEGACY_ROLE },
    })
    const changed = typeof meta === 'number' ? meta : meta?.rowCount
    if (changed) console.log(`[db] moved ${changed} '${LEGACY_ROLE}' user(s) to '${ROLES.NODAL_OFFICER}'`)
  }

  // Before addMissingColumns, which cannot add a required column to a table with rows
  // await migrateSubstageIds(sequelize, qi, models)

  for (const model of Object.values(models)) {
    if (typeof model?.getTableName === 'function') await addMissingColumns(qi, model)
  }
await copyOldStage(sequelize, qi)
}

module.exports = { upgradeDatabase }
