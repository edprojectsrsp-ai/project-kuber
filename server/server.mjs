import express from 'express';
import { replaceConsumables } from './consumables.mjs';
import { openDatabase } from './database.mjs';
import { randomBytes, scryptSync, createHash } from 'node:crypto';
import { noteAttempt, passwordMatches, readSessionToken } from './security.mjs';
import { mkdirSync, existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleRegister } from '../src/lib/store/seed.ts';
import { applyAction, visibleData, fail, migratePersonRoomsV2 } from './domain.mjs';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dbPath = process.env.DB_FILE || path.join(root, 'data', 'kuber.db');
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = await openDatabase({ filename: dbPath });
const hash = p => { const salt = randomBytes(16).toString('hex'); return salt + ':' + scryptSync(p, salt, 64).toString('hex'); };
const check = passwordMatches;
// Unknown accounts still pay one scrypt, so a missing user is not faster than a wrong password.
const DUMMY_HASH = hash('kuber-equalize');
const sessionHash = t => createHash('sha256').update(t).digest('hex');
// Password changes are optional; preserve every existing password hash.

if (!(await db.prepare('SELECT id FROM register').get())) {
    await db.transaction(async () => {
        if(await db.prepare('SELECT id FROM register').get()) return;
    const d = sampleRegister();
    d.audit = null;
    d.audits = [];
    d.settings.storekeeper = 'Storekeeper';
    if (process.env.KUBER_DEMO === 'false') {
        const admin = d.people.find(p => p.id === 'p5');
        admin.personnelNo = process.env.KUBER_ADMIN_NO || 'admin';
        admin.name = process.env.KUBER_ADMIN_NAME || 'Storekeeper';
        d.people = [admin];
        d.assets = [];
        d.events = [];
        d.items = [];
        d.moves = [];
        d.slips = [];
        d.slipSeq = 0;
    }
    (await db.prepare('INSERT INTO register VALUES(1,1,?)').run(JSON.stringify(d)));
    const initial = process.env.KUBER_INITIAL_PASSWORD;
    for (const p of d.people)
        (await db.prepare('INSERT INTO accounts VALUES(?,?,?,0)').run(p.id, p.id === 'p5' ? 'store' : 'employee', hash(initial || (['admin','administrator','storekeeper'].includes(p.personnelNo.toLowerCase()) ? '111111' : p.personnelNo))));
    console.log((process.env.KUBER_DEMO === 'false' ? `Empty register created. Storekeeper: ${d.people[0].personnelNo}.` : 'Demo register created. Storekeeper: 103900; employee: 104821.') + ' Initial passwords: ' + (process.env.KUBER_INITIAL_PASSWORD ? 'set through environment' : 'personnel number; administrator uses 111111') + '. Password changes are optional from Profile & settings.');
    })();
}
const read = async () => { const row = (await db.prepare('SELECT * FROM register WHERE id=1').get()); return { revision: row.revision, data: JSON.parse(row.data) }; };
// Add the separate administrator account without changing existing credentials.
if (!(await db.prepare("SELECT person_id FROM accounts WHERE role='admin'").get()))
    (await db.transaction(async () => {
        const current = (await read());
        let no = process.env.KUBER_ADMIN_LOGIN || 'admin';
        if (current.data.people.some(p => p.personnelNo === no))
            no = 'administrator';
        current.data.people.push({ id: 'p_admin', personnelNo: no, name: 'Administrator', designation: 'Administrator', section: 'Administration', status: 'active' });
        (await db.prepare('INSERT INTO accounts VALUES(?,?,?,0)').run('p_admin', 'admin', hash(process.env.KUBER_INITIAL_PASSWORD || '111111')));
        (await db.prepare('UPDATE register SET revision=?,data=? WHERE id=1').run(current.revision + 1, JSON.stringify(current.data)));
    })());
