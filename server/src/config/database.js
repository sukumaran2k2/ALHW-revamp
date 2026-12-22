const { Sequelize, DataTypes } = require('sequelize')
const moment = require('moment')
require('dotenv').config()

// DB_DIALECT=mssql for SQL Server; defaults to postgres (Railway).
const dialect = process.env.DB_DIALECT === 'mssql' ? 'mssql' : 'postgres'

// SQL Server: date-time columns are DATETIME holding Indian time, as in the other
// portals (GETDATE() on the server). DATETIME has no time zone, so the app reads
// and writes them in this zone wherever it runs (the Docker container is in UTC).
const DB_TIME_ZONE = process.env.DB_TIME_ZONE || 'Asia/Kolkata'
const DB_UTC_OFFSET = process.env.DB_UTC_OFFSET || '+05:30'

if (dialect === 'mssql') {
  // The driver reads DATETIME values in the process's time zone
  process.env.TZ = DB_TIME_ZONE

  // Sequelize maps DATE to DATETIMEOFFSET on SQL Server: use DATETIME, written
  // without an offset (DATETIME cannot store one)
  DataTypes.mssql.DATE.prototype.toSql = () => 'DATETIME'
  DataTypes.mssql.DATE.prototype._stringify = function stringifyDateTime(date, options) {
    const value = moment.isMoment(date) ? date : this._applyTimezone(date, options)
    return value.format('YYYY-MM-DD HH:mm:ss.SSS')
  }
}

const dialectOptions =
  dialect === 'mssql'
    ? {
        options: {
          encrypt: true,
          trustServerCertificate: process.env.DB_TRUST_SERVER_CERT === 'true',
          // Read DATETIME as local (Indian) time, not UTC
          useUTC: false,
        },
      }
    : process.env.DB_SSL === 'true'
      ? { ssl: { require: true, rejectUnauthorized: false } }
      : {}

const common = {
  dialect,
  dialectOptions,
  logging: false,
  ...(dialect === 'mssql' && { timezone: DB_UTC_OFFSET }),
}

const sequelize = process.env.DATABASE_URL
  ? new Sequelize(process.env.DATABASE_URL, common)
  : new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASSWORD, {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || (dialect === 'mssql' ? 1433 : 5432),
      ...common,
    })

module.exports = sequelize
