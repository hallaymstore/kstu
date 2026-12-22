const express = require('express');
const { Pool } = require('pg');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(__dirname));
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined
});

const starterStudents = [
  ['Madina Karimova','9-A','MK','Keldi',92], ['Jasur Rahimov','8-B','JR','Kechikdi',78],
  ['Ziyoda Qodirova','10-A','ZQ','Keldi',96], ['Sardor Islomov','7-A','SI','Sababli',84],
  ['Aziza Tursunova','9-B','AT','Keldi',89], ['Diyorbek Xasanov','11-A','DX','Keldi',91],
  ['Shahnoza Aliyeva','8-A','ShA','Kechikdi',73], ['Kamron Ergashev','10-B','KE','Keldi',88]
];

async function initDb() {
  await pool.query(`CREATE TABLE IF NOT EXISTS students (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, class_name TEXT NOT NULL,
    code TEXT NOT NULL, attendance_status TEXT NOT NULL DEFAULT 'Keldi',
    score INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS teachers (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '',
    experience INTEGER NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS classes (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, teacher_name TEXT NOT NULL DEFAULT '',
    student_count INTEGER NOT NULL DEFAULT 0, room TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS attendance (
    id BIGSERIAL PRIMARY KEY, student_id BIGINT REFERENCES students(id) ON DELETE CASCADE,
    day DATE NOT NULL DEFAULT CURRENT_DATE, status TEXT NOT NULL CHECK(status IN ('Keldi','Kechikdi','Sababli','Kelmagan')),
    UNIQUE(student_id, day)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS grades (
    id BIGSERIAL PRIMARY KEY, student_id BIGINT REFERENCES students(id) ON DELETE CASCADE,
    subject TEXT NOT NULL, grade NUMERIC(4,1) NOT NULL CHECK(grade >= 0 AND grade <= 100),
    note TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS messages (
    id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, audience TEXT NOT NULL DEFAULT 'Barcha ota-onalar',
    body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS lessons (
    id BIGSERIAL PRIMARY KEY, weekday SMALLINT NOT NULL CHECK(weekday BETWEEN 1 AND 6),
    start_time TIME NOT NULL, class_name TEXT NOT NULL, subject TEXT NOT NULL,
    teacher_name TEXT NOT NULL DEFAULT '', room TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM students');
  if (!rows[0].n) {
    for (const [name, className, code, status, score] of starterStudents) {
      await pool.query('INSERT INTO students(name,class_name,code,attendance_status,score) VALUES($1,$2,$3,$4,$5)', [name,className,code,status,score]);
    }
    const classes = [['1-A','G. Xudoyberdiyeva',26,'12'],['7-A','D. Sobirova',31,'305'],['8-B','N. Aliyeva',28,'108'],['9-A','M. Ismoilova',30,'204'],['10-A','A. Saidov',24,'Lab 2']];
    for (const row of classes) await pool.query('INSERT INTO classes(name,teacher_name,student_count,room) VALUES($1,$2,$3,$4) ON CONFLICT(name) DO NOTHING',row);
    const teachers = [['Malika Ismoilova','Matematika',18],['Nodira Aliyeva','Ingliz tili',21],['Akmal Saidov','Fizika',16]];
    for (const row of teachers) await pool.query('INSERT INTO teachers(name,subject,experience) VALUES($1,$2,$3)',row);
    const seedMessages = [['Ota-onalar yig‘ilishi','9-A sinf ota-onalari','Yig‘ilish 25-dekabr kuni soat 16:00 da maktab faollar zalida bo‘lib o‘tadi.'],['Qishki ta’til','Barcha ota-onalar','Qishki ta’til 28-dekabrdan boshlanishini ma’lum qilamiz.']];
    for (const row of seedMessages) await pool.query('INSERT INTO messages(title,audience,body) VALUES($1,$2,$3)',row);
  }
}

const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
app.get('/api/health', asyncRoute(async (_req,res) => {
  await pool.query('SELECT 1'); res.json({ ok:true, service:'maktabim-api', database:'connected' });
}));
const ADMIN_PASSWORD=process.env.ADMIN_PASSWORD;
const COOKIE_NAME='maktabim_admin';
function signature(value){return crypto.createHmac('sha256',ADMIN_PASSWORD||'disabled').update(value).digest('hex');}
function safeEqual(a,b){const aa=Buffer.from(String(a)),bb=Buffer.from(String(b));return aa.length===bb.length&&crypto.timingSafeEqual(aa,bb);}
function cookieValue(req){const entry=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(`${COOKIE_NAME}=`));return entry?decodeURIComponent(entry.slice(COOKIE_NAME.length+1)):'';}
function requireAdmin(req,res,next){
  if(!ADMIN_PASSWORD)return res.status(503).json({error:'Admin paroli Render muhitida sozlanmagan.'});
  const token=cookieValue(req),parts=token.split('.');
  if(parts.length!==2||!safeEqual(parts[1],signature(parts[0])))return res.status(401).json({error:'Tizimga kiring.'});
  try{const payload=JSON.parse(Buffer.from(parts[0],'base64url').toString());if(payload.exp<Date.now())throw new Error();req.admin=true;return next();}catch{return res.status(401).json({error:'Sessiya tugagan. Qayta kiring.'});}
}
app.post('/api/login',(req,res)=>{
  if(!ADMIN_PASSWORD)return res.status(503).json({error:'Admin paroli Render muhitida sozlanmagan.'});
  const entered=String(req.body.password||'');
  const expected=crypto.createHash('sha256').update(ADMIN_PASSWORD).digest('hex');
  const actual=crypto.createHash('sha256').update(entered).digest('hex');
  if(!safeEqual(actual,expected))return res.status(401).json({error:'Parol noto‘g‘ri.'});
  const payload=Buffer.from(JSON.stringify({exp:Date.now()+12*60*60*1000})).toString('base64url');
  const token=`${payload}.${signature(payload)}`;
  res.setHeader('Set-Cookie',`${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${process.env.NODE_ENV==='production'?'; Secure':''}`);
  res.json({ok:true});
});
app.post('/api/logout',(_req,res)=>{res.setHeader('Set-Cookie',`${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${process.env.NODE_ENV==='production'?'; Secure':''}`);res.json({ok:true});});
app.use('/api',requireAdmin);
app.get('/api/students', asyncRoute(async (req,res) => {
  const q = String(req.query.q || '').trim();
  const { rows } = await pool.query(`SELECT id,name,class_name AS class,code,attendance_status AS status,score
    FROM students WHERE ($1='' OR name ILIKE '%'||$1||'%' OR class_name ILIKE '%'||$1||'%') ORDER BY id DESC`,[q]);
  res.json(rows);
}));
app.post('/api/students', asyncRoute(async (req,res) => {
  const name=String(req.body.name||'').trim(), className=String(req.body.className||'').trim();
  if(name.length<3 || name.length>120 || !className) return res.status(400).json({error:'Ism va sinfni to‘g‘ri kiriting.'});
  const code=name.split(/\s+/).map(v=>v[0]).join('').slice(0,2).toUpperCase();
  const { rows }=await pool.query('INSERT INTO students(name,class_name,code) VALUES($1,$2,$3) RETURNING id,name,class_name AS class,code,attendance_status AS status,score',[name,className,code]);
  res.status(201).json(rows[0]);
}));
app.put('/api/students/:id', asyncRoute(async (req,res) => {
  const name=String(req.body.name||'').trim(), className=String(req.body.className||'').trim();
  const { rows }=await pool.query('UPDATE students SET name=$1,class_name=$2 WHERE id=$3 RETURNING id,name,class_name AS class,code,attendance_status AS status,score',[name,className,req.params.id]);
  if(!rows[0]) return res.status(404).json({error:'O‘quvchi topilmadi.'}); res.json(rows[0]);
}));
app.delete('/api/students/:id', asyncRoute(async (req,res) => {
  const {rowCount}=await pool.query('DELETE FROM students WHERE id=$1',[req.params.id]);
  if(!rowCount) return res.status(404).json({error:'O‘quvchi topilmadi.'}); res.status(204).end();
}));
app.get('/api/teachers', asyncRoute(async (_req,res) => {
  const {rows}=await pool.query('SELECT id,name,subject,experience,active FROM teachers ORDER BY name'); res.json(rows);
}));
app.post('/api/teachers', asyncRoute(async (req,res) => {
  const {name,subject='',experience=0}=req.body; if(!String(name||'').trim()) return res.status(400).json({error:'O‘qituvchi ismi kerak.'});
  const {rows}=await pool.query('INSERT INTO teachers(name,subject,experience) VALUES($1,$2,$3) RETURNING *',[String(name).trim(),String(subject),Number(experience)||0]); res.status(201).json(rows[0]);
}));
app.get('/api/classes', asyncRoute(async (_req,res) => { const {rows}=await pool.query('SELECT id,name,teacher_name AS teacher,student_count AS students,room FROM classes ORDER BY name'); res.json(rows); }));
app.post('/api/classes', asyncRoute(async (req,res) => {
  const {name,teacher='',students=0,room=''}=req.body; if(!String(name||'').trim()) return res.status(400).json({error:'Sinf nomi kerak.'});
  const {rows}=await pool.query('INSERT INTO classes(name,teacher_name,student_count,room) VALUES($1,$2,$3,$4) RETURNING *',[String(name).trim(),String(teacher),Number(students)||0,String(room)]); res.status(201).json(rows[0]);
}));
app.get('/api/attendance', asyncRoute(async (req,res) => {
  const day=String(req.query.day||''); const {rows}=await pool.query(`SELECT a.id,a.day,a.status,s.id AS student_id,s.name,s.class_name AS class FROM attendance a JOIN students s ON s.id=a.student_id WHERE ($1='' OR a.day=$1) ORDER BY s.class_name,s.name`,[day]); res.json(rows);
}));
app.post('/api/attendance', asyncRoute(async (req,res) => {
  const {studentId,status,day}=req.body; if(!studentId||!['Keldi','Kechikdi','Sababli','Kelmagan'].includes(status)) return res.status(400).json({error:'Davomat ma’lumotlari noto‘g‘ri.'});
  const {rows}=await pool.query(`INSERT INTO attendance(student_id,status,day) VALUES($1,$2,COALESCE(NULLIF($3,'')::date,CURRENT_DATE)) ON CONFLICT(student_id,day) DO UPDATE SET status=EXCLUDED.status RETURNING *`,[studentId,status,day||'']);
  await pool.query('UPDATE students SET attendance_status=$1 WHERE id=$2',[status,studentId]); res.status(201).json(rows[0]);
}));
app.get('/api/grades', asyncRoute(async (_req,res) => { const {rows}=await pool.query('SELECT g.id,g.student_id,s.name,s.class_name AS class,g.subject,g.grade,g.note,g.created_at FROM grades g JOIN students s ON s.id=g.student_id ORDER BY g.created_at DESC'); res.json(rows); }));
app.post('/api/grades', asyncRoute(async (req,res) => {
  const {studentId,subject,grade,note=''}=req.body; if(!studentId||!String(subject||'').trim()||Number(grade)<0||Number(grade)>100) return res.status(400).json({error:'Baho ma’lumotlari noto‘g‘ri.'});
  const {rows}=await pool.query('INSERT INTO grades(student_id,subject,grade,note) VALUES($1,$2,$3,$4) RETURNING *',[studentId,String(subject).trim(),Number(grade),String(note)]); res.status(201).json(rows[0]);
}));
app.get('/api/messages', asyncRoute(async (_req,res) => { const {rows}=await pool.query('SELECT id,title,audience,body,created_at FROM messages ORDER BY created_at DESC'); res.json(rows); }));
app.post('/api/messages', asyncRoute(async (req,res) => { const {title,audience='Barcha ota-onalar',body}=req.body; if(!String(title||'').trim()||!String(body||'').trim()) return res.status(400).json({error:'Xabar sarlavhasi va matni kerak.'}); const {rows}=await pool.query('INSERT INTO messages(title,audience,body) VALUES($1,$2,$3) RETURNING *',[String(title).trim(),String(audience),String(body).trim()]); res.status(201).json(rows[0]); }));
app.get('/api/lessons', asyncRoute(async (req,res) => { const {rows}=await pool.query('SELECT id,weekday,start_time,class_name AS class,subject,teacher_name AS teacher,room FROM lessons WHERE ($1::smallint IS NULL OR weekday=$1) ORDER BY weekday,start_time',[req.query.weekday?Number(req.query.weekday):null]); res.json(rows); }));
app.post('/api/lessons', asyncRoute(async (req,res) => { const {weekday,startTime,className,subject,teacher='',room=''}=req.body; if(!weekday||!startTime||!className||!subject) return res.status(400).json({error:'Dars ma’lumotlarini to‘liq kiriting.'}); const {rows}=await pool.query('INSERT INTO lessons(weekday,start_time,class_name,subject,teacher_name,room) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[weekday,startTime,className,subject,teacher,room]); res.status(201).json(rows[0]); }));

app.use('/api', (_req,res)=>res.status(404).json({error:'API manzili topilmadi.'}));
app.use((err,_req,res,_next)=>{ console.error(err); res.status(500).json({error:'Serverda xatolik yuz berdi.'}); });
const port=process.env.PORT||3000;
initDb().then(()=>app.listen(port,()=>console.log(`Maktabim server listening on ${port}`))).catch(err=>{console.error('Database initialization failed:',err);process.exit(1)});