if (((await read()).data.roomModelVersion || 0) < 2) {
    const destination = path.join(path.dirname(dbPath), 'backups', `before-holder-room-alignment-${Date.now()}.db`);
    mkdirSync(path.dirname(destination), { recursive: true });
    await db.backup(destination);
    await db.transaction(async () => {
        const current = await read();
        if (migratePersonRoomsV2(current.data))
            await db.prepare('UPDATE register SET revision=?,data=? WHERE id=1').run(current.revision + 1, JSON.stringify(current.data));
    })();
    console.log('Allocated asset rooms aligned with their holders; original database backed up.');
}
if ((await read()).data.consumableCatalogueVersion !== 1) {
    const destination = path.join(path.dirname(dbPath), 'backups', `before-consumable-catalogue-${Date.now()}.db`);
    mkdirSync(path.dirname(destination), { recursive: true });
    await db.backup(destination);
    (await db.transaction(async () => { const current = (await read()); replaceConsumables(current.data); (await db.prepare('UPDATE register SET revision=?,data=? WHERE id=1').run(current.revision + 1, JSON.stringify(current.data))); })());
    console.log('Departmental consumables installed with zero opening balances. Previous catalogue backed up and archived.');
}
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Referrer-Policy', 'same-origin'); res.set('X-Frame-Options', 'DENY'); res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()'); res.set('Cross-Origin-Resource-Policy', 'same-origin'); res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"); if (process.env.COOKIE_SECURE === 'true')
    res.set('Strict-Transport-Security', 'max-age=15552000'); if (req.path.startsWith('/api'))
    res.set('Cache-Control', 'no-store'); if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
    try {
        if (new URL(req.headers.origin).host !== req.headers.host)
            fail('Cross-origin writes are not allowed.', 403);
    }
    catch (e) {
        return res.status(e.status || 403).json({ error: e.message });
    }
} next(); });
const cookie = (res, token, age) => res.cookie('kuber_session', token, { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', maxAge: age, path: '/' });
const wrap = (fn) => async (req, res, next) => { try {
    await fn(req, res);
}
catch (e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Unable to save. Check the server log.' });
    if (!e.status)
        console.error(e);
} };
const pub = (p, a) => ({ personId: p.id, name: p.name, personnelNo: p.personnelNo, role: a.role, mustChange: Boolean(a.must_change) });
const attempts = new Map();
const helpAttempts = new Map();
app.get('/api/health', wrap(async (req,res) => {await db.prepare('SELECT 1 AS healthy').get();res.json({ok:true,database:db.engine});}));
app.post('/api/password-help', wrap(async (req, res) => {
    const key = req.ip;
    const noted = noteAttempt(helpAttempts, key, Date.now(), 15 * 60e3, 8);
    if (noted.blocked)
        fail('Too many requests. Please try again later.', 429);
    noted.attempt.count++;
    const no = String(req.body.personnelNo || '').trim(), data = (await read()).data, p = data.people.find(p => (p.personnelNo === no || (no.toLowerCase() === 'edprojects' && data.settings.edprojectsAdminPersonId === p.id)) && p.status === 'active'), a = p && (await db.prepare('SELECT * FROM accounts WHERE person_id=?').get(p.id));
    if (a && (req.body.portal === undefined || a.role === req.body.portal) && !(await db.prepare("SELECT id FROM password_help WHERE person_id=? AND status='pending'").get(p.id)))
        (await db.prepare('INSERT INTO password_help(person_id,requested_at) VALUES(?,?)').run(p.id, new Date().toISOString()));
    res.json({ message: 'If this account exists, a password-reset request is now available to the administrator. Contact your administrator to receive a temporary password.' });
}));
app.post('/api/login', wrap(async (req, res) => {
    const no = String(req.body.personnelNo || '').trim(), key = req.ip + ':' + no;
    const noted = noteAttempt(attempts, key, Date.now(), 15 * 60e3, 8);
    if (noted.blocked)
        fail('Too many attempts. Try again in 15 minutes.', 429);
    const { data } = (await read()), p = data.people.find(p => (p.personnelNo === no || (no.toLowerCase() === 'edprojects' && data.settings.edprojectsAdminPersonId === p.id)) && p.status === 'active'), a = p && (await db.prepare('SELECT * FROM accounts WHERE person_id=?').get(p.id));
    const presented = req.body.password || '';
    const matches = check(presented, a ? a.hash : DUMMY_HASH);
    if (!a || !matches) {
        noted.attempt.count++;
        fail('Personnel number or password is incorrect.', 401);
    }
    attempts.delete(key);
    (await db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now()));
    const portal = req.body.portal;
    if (portal !== undefined) {
        if (!['store', 'employee', 'admin'].includes(portal))
            fail('Choose a valid sign-in role.');
        if (portal !== a.role && !(a.role === 'owner' && portal === 'employee'))
            fail(`Use the ${a.role === 'store' ? 'Storekeeper' : a.role === 'admin' ? 'Administrator' : 'User'} sign-in for this account.`, 403);
    }
    const token = randomBytes(32).toString('hex');
    (await db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sessionHash(token), p.id, Date.now() + 8 * 60 * 60e3));
    cookie(res, token, 8 * 60 * 60e3);
    res.json({ user: pub(p, a) });
}));
app.use('/api', async (req, res, next) => { try {
    const token = readSessionToken(req.headers.cookie);
    const s = token && (await db.prepare('SELECT * FROM sessions WHERE hash=? AND expires>?').get(sessionHash(token), Date.now()));
    if (!s)
        fail('Please sign in.', 401);
    const p = (await read()).data.people.find(p => p.id === s.person_id && p.status === 'active'), a = p && (await db.prepare('SELECT * FROM accounts WHERE person_id=?').get(p.id));
    if (!a)
        fail('Account inactive.', 401);
    req.user = pub(p, a);
    if (a.must_change && !['/me','/password','/logout'].includes(req.path)) fail('Change your password before continuing.',403);
    req.tokenHash = sessionHash(token);
    next();
}
catch (e) {
    res.status(e.status || 401).json({ error: e.message });
} });
app.get('/api/me', (req, res) => res.json({ user: req.user }));
app.post('/api/logout', async (req, res) => { (await db.prepare('DELETE FROM sessions WHERE hash=?').run(req.tokenHash)); cookie(res, '', 0); res.json({ ok: true }); });
app.post('/api/password', wrap(async (req, res) => {
    const a = (await db.prepare('SELECT * FROM accounts WHERE person_id=?').get(req.user.personId));
    if (!check(req.body.old || '', a.hash))
        fail('Current password is incorrect.');
    const p = req.body.password;
    if (typeof p !== 'string' || p.length < 10 || p.length > 128 || p === 'Kuber@2026' || p === req.body.old)
        fail('Choose a new password of 10–128 characters.');
    (await db.transaction(async () => { (await db.prepare('UPDATE accounts SET hash=?,must_change=0 WHERE person_id=?').run(hash(p), req.user.personId)); (await db.prepare('DELETE FROM sessions WHERE person_id=?').run(req.user.personId)); })());
    cookie(res, '', 0);
    res.json({ ok: true });
}));
app.get('/api/password-help', wrap(async (req, res) => { if (req.user.role !== 'admin')
    fail('Administrator access required.', 403); const people = (await read()).data.people; res.json((await db.prepare("SELECT * FROM password_help WHERE status='pending' ORDER BY id DESC").all()).map(r => ({ ...r, name: people.find(p => p.id === r.person_id)?.name || 'Unknown', personnelNo: people.find(p => p.id === r.person_id)?.personnelNo || '' }))); }));
