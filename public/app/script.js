const API_BASE = window.location.origin + '/api';
const API_LOGIN = API_BASE + '/auth/login';
const API_ITENS = API_BASE + '/itens';
const API_USERS = API_BASE + '/users';

function authFetch(url, opts={}){
  const token = localStorage.getItem('token');
  opts.headers = opts.headers || {};
  opts.headers['Content-Type'] = 'application/json';
  if(token) opts.headers['Authorization'] = 'Bearer ' + token;
  return fetch(url, opts);
}

document.addEventListener('DOMContentLoaded', ()=>{
  // elements
  const userInfo = document.getElementById('userInfo');
  const btnLogout = document.getElementById('btnLogout');
  const tabEstoque = document.getElementById('tabEstoque');
  const tabRetirada = document.getElementById('tabRetirada');
  const tabDashboard = document.getElementById('tabDashboard');
  const tabUsers = document.getElementById('tabUsers');
  const estoqueSection = document.getElementById('estoqueSection');
  const retiradaSection = document.getElementById('retiradaSection');
  const dashboardSection = document.getElementById('dashboardSection');
  const usersSection = document.getElementById('usersSection');

  const tabela = document.getElementById('tabela');
  const tabelaRetirada = document.getElementById('tabelaRetirada');
  const usersTable = document.getElementById('usersTable');
  const filtro = document.getElementById('filtro');
  const itemInput = document.getElementById('item');
  const qtdInput = document.getElementById('quantidade');
  const pratInput = document.getElementById('prateleira');
  const btnSalvar = document.getElementById('btnSalvar');
  const btnSalvarManter = document.getElementById('btnSalvarManter');
  const btnLimpar = document.getElementById('btnLimpar');
  const pizzaCanvas = document.getElementById('pizzaChart');
  const btnCreateUser = document.getElementById('btnCreateUser');

  let itens = [], usuarios = [], pizza;

  // tab handlers
  tabEstoque.addEventListener('click', ()=>setTab('estoque'));
  tabRetirada.addEventListener('click', ()=>setTab('retirada'));
  tabDashboard.addEventListener('click', ()=>setTab('dashboard'));
  tabUsers.addEventListener('click', ()=>setTab('users'));

  function setTab(t){
    document.querySelectorAll('.menu-btn').forEach(b=>b.classList.remove('active'));
    estoqueSection.classList.add('hidden'); retiradaSection.classList.add('hidden'); dashboardSection.classList.add('hidden'); usersSection.classList.add('hidden');
    if(t==='estoque'){ tabEstoque.classList.add('active'); estoqueSection.classList.remove('hidden'); }
    if(t==='retirada'){ tabRetirada.classList.add('active'); retiradaSection.classList.remove('hidden'); }
    if(t==='dashboard'){ tabDashboard.classList.add('active'); dashboardSection.classList.remove('hidden'); updateChart(); }
    if(t==='users'){ tabUsers.classList.add('active'); usersSection.classList.remove('hidden'); renderUsers(); }
  }

  // auth check - if no token -> back to login root
  const token = localStorage.getItem('token');
  if(!token){ window.location.href = '/'; }
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  userInfo.textContent = user ? `${user.nome} (${user.role})` : '—';
  if(!user || user.role!=='admin'){ document.getElementById('tabUsers').style.display='none'; }

  btnLogout.addEventListener('click', ()=>{ localStorage.removeItem('token'); localStorage.removeItem('user'); window.location.href='/'; });

  async function fetchData(){
    const res = await authFetch(API_ITENS);
    if(res.status===401){ localStorage.removeItem('token'); localStorage.removeItem('user'); window.location.href='/'; return; }
    itens = await res.json();
    renderTabela(); renderTabelaRetirada(); updateChart();
    if(user && user.role==='admin'){ const r2 = await authFetch(API_USERS); usuarios = await r2.json(); renderUsers(); }
  }

  // save item
  btnSalvar.addEventListener('click', ()=>salvar(false));
  btnSalvarManter.addEventListener('click', ()=>salvar(true));
  btnLimpar.addEventListener('click', limparForm);

  async function salvar(manter){
    const item = itemInput.value.trim(); const quantidade = parseInt(qtdInput.value,10); const prateleira = pratInput.value.trim();
    if(!item||!(quantidade>0)){ alert('Preencha corretamente'); return; }
    const ex = itens.find(i=>i.item.toLowerCase()===item.toLowerCase());
    if(ex){
      await authFetch(API_ITENS + '/' + ex.id, { method:'PUT', body: JSON.stringify({ item, quantidade: ex.quantidade + quantidade, prateleira }) });
    }else{
      await authFetch(API_ITENS, { method:'POST', body: JSON.stringify({ item, quantidade, prateleira }) });
    }
    if(!manter) limparForm();
    await fetchData();
  }
  function limparForm(){ itemInput.value=''; qtdInput.value=''; pratInput.value=''; itemInput.focus(); }

  // render tables
  function renderTabela(){
    const term = (filtro.value||'').toLowerCase();
    tabela.innerHTML='';
    itens.filter(i=>i.item.toLowerCase().includes(term) || (i.prateleira||'').toLowerCase().includes(term)).forEach(i=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i.item}</td><td>${i.quantidade}</td><td>${i.prateleira||''}</td><td><div class="action-group"><button class="action-btn edit" data-id="${i.id}">✎ Alterar</button><button class="action-btn remove" data-id="${i.id}">🗑 Excluir</button></div></td>`;
      tabela.appendChild(tr);
    });
    tabela.querySelectorAll('.action-btn.edit').forEach(b=>b.addEventListener('click', async ()=>{
      const id = b.dataset.id; const alvo = itens.find(x=>x.id==id); const novoItem = prompt('Editar nome do item:', alvo.item); if(!novoItem) return; const novaQtd = parseInt(prompt('Editar quantidade:', alvo.quantidade),10); if(!(novaQtd>0)) return; const novaPrat = prompt('Editar prateleira:', alvo.prateleira) || alvo.prateleira;
      await authFetch(API_ITENS + '/' + id, { method:'PUT', body: JSON.stringify({ item: novoItem, quantidade: novaQtd, prateleira: novaPrat }) }); await fetchData();
    }));
    tabela.querySelectorAll('.action-btn.remove').forEach(b=>b.addEventListener('click', async ()=>{
      const id = b.dataset.id; if(!confirm('Confirmar exclusão?')) return; const res = await authFetch(API_ITENS + '/' + id, { method:'DELETE' }); if(res.status===403){ alert('Apenas administradores podem excluir'); return; } await fetchData();
    }));
  }

  function renderTabelaRetirada(){
    tabelaRetirada.innerHTML='';
    itens.forEach(i=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i.item}</td><td>${i.quantidade}</td><td>${i.prateleira||''}</td><td><input type="number" min="1" max="${i.quantidade}" class="input-retirar" data-id="${i.id}"></td><td><div class="action-group"><button class="action-btn withdraw" data-id="${i.id}">Retirar</button></div></td>`;
      tabelaRetirada.appendChild(tr);
    });
    tabelaRetirada.querySelectorAll('.action-btn.withdraw').forEach(btn=>btn.addEventListener('click', async ()=>{
      const id = btn.dataset.id; const input = tabelaRetirada.querySelector('.input-retirar[data-id="'+id+'"]'); const qtd = parseInt(input.value,10); if(!(qtd>0)){ alert('Informe quantidade'); return; } const alvo = itens.find(x=>x.id==id); if(qtd>alvo.quantidade){ alert('Maior que disponível'); return; } await authFetch(API_ITENS + '/' + id, { method:'PUT', body: JSON.stringify({ item: alvo.item, quantidade: alvo.quantidade - qtd, prateleira: alvo.prateleira }) }); await fetchData(); alert('Retirada registrada'); }));
  }

  // users management
  document.getElementById('btnCreateUser').addEventListener('click', async ()=>{
    const nome = document.getElementById('uNome').value.trim(); const email = document.getElementById('uEmail').value.trim(); const senha = document.getElementById('uSenha').value.trim(); const role = document.getElementById('uRole').value;
    if(!nome||!email||!senha){ alert('Preencha nome, email e senha'); return; } const res = await authFetch(API_USERS, { method:'POST', body: JSON.stringify({ nome, email, senha, role }) }); if(!res.ok){ alert('Erro ao criar'); return; } document.getElementById('uNome').value=''; document.getElementById('uEmail').value=''; document.getElementById('uSenha').value=''; fetchData();
  });

  async function renderUsers(){
    usersTable.innerHTML=''; const res = await authFetch(API_USERS); if(!res.ok) return; usuarios = await res.json();
    usuarios.forEach(u=>{ const tr = document.createElement('tr'); tr.innerHTML = `<td>${u.nome}</td><td>${u.email}</td><td>${u.role}</td><td><div class="action-group"><button class="action-btn edit" data-id="${u.id}">✎</button><button class="action-btn remove" data-id="${u.id}">🗑</button></div></td>`; usersTable.appendChild(tr); });
    usersTable.querySelectorAll('.action-btn.edit').forEach(b=>b.addEventListener('click', async ()=>{ const id = b.dataset.id; const u = usuarios.find(x=>x.id==id); const novoNome = prompt('Nome:', u.nome); if(!novoNome) return; const novoRole = prompt('Role (admin/user):', u.role) || u.role; const res = await authFetch(API_USERS + '/' + id, { method:'PUT', body: JSON.stringify({ nome: novoNome, role: novoRole }) }); if(!res.ok) return alert('Erro'); fetchData(); }));
    usersTable.querySelectorAll('.action-btn.remove').forEach(b=>b.addEventListener('click', async ()=>{ const id = b.dataset.id; if(!confirm('Excluir usuário?')) return; const res = await authFetch(API_USERS + '/' + id, { method:'DELETE' }); if(!res.ok) return alert('Erro'); fetchData(); }));
  }

  // chart
  function mountOrUpdateChart(labels, valores){ const ctx = pizzaCanvas.getContext('2d'); const colors = labels.map((_,i)=>`hsl(${i*45%360} 70% 45%)`); if(pizza){ pizza.data.labels = labels; pizza.data.datasets[0].data = valores; pizza.data.datasets[0].backgroundColor = colors; pizza.update(); return; } pizza = new Chart(ctx, { type:'pie', data:{ labels, datasets:[{ data:valores, backgroundColor:colors }] }, options:{ responsive:true, plugins:{ legend:{position:'bottom'} } } }); }
  function updateChart(){ const labels = itens.map(e=>e.item); const vals = itens.map(e=>e.quantidade); mountOrUpdateChart(labels, vals); }

  // init
  setTab('estoque'); fetchData();
});
