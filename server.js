const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'troque_esta_chave_para_producao';

app.use(cors());
app.use(bodyParser.json());

// DB
const db = new sqlite3.Database('./estoque_premium.db', (err)=>{ if(err) console.error(err); });

db.serialize(()=>{
  db.run(`CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    senha TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user'
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS estoque (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item TEXT NOT NULL,
    quantidade INTEGER NOT NULL,
    prateleira TEXT
  )`);
  db.get('SELECT COUNT(1) as c FROM usuarios', (err,row)=>{
    if(!err && row && row.c===0){
      const pass = bcrypt.hashSync('admin123',10);
      db.run('INSERT INTO usuarios (nome,email,senha,role) VALUES (?,?,?,?)', ['Administrador','admin@empresa.com',pass,'admin']);
      console.log('Admin created: admin@empresa.com / admin123');
    }
  });
});

function generateToken(user){
  return jwt.sign({ id: user.id, nome: user.nome, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '8h' });
}

function authMiddleware(req,res,next){
  const header = req.headers['authorization'] || req.query.token || req.cookies && req.cookies.token;
  if(!header) return res.status(401).json({ error: 'No token' });
  const parts = header.split(' ');
  const token = parts.length===2 ? parts[1] : header;
  jwt.verify(token, JWT_SECRET, (err, decoded)=>{
    if(err) return res.status(401).json({ error: 'Invalid token' });
    req.user = decoded;
    next();
  });
}

// Auth routes
app.post('/api/auth/login', (req,res)=>{
  const { email, senha } = req.body;
  if(!email || !senha) return res.status(400).json({ error: 'Dados inválidos' });
  db.get('SELECT * FROM usuarios WHERE email = ?', [email], (err,user)=>{
    if(err) return res.status(500).json({ error: err.message });
    if(!user) return res.status(401).json({ error: 'Usuário/senha inválidos' });
    if(!bcrypt.compareSync(senha, user.senha)) return res.status(401).json({ error: 'Usuário/senha inválidos' });
    const token = generateToken(user);
    res.json({ token, user: { id: user.id, nome: user.nome, email: user.email, role: user.role } });
  });
});

// User management (admin)
app.get('/api/users', authMiddleware, (req,res)=>{
  if(req.user.role!=='admin') return res.status(403).json({ error: 'Apenas admin' });
  db.all('SELECT id,nome,email,role FROM usuarios ORDER BY id DESC', [], (err,rows)=>{
    if(err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/users', authMiddleware, (req,res)=>{
  if(req.user.role!=='admin') return res.status(403).json({ error: 'Apenas admin' });
  const { nome, email, senha, role } = req.body;
  if(!nome||!email||!senha) return res.status(400).json({ error: 'Dados inválidos' });
  const hash = bcrypt.hashSync(senha,10);
  db.run('INSERT INTO usuarios (nome,email,senha,role) VALUES (?,?,?,?)', [nome,email,hash,role||'user'], function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, nome, email, role: role||'user' });
  });
});

app.put('/api/users/:id', authMiddleware, (req,res)=>{
  if(req.user.role!=='admin') return res.status(403).json({ error: 'Apenas admin' });
  const { id } = req.params; const { nome,email,senha,role } = req.body;
  const updates=[]; const params=[];
  if(nome){ updates.push('nome=?'); params.push(nome); }
  if(email){ updates.push('email=?'); params.push(email); }
  if(role){ updates.push('role=?'); params.push(role); }
  if(senha){ updates.push('senha=?'); params.push(bcrypt.hashSync(senha,10)); }
  if(updates.length===0) return res.status(400).json({ error: 'Nada para atualizar' });
  params.push(id);
  db.run('UPDATE usuarios SET '+updates.join(',')+' WHERE id=?', params, function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ changed: this.changes });
  });
});

app.delete('/api/users/:id', authMiddleware, (req,res)=>{
  if(req.user.role!=='admin') return res.status(403).json({ error: 'Apenas admin' });
  const { id } = req.params;
  db.run('DELETE FROM usuarios WHERE id=?', [id], function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ deleted: this.changes });
  });
});

// Estoque routes (protected)
app.get('/api/itens', authMiddleware, (req,res)=>{
  db.all('SELECT * FROM estoque ORDER BY id DESC', [], (err,rows)=>{
    if(err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/itens', authMiddleware, (req,res)=>{
  const { item, quantidade, prateleira } = req.body;
  if(!item||!quantidade) return res.status(400).json({ error: 'Dados inválidos' });
  db.run('INSERT INTO estoque (item,quantidade,prateleira) VALUES (?,?,?)', [item,quantidade,prateleira||''], function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, item, quantidade, prateleira });
  });
});

app.put('/api/itens/:id', authMiddleware, (req,res)=>{
  const { id } = req.params; const { item, quantidade, prateleira } = req.body;
  db.run('UPDATE estoque SET item=?, quantidade=?, prateleira=? WHERE id=?', [item,quantidade,prateleira||'', id], function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ changed: this.changes });
  });
});

app.delete('/api/itens/:id', authMiddleware, (req,res)=>{
  if(req.user.role!=='admin') return res.status(403).json({ error: 'Apenas admin' });
  const { id } = req.params;
  db.run('DELETE FROM estoque WHERE id=?', [id], function(err){
    if(err) return res.status(500).json({ error: err.message });
    res.json({ deleted: this.changes });
  });
});

// serve login page at root
app.get('/', (req,res)=>{
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// protect /app static files
app.use('/app', (req,res,next)=>{
  const header = req.headers['authorization'] || req.query.token;
  if(!header) return res.redirect('/');
  const parts = header.split(' ');
  const token = parts.length===2 ? parts[1] : header;
  jwt.verify(token, JWT_SECRET, (err,decoded)=>{
    if(err) return res.redirect('/');
    req.user = decoded;
    next();
  });
}, express.static(path.join(__dirname, 'public','app')));

// fallback to login
app.get('*', (req,res)=> res.sendFile(path.join(__dirname,'public','login.html')));

app.listen(PORT, ()=> console.log('Server running on', PORT));
