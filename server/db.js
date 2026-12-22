const fs = require('fs');
const path = require('path');

const WELCOME_MSG = {
  id: 'sys_welcome',
  type: 'system',
  senderId: null,
  senderName: null,
  senderAvatar: null,
  text: 'أهلاً بك في غرفة المحادثة العالمية! التزم بالاحترام المتبادل وشارك أصدقاءك اللعب.',
  ts: Date.now()
};

function createSqliteAdapter() {
  const { DatabaseSync } = require('node:sqlite');
  const dbPath = process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'xo-arena.sqlite');
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS global_messages (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      sender_id TEXT,
      sender_name TEXT,
      sender_avatar TEXT,
      text TEXT NOT NULL,
      ts INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS banned_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      reason TEXT NOT NULL,
      banned_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      message_text TEXT NOT NULL,
      reported_user_id TEXT,
      reported_user_name TEXT,
      reporter_id TEXT,
      reporter_name TEXT,
      reason TEXT NOT NULL,
      ts INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'open'
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stats (
      key TEXT PRIMARY KEY,
      value INTEGER NOT NULL DEFAULT 0
    );
  `);

  const msgCount = db.prepare('SELECT COUNT(*) AS cnt FROM global_messages').get().cnt;
  if (msgCount === 0) {
    db.prepare(`
      INSERT INTO global_messages (id, type, sender_id, sender_name, sender_avatar, text, ts)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(WELCOME_MSG.id, WELCOME_MSG.type, null, null, null, WELCOME_MSG.text, WELCOME_MSG.ts);
  }

  for (const k of ['totalMatches', 'totalMessages', 'totalRoomsCreated']) {
    db.prepare('INSERT OR IGNORE INTO stats (key, value) VALUES (?, 0)').run(k);
  }
  db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run('announcement', '');
  db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run('maintenanceMode', 'false');

  function mapMsg(r) {
    return r.type === 'system'
      ? { id: r.id, type: 'system', text: r.text, ts: Number(r.ts) }
      : {
          id: r.id,
          type: 'user',
          senderId: r.sender_id,
          senderName: r.sender_name,
          senderAvatar: r.sender_avatar,
          text: r.text,
          ts: Number(r.ts)
        };
  }

  function mapReport(r) {
    return {
      id: r.id,
      messageId: r.message_id,
      messageText: r.message_text,
      reportedUserId: r.reported_user_id,
      reportedUserName: r.reported_user_name,
      reporterId: r.reporter_id,
      reporterName: r.reporter_name,
      reason: r.reason,
      ts: Number(r.ts),
      status: r.status
    };
  }

  return {
    driver: 'sqlite',
    location: dbPath,

    async getGlobalMessages(limit = 80) {
      const rows = db.prepare('SELECT * FROM global_messages ORDER BY ts DESC LIMIT ?').all(limit);
      return rows.reverse().map(mapMsg);
    },

    async findGlobalMessage(id) {
      const row = db.prepare('SELECT * FROM global_messages WHERE id = ?').get(id);
      return row ? mapMsg(row) : null;
    },

    async addGlobalMessage(msg) {
      db.prepare(`
        INSERT INTO global_messages (id, type, sender_id, sender_name, sender_avatar, text, ts)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        msg.id,
        msg.type,
        msg.senderId || null,
        msg.senderName || null,
        msg.senderAvatar || null,
        msg.text,
        msg.ts
      );
      // Keep the latest 500 messages to bound disk usage cleanly
      db.exec(`
        DELETE FROM global_messages
        WHERE id NOT IN (SELECT id FROM global_messages ORDER BY ts DESC LIMIT 500)
      `);
    },

    async deleteGlobalMessage(id) {
      const info = db.prepare('DELETE FROM global_messages WHERE id = ?').run(id);
      return info.changes > 0;
    },

    async clearGlobalMessages(systemMsg) {
      db.exec('DELETE FROM global_messages');
      await this.addGlobalMessage(systemMsg);
    },

    async getBannedUsers() {
      const rows = db.prepare('SELECT * FROM banned_users ORDER BY banned_at DESC').all();
      return rows.map((r) => ({ id: r.id, name: r.name, reason: r.reason, bannedAt: Number(r.banned_at) }));
    },

    async isBanned(userId) {
      const row = db.prepare('SELECT 1 AS ok FROM banned_users WHERE id = ?').get(userId);
      return Boolean(row);
    },

    async banUser({ id, name, reason, bannedAt }) {
      db.prepare(`
        INSERT INTO banned_users (id, name, reason, banned_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, reason = excluded.reason, banned_at = excluded.banned_at
      `).run(id, name, reason, bannedAt);
    },

    async unbanUser(userId) {
      db.prepare('DELETE FROM banned_users WHERE id = ?').run(userId);
    },

    async getReports(limit = 100) {
      const rows = db.prepare('SELECT * FROM reports ORDER BY ts DESC LIMIT ?').all(limit);
      return rows.map(mapReport);
    },

    async getOpenReportsCount() {
      return Number(db.prepare("SELECT COUNT(*) AS cnt FROM reports WHERE status = 'open'").get().cnt);
    },

    async addReport(rep) {
      db.prepare(`
        INSERT INTO reports (id, message_id, message_text, reported_user_id, reported_user_name, reporter_id, reporter_name, reason, ts, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rep.id, rep.messageId, rep.messageText, rep.reportedUserId, rep.reportedUserName,
        rep.reporterId, rep.reporterName, rep.reason, rep.ts, rep.status || 'open'
      );
    },

    async resolveReport(id) {
      db.prepare("UPDATE reports SET status = 'resolved' WHERE id = ?").run(id);
    },

    async getSettings() {
      const rows = db.prepare('SELECT key, value FROM settings').all();
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      return {
        announcement: map.announcement || '',
        maintenanceMode: map.maintenanceMode === 'true'
      };
    },

    async setSetting(key, value) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(key, String(value));
    },

    async getStats() {
      const rows = db.prepare('SELECT key, value FROM stats').all();
      const map = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
      return {
        totalMatches: map.totalMatches || 0,
        totalMessages: map.totalMessages || 0,
        totalRoomsCreated: map.totalRoomsCreated || 0
      };
    },

    async incStat(key, delta = 1) {
      db.prepare(`
        INSERT INTO stats (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = value + excluded.value
      `).run(key, delta);
    },

    async close() {
      db.close();
    }
  };
}

