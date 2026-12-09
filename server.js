// Collider DB: Express + MySQL backend (CRUD for every table)
require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const DB = process.env.DB_NAME || 'collider_db';
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: +(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: DB,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true            // return DATE/DATETIME as plain strings
});

// ---- table metadata (read from the real database, so it always matches the schema)
const meta = {};
async function loadMeta() {
  const [cols] = await pool.query(
    `SELECT TABLE_NAME t, COLUMN_NAME c, DATA_TYPE d, IS_NULLABLE n, COLUMN_KEY k, EXTRA x, COLUMN_DEFAULT df
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME, ORDINAL_POSITION`, [DB]);
  const [fks] = await pool.query(
    `SELECT TABLE_NAME t, COLUMN_NAME c, REFERENCED_TABLE_NAME rt, REFERENCED_COLUMN_NAME rc
       FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL`, [DB]);
  const [views] = await pool.query(
    `SELECT TABLE_NAME t FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='VIEW'`, [DB]);
  const skip = new Set(views.map(v => v.t));
  for (const r of cols) {
    if (skip.has(r.t)) continue;
    const m = meta[r.t] ||= { name: r.t, columns: [], pk: null };
    const fk = fks.find(f => f.t === r.t && f.c === r.c);
    m.columns.push({
      name: r.c, type: r.d, nullable: r.n === 'YES', isPk: r.k === 'PRI',
      auto: /auto_increment/i.test(r.x), hasDefault: r.df !== null,
      fk: fk ? { table: fk.rt, column: fk.rc } : null
    });
    if (r.k === 'PRI') m.pk = r.c;
  }
}
const getTable = name => meta[name] && meta[name].pk ? meta[name] : null;

// turn MySQL errors into messages a human can read in the demo
function friendly(e) {
  switch (e.code) {
    case 'ER_DUP_ENTRY': return [409, 'Duplicate value: ' + e.sqlMessage];
    case 'ER_ROW_IS_REFERENCED_2':
    case 'ER_ROW_IS_REFERENCED': return [409, 'Cannot delete/change this row because other tables still reference it. Delete those rows first.'];
    case 'ER_NO_REFERENCED_ROW_2':
    case 'ER_NO_REFERENCED_ROW': return [400, 'Invalid reference: the ID you entered does not exist in the parent table.'];
    case 'ER_BAD_NULL_ERROR': return [400, 'A required field is empty: ' + e.sqlMessage];
    case 'ER_TRUNCATED_WRONG_VALUE':
    case 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD':
    case 'ER_WARN_DATA_OUT_OF_RANGE':
    case 'ER_DATA_TOO_LONG': return [400, 'Invalid value: ' + e.sqlMessage];
    default: return [500, e.sqlMessage || e.message];
  }
}
const wrap = fn => (req, res) => fn(req, res).catch(e => {
  console.error(`[API ${req.method} ${req.originalUrl}]`, e.code || '', e.sqlMessage || e.message);
  if (res.headersSent) return;
  const [s, m] = friendly(e);
  res.status(s).json({ error: m, code: e.code || 'INTERNAL_ERROR' });
});

// keep only real columns of the table; turn '' into NULL; datetime-local "T" into a space
function clean(t, body, { forCreate }) {
  const out = {};
  for (const c of t.columns) {
    if (!(c.name in body)) continue;
    if (c.auto && forCreate && (body[c.name] === '' || body[c.name] == null)) continue;
    if (c.isPk && !forCreate) continue;                       // never change the primary key
    let v = body[c.name];
    if (v === '' || v === undefined) v = null;
    if (typeof v === 'string' && c.type === 'datetime') v = v.replace('T', ' ');
    out[c.name] = v;
  }
  return out;
}

// ---- Lab 06 API: these routes must precede the generic /api/:table route.
app.get('/api/lab06/high-energy', wrap(async (req, res) => {
  const [sets] = await pool.query('CALL GetHighEnergyCollisions()'); res.json(sets[0] || []);
}));
app.post('/api/lab06/above-energy', wrap(async (req, res) => {
  const min = Number(req.body.minEnergy);
  if (!Number.isFinite(min) || min < 0) return res.status(400).json({ error: 'Enter a valid energy of zero or greater.' });
  const [sets] = await pool.query('CALL GetCollisionsAboveEnergy(?)', [min]); res.json(sets[0] || []);
}));
app.get('/api/lab06/flagged-count', wrap(async (req, res) => {
  const c = await pool.getConnection();
  try { await c.query('CALL CountFlaggedCollisions(@n)'); const [[row]] = await c.query('SELECT @n AS flagged_count'); res.json(row); }
  finally { c.release(); }
}));
app.get('/api/lab06/run-stats/:runId', wrap(async (req, res) => {
  const id = Number(req.params.runId);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Run ID must be a positive integer.' });
  const c = await pool.getConnection();
  try { await c.query('CALL GetRunEnergyStats(?, @n, @a, @m)', [id]); const [[row]] = await c.query('SELECT @n AS event_count, @a AS avg_energy, @m AS max_energy'); res.json(row); }
  finally { c.release(); }
}));
app.get('/api/lab06/classify/:eventId', wrap(async (req, res) => {
  const id = Number(req.params.eventId);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Event ID must be a positive integer.' });
  const c = await pool.getConnection();
  try { await c.query('CALL ClassifyCollisionEnergy(?, @c)', [id]); const [[row]] = await c.query('SELECT @c AS classification'); res.json(row); }
  finally { c.release(); }
}));
app.get('/api/lab06/audit', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT audit_id, event_id, old_energy, new_energy, old_is_flagged, new_is_flagged, changed_by, changed_at FROM collision_energy_audit ORDER BY changed_at DESC, audit_id DESC LIMIT 100');
  res.json(rows);
}));
app.get('/api/lab06/research-report', wrap(async (req, res) => {
  const [sets] = await pool.query('CALL RunColliderResearchReport()');
  res.json({ topCollisions: sets[0] || [], detectorStats: sets[1] || [], researcherStats: sets[2] || [] });
}));

