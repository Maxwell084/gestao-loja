(() => {
  const cfg = window.APP_CONFIG || {};
  const supabaseLib = window.supabase;
  const $ = (id) => document.getElementById(id);
  const money = (v) => Number(v || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const formatDate = (v) => { if(!v)return '—'; const t=String(v); if(/^\d{4}-\d{2}-\d{2}$/.test(t))return t.split('-').reverse().join('/'); const d=new Date(t); return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Fortaleza'}).format(d); };
  const dateISO = () => new Date().toISOString().slice(0,10);
  const localDay = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  let client=null, products=[], movements=[], sales=[], expenses=[], cart=[], customers=[], debts=[], cash=[], items=[], role=null, requestId=null;
  const ready = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_URL.includes('SEU-PROJETO');
  if(!ready || !supabaseLib){ $('connection').textContent='Configuração Supabase pendente'; $('loginMsg').textContent='Configure config.js a partir de config.example.js e crie o banco com supabase.sql.'; return; }
  client=supabaseLib.createClient(cfg.SUPABASE_URL.replace(/\/rest\/v1\/?$|\/$/g,''),cfg.SUPABASE_ANON_KEY);
  $('connection').textContent='Nuvem pronta';
  $('loginBtn').onclick=async()=>{const {error}=await client.auth.signInWithPassword({email:$('email').value,password:$('password').value});$('loginMsg').textContent=error?error.message:'Entrando…';if(!error) await boot();};
  $('logout').onclick=async()=>{await client.auth.signOut();location.reload();};
  client.auth.getSession().then(({data})=>{if(data.session)boot();});
  async function boot(){ if(role)return; const r=await client.rpc('store_role'); if(r.error||!r.data){$('loginMsg').textContent='Acesso não autorizado ou migração pendente';return;} role=r.data; $('login').classList.add('hidden');$('app').classList.remove('hidden');$('logout').classList.remove('hidden');$('userLabel').textContent=role==='admin'?'Conectado · Administrador':'Conectado · Funcionário';await refresh();subscribe(); }
  async function getTable(table){let out=[];for(let i=0;;i+=500){const {data,error}=await client.from(table).select('*').order('created_at',{ascending:false}).order('id').range(i,i+499);if(error)throw error;out.push(...data);if(data.length<500)return out;}}
  async function refresh(){try{[products,movements,sales,expenses,customers,debts,cash,items]=await Promise.all([getTable('products'),getTable('stock_movements'),getTable('sales'),getTable('expenses'),getTable('customers'),getTable('debt_payments'),getTable('cash_sessions'),getTable('sale_items')]);render();$('connection').textContent='☁️ Sincronizado';}catch(e){$('connection').textContent='Falha ao carregar dados: '+e.message;}}
  function subscribe(){['products','stock_movements','sales','expenses','sale_items','customers','debt_payments','cash_sessions'].forEach(t=>client.channel('sync-'+t).on('postgres_changes',{event:'*',schema:'public',table:t},()=>refresh()).subscribe());}
  const activeProducts=()=>products.filter(p=>!p.archived);
  function stock(p){return movements.filter(m=>m.product_id===p.id).reduce((n,m)=>n+(m.kind==='in'?Number(m.quantity):-Number(m.quantity)),0);}
  function render(){renderDashboard();renderProducts();renderMovements();renderSales();renderFinance();fillSelects();renderCart();renderExtra();}
  function renderDashboard(){const today=localDay(),todaySales=sales.filter(s=>s.sale_date===today);$('statProducts').textContent=activeProducts().length;$('statLow').textContent=activeProducts().filter(p=>stock(p)<=Number(p.minimum)).length;$('statSales').textContent=todaySales.length;$('statRevenue').textContent=money(todaySales.reduce((n,s)=>n+Number(s.total),0));const lows=activeProducts().filter(p=>stock(p)<=Number(p.minimum));$('lowList').innerHTML=lows.length?lows.map(p=>`<div class="item"><b>${escapeHTML(p.name)}</b> — ${stock(p)} ${escapeHTML(p.unit)} <span class="low">(mínimo ${p.minimum})</span></div>`).join(''):'<p>Estoque dentro dos mínimos cadastrados.</p>';renderChart();const recent=sales.slice(0,8);$('recentSales').innerHTML=table(['Data','Total','Pagamento'],recent.map(s=>[formatDate(s.sale_date),money(s.total),s.payment_method]));}
  function renderChart(){
    const n=Number($('chartPeriod').value), metric=$('chartMetric').value;
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()); const part=t=>parts.find(p=>p.type===t).value; const today=part('year')+'-'+part('month')+'-'+part('day');
    const end=new Date(today+'T12:00:00Z');
    const days=Array.from({length:n},(_,i)=>{const d=new Date(end);d.setUTCDate(d.getUTCDate()-n+1+i);return {date:d.toISOString().slice(0,10),revenue:0,count:0};});
    const map=new Map(days.map(d=>[d.date,d]));const selected=sales.filter(s=>map.has(s.sale_date));
    for(const s of selected){const d=map.get(s.sale_date);d.count++;d.revenue+=Number(s.total)||0;}
    const total=days.reduce((a,d)=>a+d.revenue,0), count=selected.length;
    const fmt=d=>d.date.split('-').slice(1).reverse().join('/');
    const weekday=d=>new Intl.DateTimeFormat('pt-BR',{weekday:'long',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'));
    const val=v=>metric==='revenue'?money(v):String(v);
    const max=Math.max(0,...days.map(d=>d[metric]));
    const best=days.filter(d=>d[metric]===max);const min=Math.min(...days.map(d=>d[metric]));const worst=days.filter(d=>d[metric]===min);
    const summary=ds=>ds.length===1?weekday(ds[0])+' · '+fmt(ds[0]):ds.length+' dias empatados ('+ds.map(fmt).join(', ')+')';
    const ids=new Set(selected.map(s=>s.id)), ranks=new Map();for(const i of items){if(ids.has(i.sale_id))ranks.set(i.product_id,(ranks.get(i.product_id)||0)+Number(i.quantity));}
    const top=[...ranks].sort((a,b)=>b[1]-a[1]).slice(0,5);
    $('chart').innerHTML=`<div class="chart-summary"><div>Faturamento<b>${money(total)}</b></div><div>Vendas<b>${count}</b></div><div>Ticket médio<b>${money(count?total/count:0)}</b></div></div>`+(count?`<p><b>Maior ${metric==='revenue'?'faturamento':'número de vendas'}:</b> ${summary(best)} — ${val(max)}</p><p><b>Menor:</b> ${summary(worst)} — ${val(min)}</p>`:'<p>Nenhuma venda registrada neste período.</p>')+`<div class="chart-scroll"><div class="daily-bars" style="grid-template-columns:repeat(${n},minmax(64px,1fr))">${days.map(d=>`<div class="daily-bar"><small>${val(d[metric])}</small><div class="bar-track"><div class="bar-fill ${count&&d[metric]===max?'peak':''}" style="height:${max?Math.max(0,d[metric]/max*100):0}%"></div></div><small>${fmt(d)}</small><small>${weekday(d).slice(0,3)}</small></div>`).join('')}</div></div><h3>Produtos mais vendidos (unidades)</h3>${top.length?table(['Produto','Quantidade'],top.map(([id,q])=>[escapeHTML(products.find(p=>p.id===id)?.name||'Produto removido'),q])):'<p>Sem itens registrados no período.</p>'}`;
  }
  $('chartPeriod').onchange=$('chartMetric').onchange=renderChart;
  function renderProducts(){const query=($('productSearch')?.value||'').toLowerCase();const archived=$('productView').value==='archived';const rows=products.filter(p=>Boolean(p.archived)===archived).filter(p=>(p.name+' '+(p.category||'')).toLowerCase().includes(query)).map(p=>[escapeHTML(p.name),escapeHTML((p.category||'—')+' / '+(p.expiry||'')+' / '+(p.supplier||'')),`${stock(p)} ${escapeHTML(p.unit)}`,p.minimum,p.archived?'Arquivado':stock(p)<=Number(p.minimum)?'<span class="low">REPOR</span>':'<span class="ok">OK</span>',money(p.cost),money(p.price),role==='admin'?p.archived?`<button class="secondary" data-archive="${p.id}">Restaurar</button>`:`<button class="secondary" data-edit="${p.id}">Editar</button> <button class="secondary" data-archive="${p.id}">Arquivar</button> <button class="danger" data-delete="${p.id}">Excluir</button>`:'—']);$('productsTable').innerHTML=table(['Produto','Categoria','Atual','Mínimo','Status','Custo','Preço','Ações'],rows);$('movementProduct').innerHTML=activeProducts().map(p=>`<option value="${p.id}">${escapeHTML(p.name)}</option>`).join('');}
  function saleMovement(m){return /^Venda\s*#/i.test(m.note||'');}
  function renderMovements(){$('movementsTable').innerHTML=table(['Data','Produto','Tipo','Quantidade','Observação','Ações'],movements.slice(0,100).map(m=>[formatDate(m.movement_date),escapeHTML(products.find(p=>p.id===m.product_id)?.name||'Produto'),m.kind==='in'?'Entrada':'Saída',m.quantity,escapeHTML(m.note||''),role==='admin'&&!saleMovement(m)?`<button class="secondary" data-medit="${m.id}">Editar</button> <button class="danger" data-mdelete="${m.id}">Excluir</button>`:'—']));}
  function renderSales(){$('salesTable').innerHTML=table(['Data','Total','Pagamento'],sales.slice(0,100).map(s=>[formatDate(s.sale_date),money(s.total),escapeHTML(s.payment_method)]));}
  function renderFinance(){const month=localDay().slice(0,7),ex=expenses.filter(e=>e.expense_date.startsWith(month)).reduce((a,e)=>a+Number(e.amount),0),rev=sales.filter(s=>s.sale_date.startsWith(month)).reduce((a,s)=>a+Number(s.total),0);$('monthExpenses').textContent=money(ex);$('monthRevenue').textContent=money(rev);$('monthResult').textContent=money(rev-ex);$('expensesTable').innerHTML=table(['Data','Descrição','Valor'],expenses.map(e=>[formatDate(e.expense_date),escapeHTML(e.description),money(e.amount)]));}
  function fillSelects(){const opts=activeProducts().map(p=>`<option value="${p.id}">${escapeHTML(p.name)} — ${money(p.price)}</option>`).join('');$('saleProduct').innerHTML=opts;}
  function table(headers,rows){if(!rows.length)return '<p class="sub">Nenhum registro ainda.</p>';return `<table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c??''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;}
  function escapeHTML(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  $('nav').onclick=e=>{const b=e.target.closest('button[data-page]');if(!b)return;document.querySelectorAll('#nav button').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.page').forEach(p=>p.classList.toggle('hidden',p.id!==b.dataset.page));};
  $('productSearch').oninput=renderProducts; $('productView').onchange=renderProducts;
  $('productForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),payload={name:f.get('name').trim(),category:f.get('category').trim(),unit:f.get('unit'),cost:Number(f.get('cost')),price:Number(f.get('price')),minimum:Number(f.get('minimum')),expiry:f.get('expiry')||null,supplier:f.get('supplier')||null};if(!payload.name)return alert('Informe um nome válido.');const {error}=await client.from('products').insert(payload);if(error)alert(error.message);else e.target.reset();await refresh();};
  $('movementForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),qty=Number(f.get('quantity'));const p=products.find(x=>x.id===f.get('product_id'));if(f.get('kind')==='out'&&p&&qty>stock(p)&&!confirm('Saída deixará estoque negativo. Confirmar?'))return;const {error}=await client.rpc('move_stock',{pid:f.get('product_id'),typ:f.get('kind'),qty,memo:f.get('note')});if(error)alert(error.message);else e.target.reset();await refresh();};
  $('addCart').onclick=()=>{const p=products.find(x=>x.id===$('saleProduct').value);const qty=Number($('saleQty').value);if(!p||p.archived||!Number.isInteger(qty)||qty<1||requestId)return;cart.push({product:p,quantity:qty,unit_price:Number(p.price)});renderCart();};
  function renderCart(){$('cartTable').innerHTML=table(['Produto','Qtd','Preço','Subtotal',''],cart.map((i,n)=>[escapeHTML(i.product.name),i.quantity,money(i.unit_price),money(i.quantity*i.unit_price),`<button class="secondary" data-cartremove="${n}">Remover</button>`]));$('cartTotal').textContent=money(cart.reduce((n,i)=>n+i.quantity*i.unit_price,0));}
  $('cartTable').onclick=e=>{const b=e.target.closest('[data-cartremove]');if(b&&!requestId){cart.splice(Number(b.dataset.cartremove),1);renderCart();}};
  $('finishSale').onclick=async()=>{if(!cart.length)return alert('Carrinho vazio');const btn=$('finishSale');btn.disabled=true;try{requestId ||= crypto.randomUUID();const {error}=await client.rpc('checkout_v2',{lines:cart.map(i=>({id:i.product.id,qty:i.quantity})),method:$('payment').value,rebate:Number($('discount').value),customer:null,request_id:requestId});if(error)throw error;cart=[];requestId=null;renderCart();await refresh();alert('Venda registrada');}catch(e){alert(e.message+' — confira o histórico antes de tentar outra venda.');}finally{btn.disabled=false;}};
  $('expenseForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const {error}=await client.from('expenses').insert({description:f.get('description'),amount:Number(f.get('amount')),expense_date:f.get('date')||localDay()});if(error)alert(error.message);else e.target.reset();await refresh();};
  $('movementsTable').onclick=async e=>{
    if(role!=='admin')return;
    const b=e.target.closest('[data-medit],[data-mdelete]');if(!b)return;
    const m=movements.find(x=>x.id===(b.dataset.medit||b.dataset.mdelete));if(!m||saleMovement(m))return;
    const del=Boolean(b.dataset.mdelete);let qty=m.quantity,kind=m.kind,note=m.note||'';
    if(del){if(!confirm('Excluir esta movimentação? O estoque será recalculado.'))return;}
    else{const k=prompt('Tipo: Entrada ou Saída',kind==='in'?'Entrada':'Saída');if(k===null)return;const t=k.trim().toLowerCase();kind=t==='entrada'?'in':['saída','saida'].includes(t)?'out':null;if(!kind)return alert('Tipo inválido.');const q=prompt('Quantidade:',qty);if(q===null)return;qty=Number(q);if(!Number.isSafeInteger(qty)||qty<1||qty>2147483647)return alert('Quantidade inválida.');note=prompt('Observação:',note);if(note===null)return;if(/^Venda\s*#/i.test(note.trim()))return alert('Observação reservada para vendas.');}
    b.disabled=true;try{const {error}=await client.rpc('correct_stock_movement',{mid:m.id,expected_kind:m.kind,expected_qty:m.quantity,expected_note:m.note??null,new_kind:kind,new_qty:qty,new_note:note,remove_row:del});if(error)throw error;await refresh();}catch(err){alert(err.message);await refresh();}finally{b.disabled=false;}
  };
  $('productsTable').onclick=async e=>{
    if(role!=='admin')return;
    const archive=e.target.closest('[data-archive]');
    if(archive){const p=products.find(x=>x.id===archive.dataset.archive);if(!p)return;
      if(cart.some(i=>i.product.id===p.id))return alert('Remova o produto do carrinho primeiro.');
      if(!confirm((p.archived?'Restaurar ':'Arquivar ')+p.name+'? O histórico e o estoque serão preservados.'))return;
      archive.disabled=true;try{const {error}=await client.rpc('set_product_archived',{pid:p.id,archived_value:!p.archived});if(error)throw error;await refresh();}catch(err){alert(err.message);}finally{archive.disabled=false;}return;}
    const del=e.target.closest('[data-delete]');
    if(del){
      const p=products.find(x=>x.id===del.dataset.delete);if(!p)return;
      if(cart.some(i=>i.product.id===p.id))return alert('Remova o produto do carrinho antes de excluir.');
      if(!confirm('Excluir definitivamente '+(p.name||'este produto sem nome')+'? Produtos com histórico não podem ser excluídos.'))return;
      del.disabled=true;
      try{const {error}=await client.rpc('delete_unused_product',{pid:p.id});if(error)throw error;await refresh();alert('Produto excluído.');}catch(err){alert('Não foi possível excluir: '+err.message);}finally{del.disabled=false;}
      return;
    }
    const edit=e.target.closest('[data-edit]');if(!edit)return;
    const p=products.find(x=>x.id===edit.dataset.edit);if(!p)return;
    const name=prompt('Nome do produto:',p.name);if(name===null)return;
    if(!name.trim())return alert('Informe um nome válido.');
    const price=prompt('Preço de venda:',p.price);if(price===null)return;
    const value=Number(price.trim().replace(',','.'));if(!price.trim()||!Number.isFinite(value)||value<0)return alert('Informe um preço válido.');
    const minimum=prompt('Estoque mínimo (quantidade para alerta de reposição):',p.minimum);if(minimum===null)return;
    const minValue=Number(minimum.trim().replace(',','.'));
    if(!minimum.trim()||!Number.isFinite(minValue)||minValue<0||!Number.isInteger(minValue))return alert('Informe um estoque mínimo inteiro, maior ou igual a zero.');
    const {error}=await client.from('products').update({name:name.trim(),price:value,minimum:minValue}).eq('id',p.id);if(error){alert(error.message);return;}await refresh();
  };
  function renderExtra(){const open=cash.find(c=>!c.closed_at);$('cashStatus').textContent=open?'Caixa aberto — fundo '+money(open.opening):'Caixa fechado';$('cashTable').innerHTML=table(['Abertura','Fundo','Contagem final'],cash.map(c=>[formatDate(c.created_at),money(c.opening),c.closing==null?'Aberto':money(c.closing)]));$('reportTable').innerHTML=table(['Data','Pagamento','Total'],sales.map(s=>[formatDate(s.sale_date),escapeHTML(s.payment_method),money(s.total)]));for(const id of ['productForm','movementForm','expenseForm','cashOpen','cashClose','backup'])$(id).classList.toggle('hidden',role!=='admin'); for(const id of ['productForm','movementForm','expenseForm'])$(id).closest('.panel').classList.toggle('hidden',role!=='admin'); $('cashValue').closest('label').classList.toggle('hidden',role!=='admin');}
  async function write(q){const {error}=await q;if(error){alert(error.message);return false;}await refresh();return true;}
  $('cashOpen').onclick=()=>write(client.from('cash_sessions').insert({opening:Number($('cashValue').value)}));$('cashClose').onclick=()=>{const c=cash.find(x=>!x.closed_at);if(c&&confirm('Fechar caixa?'))write(client.from('cash_sessions').update({closing:Number($('cashValue').value),closed_at:new Date().toISOString()}).eq('id',c.id).is('closed_at',null));};
  function change(){const total=cart.reduce((n,i)=>n+i.quantity*i.unit_price,0)-Number($('discount').value);$('change').textContent='Total com desconto: '+money(total)+' | Troco: '+money(Math.max(0,Number($('received').value)-total));} $('discount').oninput=$('received').oninput=change; $('cartTable').addEventListener('click',()=>setTimeout(change,0));$('addCart').addEventListener('click',change);
  $('pdf').onclick=()=>window.print();$('excel').onclick=()=>{const w=XLSX.utils.book_new();for(const [name,data] of Object.entries({Vendas:sales,Produtos:products,Movimentos:movements,Despesas:expenses}))XLSX.utils.book_append_sheet(w,XLSX.utils.json_to_sheet(data),name);XLSX.writeFile(w,'VJ-relatorio.xlsx');};$('backup').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({products,movements,sales,expenses,customers,debts,cash,items})],{type:'application/json'}));a.download='vj-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(console.warn);
})();