async function createPostgresAdapter(connectionString) {
  const { Pool } = require('pg');
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  const disableSsl = /sslmode=disable/.test(connectionString);
  const pool = new Pool({
    connectionString,
    ssl: !isLocal && !disableSsl ? { rejectUnauthorized: false } : false
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS global_messages (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      sender_id TEXT,
      sender_name TEXT,
      sender_avatar TEXT,
      text TEXT NOT NULL,
      ts BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS banned_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      reason TEXT NOT NULL,
      banned_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      message_text TEXT NOT NULL,
      reported_user_id TEXT,
      reported_user_name TEXT,
      reporter_id TEXT,
      reporter_name TEXT,
      reason TEXT NOT NULL,
      ts BIGINT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open'
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stats (
      key TEXT PRIMARY KEY,
      value BIGINT NOT NULL DEFAULT 0
    );
  `);

  const msgCount = Number((await pool.query('SELECT COUNT(*) AS cnt FROM global_messages')).rows[0].cnt);
  if (msgCount === 0) {
    await pool.query(
      'INSERT INTO global_messages (id, type, sender_id, sender_name, sender_avatar, text, ts) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [WELCOME_MSG.id, WELCOME_MSG.type, null, null, null, WELCOME_MSG.text, WELCOME_MSG.ts]
    );
  }

  for (const k of ['totalMatches', 'totalMessages', 'totalRoomsCreated']) {
    await pool.query('INSERT INTO stats (key, value) VALUES ($1, 0) ON CONFLICT (key) DO NOTHING', [k]);
  }
  await pool.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', ['announcement', '']);
  await pool.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', ['maintenanceMode', 'false']);

  function mapMsg(r) {
    return r.type === 'system'
      ? { id: r.id, type: 'system', text: r.text, ts: Number(r.ts) }
      : {
          id: r.id,
          type: 'user',
          senderId: r.sender_id,
          senderName: r.sender_name,
          senderAvatar: r.sender_avatar,
          text: r.text,
          ts: Number(r.ts)
        };
  }

  function mapReport(r) {
    return {
      id: r.id,
      messageId: r.message_id,
      messageText: r.message_text,
      reportedUserId: r.reported_user_id,
      reportedUserName: r.reported_user_name,
      reporterId: r.reporter_id,
      reporterName: r.reporter_name,
      reason: r.reason,
      ts: Number(r.ts),
      status: r.status
    };
  }

  return {
    driver: 'postgres',
    location: 'DATABASE_URL',

    async getGlobalMessages(limit = 80) {
      const { rows } = await pool.query('SELECT * FROM global_messages ORDER BY ts DESC LIMIT $1', [limit]);
      return rows.reverse().map(mapMsg);
    },

    async findGlobalMessage(id) {
      const { rows } = await pool.query('SELECT * FROM global_messages WHERE id = $1', [id]);
      return rows[0] ? mapMsg(rows[0]) : null;
    },

    async addGlobalMessage(msg) {
      await pool.query(
        'INSERT INTO global_messages (id, type, sender_id, sender_name, sender_avatar, text, ts) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [msg.id, msg.type, msg.senderId || null, msg.senderName || null, msg.senderAvatar || null, msg.text, msg.ts]
      );
      await pool.query(`
        DELETE FROM global_messages
        WHERE id NOT IN (SELECT id FROM global_messages ORDER BY ts DESC LIMIT 500)
      `);
    },

    async deleteGlobalMessage(id) {
      const res = await pool.query('DELETE FROM global_messages WHERE id = $1', [id]);
      return res.rowCount > 0;
    },

    async clearGlobalMessages(systemMsg) {
      await pool.query('DELETE FROM global_messages');
      await this.addGlobalMessage(systemMsg);
    },

    async getBannedUsers() {
      const { rows } = await pool.query('SELECT * FROM banned_users ORDER BY banned_at DESC');
      return rows.map((r) => ({ id: r.id, name: r.name, reason: r.reason, bannedAt: Number(r.banned_at) }));
    },

    async isBanned(userId) {
      const { rows } = await pool.query('SELECT 1 FROM banned_users WHERE id = $1', [userId]);
      return rows.length > 0;
    },

    async banUser({ id, name, reason, bannedAt }) {
      await pool.query(`
        INSERT INTO banned_users (id, name, reason, banned_at)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, reason = EXCLUDED.reason, banned_at = EXCLUDED.banned_at
      `, [id, name, reason, bannedAt]);
    },

    async unbanUser(userId) {
      await pool.query('DELETE FROM banned_users WHERE id = $1', [userId]);
    },

    async getReports(limit = 100) {
      const { rows } = await pool.query('SELECT * FROM reports ORDER BY ts DESC LIMIT $1', [limit]);
      return rows.map(mapReport);
    },

    async getOpenReportsCount() {
      const { rows } = await pool.query("SELECT COUNT(*) AS cnt FROM reports WHERE status = 'open'");
      return Number(rows[0].cnt);
    },

    async addReport(rep) {
      await pool.query(`
        INSERT INTO reports (id, message_id, message_text, reported_user_id, reported_user_name, reporter_id, reporter_name, reason, ts, status)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      `, [
        rep.id, rep.messageId, rep.messageText, rep.reportedUserId, rep.reportedUserName,
        rep.reporterId, rep.reporterName, rep.reason, rep.ts, rep.status || 'open'
      ]);
    },

    async resolveReport(id) {
      await pool.query("UPDATE reports SET status = 'resolved' WHERE id = $1", [id]);
    },

    async getSettings() {
      const { rows } = await pool.query('SELECT key, value FROM settings');
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      return {
        announcement: map.announcement || '',
        maintenanceMode: map.maintenanceMode === 'true'
      };
    },

    async setSetting(key, value) {
      await pool.query(`
        INSERT INTO settings (key, value) VALUES ($1, $2)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
      `, [key, String(value)]);
    },

    async getStats() {
      const { rows } = await pool.query('SELECT key, value FROM stats');
      const map = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
      return {
        totalMatches: map.totalMatches || 0,
        totalMessages: map.totalMessages || 0,
        totalRoomsCreated: map.totalRoomsCreated || 0
      };
    },

    async incStat(key, delta = 1) {
      await pool.query(`
        INSERT INTO stats (key, value) VALUES ($1, $2)
        ON CONFLICT (key) DO UPDATE SET value = stats.value + EXCLUDED.value
      `, [key, delta]);
    },

    async close() {
      await pool.end();
    }
  };
}

async function initDatabase() {
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (dbUrl) {
    console.log('[DB] Connecting to PostgreSQL (DATABASE_URL)...');
    return createPostgresAdapter(dbUrl);
  }
  console.log('[DB] DATABASE_URL not set — using persistent local SQLite database.');
  return createSqliteAdapter();
}

module.exports = { initDatabase };