// Lightweight endpoint for checking Express + MySQL connectivity.
app.get('/api/health', wrap(async (req, res) => {
  await pool.query('SELECT 1 AS database_ok');
  res.json({ ok: true, database: DB, message: 'API and MySQL connection are working.' });
}));

// ---- routes
app.get('/api/tables', wrap(async (req, res) => {
  const out = [];
  for (const name of Object.keys(meta).sort()) {
    if (!meta[name].pk) continue;
    const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM ??', [name]);
    out.push({ name, rows: n, pk: meta[name].pk, columns: meta[name].columns });
  }
  res.json(out);
}));

// READ (list, search, sort, paginate)
app.get('/api/:table', wrap(async (req, res) => {
  const t = getTable(req.params.table);
  if (!t) return res.status(404).json({ error: 'Unknown table' });
  const limit = Math.min(Math.max(+req.query.limit || 25, 1), 200);
  const page = Math.max(+req.query.page || 1, 1);
  const q = (req.query.q || '').trim();
  const sort = t.columns.some(c => c.name === req.query.sort) ? req.query.sort : t.pk;
  const dir = req.query.dir === 'desc' ? 'DESC' : 'ASC';
  let where = '', params = [];
  if (q) {
    where = ' WHERE ' + t.columns.map(() => 'CAST(?? AS CHAR) LIKE ?').join(' OR ');
    t.columns.forEach(c => params.push(c.name, '%' + q + '%'));
  }
  const [[{ total }]] = await pool.query('SELECT COUNT(*) total FROM ??' + where, [t.name, ...params]);
  const [rows] = await pool.query(`SELECT * FROM ??${where} ORDER BY ?? ${dir} LIMIT ? OFFSET ?`,
    [t.name, ...params, sort, limit, (page - 1) * limit]);
  res.json({ total, page, limit, rows });
}));

// READ one
app.get('/api/:table/:id', wrap(async (req, res) => {
  const t = getTable(req.params.table);
  if (!t) return res.status(404).json({ error: 'Unknown table' });
  const [rows] = await pool.query('SELECT * FROM ?? WHERE ?? = ?', [t.name, t.pk, req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Row not found' });
  res.json(rows[0]);
}));

// CREATE
app.post('/api/:table', wrap(async (req, res) => {
  const t = getTable(req.params.table);
  if (!t) return res.status(404).json({ error: 'Unknown table' });
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }
  const data = clean(t, req.body, { forCreate: true });
  if (!Object.keys(data).length) return res.status(400).json({ error: 'No data supplied' });
  const [r] = await pool.query('INSERT INTO ?? SET ?', [t.name, data]);
  const id = t.columns.find(c => c.name === t.pk).auto ? r.insertId : data[t.pk];
  const [rows] = await pool.query('SELECT * FROM ?? WHERE ?? = ?', [t.name, t.pk, id]);
  res.status(201).json(rows[0]);
}));

// UPDATE
app.put('/api/:table/:id', wrap(async (req, res) => {
  const t = getTable(req.params.table);
  if (!t) return res.status(404).json({ error: 'Unknown table' });
  const data = clean(t, req.body, { forCreate: false });
  if (!Object.keys(data).length) return res.status(400).json({ error: 'No data supplied' });
  const [r] = await pool.query('UPDATE ?? SET ? WHERE ?? = ?', [t.name, data, t.pk, req.params.id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Row not found' });
  const [rows] = await pool.query('SELECT * FROM ?? WHERE ?? = ?', [t.name, t.pk, req.params.id]);
  res.json(rows[0]);
}));

// DELETE
app.delete('/api/:table/:id', wrap(async (req, res) => {
  const t = getTable(req.params.table);
  if (!t) return res.status(404).json({ error: 'Unknown table' });
  const [r] = await pool.query('DELETE FROM ?? WHERE ?? = ?', [t.name, t.pk, req.params.id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Row not found' });
  res.json({ deleted: req.params.id });
}));

// ---- start
const PORT = process.env.PORT || 3000;
loadMeta().then(() => {
  app.listen(PORT, () => console.log(`Collider DB running at http://localhost:${PORT}  (database: ${DB}, tables: ${Object.keys(meta).length})`));
}).catch(e => {
  console.error('Could not connect to MySQL:', e.code || '', e.message);
  console.error('Check that MySQL is running and that .env has the right DB_USER / DB_PASSWORD / DB_NAME.');
  process.exit(1);
});