app.post('/api/password-help/:id/resolve', wrap(async (req, res) => {
    if (req.user.role !== 'admin')
        fail('Only an administrator can reset passwords.', 403);
    const help = (await db.prepare("SELECT * FROM password_help WHERE id=? AND status='pending'").get(req.params.id));
    if (!help)
        fail('This request is no longer pending.', 404);
    if (help.person_id === req.user.personId)
        fail('Use Change password for your own account.');
    const password = '111111';
    (await db.transaction(async () => { (await db.prepare('UPDATE accounts SET hash=?,must_change=1 WHERE person_id=?').run(hash(password), help.person_id)); (await db.prepare('DELETE FROM sessions WHERE person_id=?').run(help.person_id)); (await db.prepare("UPDATE password_help SET status='resolved',resolved_at=?,resolved_by=? WHERE id=?").run(new Date().toISOString(), req.user.personId, help.id)); (await db.prepare('INSERT INTO activity(at,person_id,action) VALUES(?,?,?)').run(new Date().toISOString(), req.user.personId, 'password-reset')); })());
    res.json({ ok: true });
}));
app.post('/api/accounts/:id/reset', wrap(async (req, res) => {
    if (req.user.role !== 'admin')
        fail('Administrator access required.', 403);
    const p = (await read()).data.people.find(p => p.id === req.params.id);
    if (!p)
        fail('Person not found.', 404);
    if (p.id === req.user.personId)
        fail('Use Change password for your own account.');
    const password = '111111';
    if (!(await db.prepare('SELECT person_id FROM accounts WHERE person_id=?').get(p.id)))
        fail('Account not found.', 404);
    (await db.transaction(async () => { (await db.prepare('UPDATE accounts SET hash=?,must_change=1 WHERE person_id=?').run(hash(password), p.id)); (await db.prepare('DELETE FROM sessions WHERE person_id=?').run(p.id)); (await db.prepare("UPDATE password_help SET status='resolved',resolved_at=?,resolved_by=? WHERE person_id=? AND status='pending'").run(new Date().toISOString(), req.user.personId, p.id)); (await db.prepare('INSERT INTO activity(at,person_id,action) VALUES(?,?,?)').run(new Date().toISOString(), req.user.personId, 'password-reset:' + p.id)); })());
    res.json({ ok: true });
}));
app.get('/api/account-roles', wrap(async (req,res)=>{if(req.user.role!=='admin')fail('Administrator access required.',403);res.json(await db.prepare('SELECT person_id,role FROM accounts').all());}));
app.post('/api/accounts/:id/role', wrap(async (req,res)=>{if(req.user.role!=='admin')fail('Administrator access required.',403);const role=req.body.role;if(!['employee','store','owner','admin'].includes(role))fail('Choose a valid role.');if(req.params.id===req.user.personId)fail('Ask another administrator to change your role.',403);await db.transaction(async()=>{const current=await read();const p=current.data.people.find(p=>p.id===req.params.id&&p.status==='active');if(!p)fail('Active person not found.',404);if(p.id==='p_admin'&&role!=='admin')fail('The Administrator account must remain an administrator.');const account=await db.prepare('SELECT role FROM accounts WHERE person_id=?').get(p.id);if(!account)fail('Account not found.',404);if(account.role==='admin'&&role!=='admin'){const n=await db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE role='admin'").get();if(Number(n.n)<=1)fail('At least one administrator is required.');}if(role==='owner'){const previous=current.data.settings.storeInchargeId;if(previous&&previous!==p.id){const other=await db.prepare('SELECT role FROM accounts WHERE person_id=?').get(previous);if(other?.role==='owner')fail('Change the current store owner to another role first.');}current.data.settings.storeInchargeId=p.id;}else if(account.role==='owner'&&current.data.settings.storeInchargeId===p.id)current.data.settings.storeInchargeId='';await db.prepare('UPDATE accounts SET role=? WHERE person_id=?').run(role,p.id);await db.prepare('DELETE FROM sessions WHERE person_id=?').run(p.id);await db.prepare('UPDATE register SET revision=?,data=? WHERE id=1').run(current.revision+1,JSON.stringify(current.data));await db.prepare('INSERT INTO activity(at,person_id,action) VALUES(?,?,?)').run(new Date().toISOString(),req.user.personId,'role-change:'+p.id+':'+role);})();res.json({ok:true});}));
app.get('/api/register', async (req, res) => { const { revision, data } = (await read()); res.json({ revision, data: visibleData(data, req.user) }); });
app.post('/api/action', wrap(async (req, res) => {
    const { action, args, revision } = req.body;
    if (typeof action !== 'string' || !Array.isArray(args))
        fail('Invalid action.');
    const response = (await db.transaction(async () => {
        const current = (await read());
        if (current.revision !== revision)
            fail('The register changed on another device. It has been refreshed; please try again.', 409);
        const before = new Set(current.data.people.map(p => p.id));
        const result = applyAction(current.data, req.user, action, args);
        const newPeople = current.data.people.filter(p => !before.has(p.id));
        if (newPeople.length) {
            for (const p of newPeople) {
                const password = req.body.initialPassword || p.personnelNo;
                if (typeof password !== 'string' || password.length < 1 || password.length > 128)
                    fail('Invalid initial password.');
                (await db.prepare('INSERT INTO accounts VALUES(?,?,?,0)').run(p.id, 'employee', hash(password)));
            }
        }
        (await db.prepare('UPDATE register SET revision=?,data=? WHERE id=1').run(current.revision + 1, JSON.stringify(current.data)));
        (await db.prepare('INSERT INTO activity(at,person_id,action) VALUES(?,?,?)').run(new Date().toISOString(), req.user.personId, action));
        return { result, revision: current.revision + 1, data: visibleData(current.data, req.user) };
    })());
    res.json(response);
}));
app.get('/api/export', wrap(async (req, res) => { if (!['store', 'admin'].includes(req.user.role))
    fail('Only the storekeeper can export the register.', 403); res.set('Content-Disposition', 'attachment; filename="kuber-register.json"').json({ exportedAt: new Date().toISOString(), ...(await read()) }); }));
app.get('/api/backup', (req, res) => {
    if (!['store', 'admin'].includes(req.user.role))
        return res.status(403).json({ error: 'Only the storekeeper can back up the database.' });
    const destination = path.join(path.dirname(dbPath), 'backups', `kuber-${Date.now()}-${randomBytes(4).toString('hex')}.db`);
    mkdirSync(path.dirname(destination), { recursive: true });
    // The download is the backup; the server copy only stages it and holds password hashes, so remove it afterwards.
    const discard = () => rm(destination, { force: true }).catch(e => console.error('Could not remove staged backup:', e.message));
    db.backup(destination).then(() => res.download(destination, 'kuber-backup.db', e => { if (e) console.error('Backup download interrupted:', e.message); discard(); })).catch(e => { console.error(e); discard(); if (!res.headersSent) res.status(500).json({ error: 'Backup failed.' }); });
});
app.get('/api/activity', wrap(async (req, res) => { if (!['store', 'admin'].includes(req.user.role))
    fail('Storekeeper access required.', 403); res.json((await db.prepare('SELECT * FROM activity ORDER BY id DESC LIMIT 200').all())); }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
if (existsSync(path.join(root, 'dist'))) {
    app.use(express.static(path.join(root, 'dist')));
    app.get('/{*path}', (req, res) => path.extname(req.path) ? res.status(404).send('File not found.') : res.sendFile(path.join(root, 'dist', 'index.html')));
}
const port = Number(process.env.PORT || 4317);
const server = app.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Kuber running at http://localhost:${port}`));
server.on('error', e => { console.error(e.message); process.exitCode = 1; });

for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => {server.close(async () => {await db.close();process.exit(0);});});
