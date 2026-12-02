import assert from 'node:assert/strict';
import { createDecipheriv } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import mysql from 'mysql2/promise';
import { openDatabase } from './database.mjs';
import { sampleRegister } from '../src/lib/store/seed.ts';

if (!process.env.MYSQL_URL) throw new Error('MYSQL_URL is required for the isolated encrypted backup test.');
const directory = mkdtempSync(path.join(tmpdir(), 'kuber-encrypted-mysql-'));
const prefix = `qa_enc_${Date.now()}_`;
const backupDir = path.join(directory, 'encrypted');
const keyDir = path.join(directory, 'keys');
let db;
try {
  // This isolated prefix is never shared with the production register.
  db = await openDatabase({ url: process.env.MYSQL_URL, tablePrefix: prefix });
  const data = sampleRegister();
  data.settings.officeName = 'Encrypted MySQL test fixture';
  await db.prepare('INSERT INTO register VALUES(1,1,?)').run(JSON.stringify(data));
  await db.prepare('INSERT INTO accounts VALUES(?,?,?,0)').run('test-person', 'employee', 'test-only-hash');
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('test-session', 'test-person', Date.now()+60000);
  await db.close(); db = null;

  const result = spawnSync(process.execPath, ['server/create-repo-backup.mjs', '2026-01-01'], {
    cwd: process.cwd(),
    env: { ...process.env, MYSQL_TABLE_PREFIX: prefix, DB_FILE: path.join(directory, 'must-not-be-used.db'), KUBER_BACKUP_DIR: backupDir, KUBER_BACKUP_KEY_DIR: keyDir },
    encoding: 'utf8', windowsHide: true,
  });
  assert.equal(result.status, 0, `The isolated MySQL encrypted backup command failed: ${result.stderr}`);
  const backupFile = readdirSync(backupDir).find(f => f.endsWith('.db.enc'));
  const keyFile = readdirSync(keyDir).find(f => f.endsWith('.key.txt'));
  assert.ok(backupFile && keyFile, 'Encrypted backup and recovery key must both exist.');
  const envelope = JSON.parse(readFileSync(path.join(backupDir, backupFile), 'utf8'));
  const key = Buffer.from(readFileSync(path.join(keyDir, keyFile), 'utf8').trim(), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]);
  const snapshotPath = path.join(directory, 'verified-snapshot.db');
  writeFileSync(snapshotPath, plain, { flag: 'wx' });
  const snapshot = new Database(snapshotPath, { readonly: true, fileMustExist: true });
  try {
    assert.equal(snapshot.pragma('integrity_check', { simple: true }), 'ok');
    const restored = JSON.parse(snapshot.prepare('SELECT data FROM register WHERE id=1').get().data);
    assert.equal(restored.settings.officeName, 'Encrypted MySQL test fixture');
    assert.equal(snapshot.prepare('SELECT count(*) AS n FROM accounts').get().n, 1);
    assert.equal(snapshot.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
  } finally { snapshot.close(); }
  console.log('PASS: encrypted MySQL backup restores an isolated register and excludes active sessions.');
} finally {
  if (db) await db.close();
  const connection = await mysql.createConnection(process.env.MYSQL_URL);
  try {
    for (const table of ['register', 'accounts', 'sessions', 'activity', 'password_help']) {
      await connection.query(`DROP TABLE IF EXISTS \`${prefix}${table}\``);
    }
  } finally { await connection.end(); }
  rmSync(directory, { recursive: true, force: true });
}
