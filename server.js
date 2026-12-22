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
  await pool.query(`CREATE TABLE IF NOT EXISTS subjects (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, code TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '', active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS activity_events (
    id BIGSERIAL PRIMARY KEY, entity_type TEXT NOT NULL, entity_id BIGINT NOT NULL,
    action TEXT NOT NULL, actor TEXT NOT NULL DEFAULT 'Administrator', details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL, password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('director','teacher','student','staff','parent')),
    student_id BIGINT REFERENCES students(id) ON DELETE SET NULL,
    teacher_id BIGINT REFERENCES teachers(id) ON DELETE SET NULL,
    active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const defaultSubjects=['Ona tili','Adabiyot','Matematika','Ingliz tili','Rus tili','Tarix','Geografiya','Biologiya','Fizika','Kimyo','Informatika','Jismoniy tarbiya','Tarbiya','Musiqa','Tasviriy san’at'];
  for(const name of defaultSubjects) await pool.query('INSERT INTO subjects(name,code) VALUES($1,$2) ON CONFLICT(name) DO NOTHING',[name,name.toUpperCase().replace(/[^A-ZА-ЯЁ0-9]/g,'').slice(0,5)]);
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
  const defaultSections=['A','B','D'];
  for(let grade=1;grade<=11;grade++) for(const section of defaultSections)
    await pool.query('INSERT INTO classes(name) VALUES($1) ON CONFLICT(name) DO NOTHING',[`${grade}-${section}`]);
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
  const token=cookieValue(req),parts=token.split('.');if(parts.length!==2||!safeEqual(parts[1],signature(parts[0])))return res.status(401).json({error:'Tizimga kiring.'});
  try{const payload=JSON.parse(Buffer.from(parts[0],'base64url').toString());if(payload.exp<Date.now())throw new Error();req.user=payload.user;return next()}catch{return res.status(401).json({error:'Sessiya tugagan. Qayta kiring.'})}
}
function requireRoles(...roles){return(req,res,next)=>roles.includes(req.user?.role)?next():res.status(403).json({error:'Bu amal uchun ruxsat yo‘q.'})}
function issueSession(res,user){const payload=Buffer.from(JSON.stringify({exp:Date.now()+12*60*60*1000,user})).toString('base64url'),token=`${payload}.${signature(payload)}`;res.setHeader('Set-Cookie',`${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${process.env.NODE_ENV==='production'?'; Secure':''}`)}
app.post('/api/login',asyncRoute(async(req,res)=>{
  if(!ADMIN_PASSWORD)return res.status(503).json({error:'Admin paroli Render muhitida sozlanmagan.'});const entered=String(req.body.password||''),username=String(req.body.username||'').trim().toLowerCase();
  const expected=crypto.createHash('sha256').update(ADMIN_PASSWORD).digest('hex'),actual=crypto.createHash('sha256').update(entered).digest('hex');
  if(!username&&safeEqual(actual,expected)){const user={id:null,name:'Dilnoza Mamatova',role:'director',studentId:null,teacherId:null};issueSession(res,user);return res.json({ok:true,user})}
  const found=(await pool.query('SELECT id,name,username,password_salt,password_hash,role,student_id,teacher_id FROM users WHERE username=$1 AND active=true',[username])).rows[0];
  if(!found||!safeEqual(crypto.scryptSync(entered,found.password_salt,64).toString('hex'),found.password_hash))return res.status(401).json({error:'Login yoki parol noto‘g‘ri.'});
  const user={id:found.id,name:found.name,username:found.username,role:found.role,studentId:found.student_id,teacherId:found.teacher_id};issueSession(res,user);res.json({ok:true,user});
}));
app.post('/api/logout',(_req,res)=>{res.setHeader('Set-Cookie',`${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${process.env.NODE_ENV==='production'?'; Secure':''}`);res.json({ok:true})});
app.use('/api',requireAdmin);
app.get('/api/me',(req,res)=>res.json({user:req.user}));
app.get('/api/users',requireRoles('director'),asyncRoute(async(_req,res)=>{const {rows}=await pool.query('SELECT id,name,username,role,student_id AS "studentId",teacher_id AS "teacherId",active,created_at FROM users ORDER BY created_at DESC');res.json(rows)}));
app.post('/api/users',requireRoles('director'),asyncRoute(async(req,res)=>{
  const name=String(req.body.name||'').trim(),username=String(req.body.username||'').trim().toLowerCase(),password=String(req.body.password||''),role=String(req.body.role||''),studentId=req.body.studentId||null,teacherId=req.body.teacherId||null;
  if(name.length<2||username.length<3||password.length<8||!['teacher','student','staff','parent'].includes(role))return res.status(400).json({error:'Ism, login, 8+ belgili parol va rolni tekshiring.'});
  if(['student','parent'].includes(role)&&!studentId)return res.status(400).json({error:'O‘quvchi yoki ota-ona roliga o‘quvchi profilini biriktiring.'});if(role==='teacher'&&!teacherId)return res.status(400).json({error:'O‘qituvchi roliga profilni biriktiring.'});
  const salt=crypto.randomBytes(16).toString('hex'),hash=crypto.scryptSync(password,salt,64).toString('hex');
  const {rows}=await pool.query('INSERT INTO users(name,username,password_salt,password_hash,role,student_id,teacher_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,username,role,student_id AS "studentId",teacher_id AS "teacherId",active,created_at',[name,username,salt,hash,role,studentId,teacherId]);res.status(201).json(rows[0]);
}));
app.patch('/api/users/:id/active',requireRoles('director'),asyncRoute(async(req,res)=>{const {rows}=await pool.query('UPDATE users SET active=$1 WHERE id=$2 RETURNING id,name,username,role,active',[Boolean(req.body.active),req.params.id]);if(!rows[0])return res.status(404).json({error:'Foydalanuvchi topilmadi.'});res.json(rows[0])}));
app.get('/api/summary',requireRoles('director','staff'), asyncRoute(async (_req,res) => {
  const [s,t,c,a]=await Promise.all([
    pool.query('SELECT count(*)::int AS n FROM students'),pool.query('SELECT count(*)::int AS n FROM teachers WHERE active=true'),
    pool.query('SELECT count(*)::int AS n FROM classes'),pool.query("SELECT count(*)::int AS total,count(*) FILTER (WHERE status='Keldi')::int AS present,count(*) FILTER (WHERE status='Kechikdi')::int AS late,count(*) FILTER (WHERE status IN ('Sababli','Kelmagan'))::int AS absent FROM attendance WHERE day=CURRENT_DATE")
  ]);
  res.json({students:s.rows[0].n,teachers:t.rows[0].n,classes:c.rows[0].n,attendance:a.rows[0]});
}));
app.get('/api/students', asyncRoute(async (req,res) => {
  const q = String(req.query.q || '').trim();
  const { rows } = await pool.query(`SELECT id,name,class_name AS class,code,attendance_status AS status,score
    FROM students WHERE ($1='' OR name ILIKE '%'||$1||'%' OR class_name ILIKE '%'||$1||'%') AND ($2::bigint IS NULL OR id=$2) AND ($3::bigint IS NULL OR class_name IN (SELECT name FROM classes WHERE teacher_name=(SELECT name FROM teachers WHERE id=$3))) ORDER BY id DESC`,[q,['student','parent'].includes(req.user.role)?req.user.studentId:null,req.user.role==='teacher'?req.user.teacherId:null]);
  res.json(rows);
}));
app.post('/api/students', requireRoles('director','staff'), asyncRoute(async (req,res) => {
  const name=String(req.body.name||'').trim(), className=String(req.body.className||'').trim();
  if(name.length<3 || name.length>120 || !className) return res.status(400).json({error:'Ism va sinfni to‘g‘ri kiriting.'});
  const code=name.split(/\s+/).map(v=>v[0]).join('').slice(0,2).toUpperCase();
  const { rows }=await pool.query('INSERT INTO students(name,class_name,code) VALUES($1,$2,$3) RETURNING id,name,class_name AS class,code,attendance_status AS status,score',[name,className,code]);
  await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('student',$1,'profile_created',$2)",[rows[0].id,{className}]);
  res.status(201).json(rows[0]);
}));
app.post('/api/students/import',requireRoles('director','staff'), asyncRoute(async (req,res) => {
  const input=Array.isArray(req.body.students)?req.body.students:[];
  if(!input.length||input.length>5000)return res.status(400).json({error:'CSV faylida 1–5 000 ta o‘quvchi bo‘lishi kerak.'});
  const rows=input.map(x=>({name:String(x.name||'').trim(),className:String(x.className||'').trim()})).filter(x=>x.name.length>=3&&x.className);
  if(!rows.length)return res.status(400).json({error:'F.I.Sh. va sinf ustunlarini tekshiring.'});
  const client=await pool.connect();
  try{await client.query('BEGIN');let values=[],parts=[];rows.forEach((x,i)=>{const p=i*3;values.push(x.name,x.className,x.name.split(/\s+/).map(v=>v[0]).join('').slice(0,2).toUpperCase());parts.push(`($${p+1},$${p+2},$${p+3})`)});const inserted=await client.query(`INSERT INTO students(name,class_name,code) VALUES ${parts.join(',')} RETURNING id`,values);const ids=inserted.rows.map(x=>x.id);await client.query("INSERT INTO activity_events(entity_type,entity_id,action,details) SELECT 'student',student_id,'csv_imported',jsonb_build_object('count',$2::int) FROM unnest($1::bigint[]) AS imported(student_id)",[ids,rows.length]);await client.query('COMMIT');res.status(201).json({imported:rows.length,skipped:input.length-rows.length});}
  catch(err){await client.query('ROLLBACK');throw err}finally{client.release()}
}));
app.put('/api/students/:id',requireRoles('director','staff'), asyncRoute(async (req,res) => {
  const name=String(req.body.name||'').trim(), className=String(req.body.className||'').trim();
  const { rows }=await pool.query('UPDATE students SET name=$1,class_name=$2 WHERE id=$3 RETURNING id,name,class_name AS class,code,attendance_status AS status,score',[name,className,req.params.id]);
  if(rows[0])await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('student',$1,'profile_updated',$2)",[req.params.id,{name,className}]);
  if(!rows[0]) return res.status(404).json({error:'O‘quvchi topilmadi.'}); res.json(rows[0]);
}));
app.delete('/api/students/:id',requireRoles('director'), asyncRoute(async (req,res) => {
  const {rowCount}=await pool.query('DELETE FROM students WHERE id=$1',[req.params.id]);
  if(!rowCount) return res.status(404).json({error:'O‘quvchi topilmadi.'}); res.status(204).end();
}));
app.get('/api/teachers', asyncRoute(async (req,res) => {
  const {rows}=await pool.query('SELECT id,name,subject,experience,active FROM teachers WHERE ($1::bigint IS NULL OR id=$1) ORDER BY name',[req.user.role==='teacher'?req.user.teacherId:null]); res.json(rows);
}));
app.post('/api/teachers',requireRoles('director','staff'), asyncRoute(async (req,res) => {
  const {name,subject='',experience=0}=req.body; if(!String(name||'').trim()) return res.status(400).json({error:'O‘qituvchi ismi kerak.'});
  const {rows}=await pool.query('INSERT INTO teachers(name,subject,experience) VALUES($1,$2,$3) RETURNING *',[String(name).trim(),String(subject),Number(experience)||0]);
  await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('teacher',$1,'profile_created',$2)",[rows[0].id,{subject,experience:Number(experience)||0}]);res.status(201).json(rows[0]);
}));
app.get('/api/teachers/:id/profile', asyncRoute(async (req,res)=>{
  if(req.user.role==='teacher'&&Number(req.user.teacherId)!==Number(req.params.id))return res.status(403).json({error:'Bu profilga ruxsat yo‘q.'});
  const teacher=(await pool.query('SELECT id,name,subject,experience,active,created_at FROM teachers WHERE id=$1',[req.params.id])).rows[0];if(!teacher)return res.status(404).json({error:'O‘qituvchi topilmadi.'});
  const [lessons,activity,studentActivity]=await Promise.all([pool.query('SELECT weekday,start_time,class_name AS class,subject,room FROM lessons WHERE teacher_name=$1 ORDER BY weekday,start_time',[teacher.name]),pool.query("SELECT action,details,created_at FROM activity_events WHERE entity_type='teacher' AND entity_id=$1 ORDER BY created_at DESC LIMIT 100",[teacher.id]),pool.query("SELECT s.name,s.class_name AS class,e.action,e.details,e.created_at FROM activity_events e JOIN students s ON e.entity_id=s.id WHERE e.entity_type='student' AND s.class_name IN (SELECT name FROM classes WHERE teacher_name=$1) ORDER BY e.created_at DESC LIMIT 100",[teacher.name])]);res.json({...teacher,lessons:lessons.rows,activity:activity.rows,studentActivity:studentActivity.rows});
}));
app.get('/api/classes', asyncRoute(async (req,res) => { const teacher=req.user.role==='teacher'?req.user.teacherId:null,student=['student','parent'].includes(req.user.role)?req.user.studentId:null;const {rows}=await pool.query(`SELECT c.id,c.name,c.teacher_name AS teacher,GREATEST(c.student_count,COUNT(s.id)::int) AS students,c.room FROM classes c LEFT JOIN students s ON s.class_name=c.name WHERE ($1::bigint IS NULL OR c.teacher_name=(SELECT name FROM teachers WHERE id=$1)) AND ($2::bigint IS NULL OR c.name=(SELECT class_name FROM students WHERE id=$2)) GROUP BY c.id ORDER BY c.name`,[teacher,student]); res.json(rows); }));
app.post('/api/classes',requireRoles('director','staff'), asyncRoute(async (req,res) => {
  const {name,teacher='',students=0,room=''}=req.body; if(!String(name||'').trim()) return res.status(400).json({error:'Sinf nomi kerak.'});
  const {rows}=await pool.query(`INSERT INTO classes(name,teacher_name,student_count,room) VALUES($1,$2,$3,$4)
    ON CONFLICT(name) DO UPDATE SET teacher_name=CASE WHEN EXCLUDED.teacher_name='' THEN classes.teacher_name ELSE EXCLUDED.teacher_name END,
    student_count=CASE WHEN EXCLUDED.student_count>0 THEN EXCLUDED.student_count ELSE classes.student_count END,
    room=CASE WHEN EXCLUDED.room='' THEN classes.room ELSE EXCLUDED.room END RETURNING *`,[String(name).trim(),String(teacher),Number(students)||0,String(room)]);if(teacher){const t=(await pool.query('SELECT id FROM teachers WHERE name=$1',[teacher])).rows[0];if(t)await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('teacher',$1,'class_assigned',$2)",[t.id,{className:name}])}res.status(201).json(rows[0]);
}));
app.get('/api/attendance', asyncRoute(async (req,res) => {
  const day=String(req.query.day||''),own=['student','parent'].includes(req.user.role)?req.user.studentId:null,teacher=req.user.role==='teacher'?req.user.teacherId:null; const {rows}=await pool.query(`SELECT a.id,a.day,a.status,s.id AS student_id,s.name,s.class_name AS class FROM attendance a JOIN students s ON s.id=a.student_id WHERE ($1='' OR a.day=$1) AND ($2::bigint IS NULL OR s.id=$2) AND ($3::bigint IS NULL OR s.class_name IN (SELECT name FROM classes WHERE teacher_name=(SELECT name FROM teachers WHERE id=$3))) ORDER BY s.class_name,s.name`,[day,own,teacher]); res.json(rows);
}));
app.post('/api/attendance',requireRoles('director','teacher','staff'), asyncRoute(async (req,res) => {
  const {studentId,status,day}=req.body; if(!studentId||!['Keldi','Kechikdi','Sababli','Kelmagan'].includes(status)) return res.status(400).json({error:'Davomat ma’lumotlari noto‘g‘ri.'});
  if(req.user.role==='teacher'){const ok=(await pool.query('SELECT EXISTS(SELECT 1 FROM students s JOIN classes c ON c.name=s.class_name WHERE s.id=$1 AND c.teacher_name=(SELECT name FROM teachers WHERE id=$2)) AS ok',[studentId,req.user.teacherId])).rows[0].ok;if(!ok)return res.status(403).json({error:'Bu o‘quvchi sizga biriktirilmagan.'})}
  const {rows}=await pool.query(`INSERT INTO attendance(student_id,status,day) VALUES($1,$2,COALESCE(NULLIF($3,'')::date,CURRENT_DATE)) ON CONFLICT(student_id,day) DO UPDATE SET status=EXCLUDED.status RETURNING *`,[studentId,status,day||'']);
  await pool.query('UPDATE students SET attendance_status=$1 WHERE id=$2',[status,studentId]);await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('student',$1,'attendance_marked',$2)",[studentId,{status,day:day||'today'}]);res.status(201).json(rows[0]);
}));
app.get('/api/grades', asyncRoute(async (req,res) => { const {rows}=await pool.query('SELECT g.id,g.student_id,s.name,s.class_name AS class,g.subject,g.grade,g.note,g.created_at FROM grades g JOIN students s ON s.id=g.student_id WHERE ($1::bigint IS NULL OR g.student_id=$1) AND ($2::bigint IS NULL OR s.class_name IN (SELECT name FROM classes WHERE teacher_name=(SELECT name FROM teachers WHERE id=$2))) ORDER BY g.created_at DESC',[['student','parent'].includes(req.user.role)?req.user.studentId:null,req.user.role==='teacher'?req.user.teacherId:null]); res.json(rows); }));
app.post('/api/grades',requireRoles('director','teacher'), asyncRoute(async (req,res) => {
  const {studentId,subject,grade,note=''}=req.body; if(!studentId||!String(subject||'').trim()||Number(grade)<0||Number(grade)>100) return res.status(400).json({error:'Baho ma’lumotlari noto‘g‘ri.'});
  if(req.user.role==='teacher'){const ok=(await pool.query('SELECT EXISTS(SELECT 1 FROM students s JOIN classes c ON c.name=s.class_name WHERE s.id=$1 AND c.teacher_name=(SELECT name FROM teachers WHERE id=$2)) AS ok',[studentId,req.user.teacherId])).rows[0].ok;if(!ok)return res.status(403).json({error:'Bu o‘quvchi sizga biriktirilmagan.'})}
  const {rows}=await pool.query('INSERT INTO grades(student_id,subject,grade,note) VALUES($1,$2,$3,$4) RETURNING *',[studentId,String(subject).trim(),Number(grade),String(note)]);await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('student',$1,'grade_added',$2)",[studentId,{subject:String(subject).trim(),grade:Number(grade)}]);res.status(201).json(rows[0]);
}));
app.get('/api/students/:id/profile', asyncRoute(async (req,res)=>{
  if(['student','parent'].includes(req.user.role)&&Number(req.user.studentId)!==Number(req.params.id))return res.status(403).json({error:'Bu profilga ruxsat yo‘q.'});
  if(req.user.role==='teacher'){const allowed=(await pool.query('SELECT EXISTS(SELECT 1 FROM students s JOIN classes c ON c.name=s.class_name WHERE s.id=$1 AND c.teacher_name=(SELECT name FROM teachers WHERE id=$2)) AS ok',[req.params.id,req.user.teacherId])).rows[0].ok;if(!allowed)return res.status(403).json({error:'Bu profil sizga biriktirilmagan.'})}
  const student=(await pool.query('SELECT id,name,class_name AS class,code,attendance_status AS status,score,created_at FROM students WHERE id=$1',[req.params.id])).rows[0];if(!student)return res.status(404).json({error:'O‘quvchi topilmadi.'});
  const [grades,attendance,activity]=await Promise.all([pool.query('SELECT subject,grade,note,created_at FROM grades WHERE student_id=$1 ORDER BY created_at DESC',[student.id]),pool.query('SELECT day,status FROM attendance WHERE student_id=$1 ORDER BY day DESC LIMIT 90',[student.id]),pool.query("SELECT action,details,created_at FROM activity_events WHERE entity_type='student' AND entity_id=$1 ORDER BY created_at DESC LIMIT 100",[student.id])]);res.json({...student,grades:grades.rows,attendance:attendance.rows,activity:activity.rows});
}));
app.get('/api/subjects', asyncRoute(async (_req,res)=>{const {rows}=await pool.query('SELECT id,name,code,description,active FROM subjects ORDER BY name');res.json(rows)}));
app.post('/api/subjects',requireRoles('director','staff'), asyncRoute(async (req,res)=>{const name=String(req.body.name||'').trim(),code=String(req.body.code||'').trim(),description=String(req.body.description||'').trim();if(!name)return res.status(400).json({error:'Fan nomini kiriting.'});const {rows}=await pool.query('INSERT INTO subjects(name,code,description) VALUES($1,$2,$3) RETURNING *',[name,code,description]);await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('subject',$1,'subject_created',$2)",[rows[0].id,{name}]);res.status(201).json(rows[0])}));
app.get('/api/messages', asyncRoute(async (req,res) => {let audience=null;if(['student','parent'].includes(req.user.role)){const c=(await pool.query('SELECT class_name FROM students WHERE id=$1',[req.user.studentId])).rows[0];audience=c?`${c.class_name} ota-onalari`:''}else if(req.user.role==='teacher')audience='O‘qituvchilar';const {rows}=await pool.query("SELECT id,title,audience,body,created_at FROM messages WHERE ($1::text IS NULL OR audience='Barcha ota-onalar' OR audience=$1) ORDER BY created_at DESC",[audience]); res.json(rows); }));
app.post('/api/messages',requireRoles('director','staff','teacher'), asyncRoute(async (req,res) => { const {title,audience='Barcha ota-onalar',body}=req.body; if(!String(title||'').trim()||!String(body||'').trim()) return res.status(400).json({error:'Xabar sarlavhasi va matni kerak.'}); const {rows}=await pool.query('INSERT INTO messages(title,audience,body) VALUES($1,$2,$3) RETURNING *',[String(title).trim(),String(audience),String(body).trim()]); res.status(201).json(rows[0]); }));
app.get('/api/lessons', asyncRoute(async (req,res) => { const teacher=req.user.role==='teacher'?req.user.teacherId:null,student=['student','parent'].includes(req.user.role)?req.user.studentId:null;const {rows}=await pool.query('SELECT id,weekday,start_time,class_name AS class,subject,teacher_name AS teacher,room FROM lessons WHERE ($1::smallint IS NULL OR weekday=$1) AND ($2::bigint IS NULL OR teacher_name=(SELECT name FROM teachers WHERE id=$2)) AND ($3::bigint IS NULL OR class_name=(SELECT class_name FROM students WHERE id=$3)) ORDER BY weekday,start_time',[req.query.weekday?Number(req.query.weekday):null,teacher,student]); res.json(rows); }));
app.post('/api/lessons',requireRoles('director','staff','teacher'), asyncRoute(async (req,res) => { let {weekday,startTime,className,subject,teacher='',room=''}=req.body; if(!weekday||!startTime||!className||!subject) return res.status(400).json({error:'Dars ma’lumotlarini to‘liq kiriting.'});if(req.user.role==='teacher'){const t=(await pool.query('SELECT name FROM teachers WHERE id=$1',[req.user.teacherId])).rows[0],ok=(await pool.query('SELECT EXISTS(SELECT 1 FROM classes WHERE name=$1 AND teacher_name=$2) AS ok',[className,t?.name||''])).rows[0].ok;if(!ok)return res.status(403).json({error:'Bu sinf sizga biriktirilmagan.'});teacher=t.name}const {rows}=await pool.query('INSERT INTO lessons(weekday,start_time,class_name,subject,teacher_name,room) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[weekday,startTime,className,subject,teacher,room]);if(teacher){const t=(await pool.query('SELECT id FROM teachers WHERE name=$1',[teacher])).rows[0];if(t)await pool.query("INSERT INTO activity_events(entity_type,entity_id,action,details) VALUES('teacher',$1,'lesson_added',$2)",[t.id,{className,subject,weekday,startTime}])}res.status(201).json(rows[0]); }));

app.use('/api', (_req,res)=>res.status(404).json({error:'API manzili topilmadi.'}));
app.use((err,_req,res,_next)=>{ console.error(err); res.status(500).json({error:'Serverda xatolik yuz berdi.'}); });
const port=process.env.PORT||3000;
initDb().then(()=>app.listen(port,()=>console.log(`Maktabim server listening on ${port}`))).catch(err=>{console.error('Database initialization failed:',err);process.exit(1)});
