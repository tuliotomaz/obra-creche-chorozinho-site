(function(){
  "use strict";

  var SUPABASE_URL = 'https://ivahlwvrwjrvvbwquykp.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_eZtoqGFCHqwNIFqIUpO0Yg_MmD4Vtur';

  if(!window.supabase){
    setConn('bad', 'Não foi possível carregar a biblioteca do Supabase (verifique sua conexão)');
    return;
  }
  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { db: { schema: 'creche' } });

  /* ---------------- Auth guard: só entra quem estiver logado ---------------- */
  var appRootEl = document.getElementById('app-root');
  var authReady = false;
  sb.auth.onAuthStateChange(function(event, session){
    if(!session){ window.location.href = '/'; return; }
    if(!authReady){ authReady = true; appRootEl.style.visibility = 'visible'; loadAll(); }
  });
  var logoutBtn = document.getElementById('btn-logout');
  if(logoutBtn) logoutBtn.addEventListener('click', function(){ sb.auth.signOut(); });

  var BRL = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
  function fmtBRL(n){ return BRL.format(Number(n)||0); }
  function fmtNum(n, casas){
    return (Number(n)||0).toLocaleString('pt-BR', { minimumFractionDigits: casas==null?2:casas, maximumFractionDigits: casas==null?2:casas });
  }
  function parseBRL(s){
    if(s===null || s===undefined || s==='') return 0;
    var cleaned = String(s).replace(/[^\d,.-]/g,'');
    if(cleaned.indexOf(',') > -1){ cleaned = cleaned.replace(/\./g,'').replace(',', '.'); }
    var v = parseFloat(cleaned);
    return isNaN(v) ? 0 : v;
  }
  function parseDateBR(s){
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s||'').trim());
    if(!m) return null;
    return m[3]+'-'+m[2]+'-'+m[1];
  }
  function fmtDateBR(iso){
    if(!iso) return '';
    var p = String(iso).slice(0,10).split('-');
    if(p.length!==3) return iso;
    return p[2]+'/'+p[1]+'/'+p[0];
  }
  var MESES = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
  function monthLabel(iso){
    if(!iso) return '';
    var p = String(iso).slice(0,10).split('-');
    var idx = parseInt(p[1],10)-1;
    if(idx<0||idx>11) return '';
    return MESES[idx] + '/' + p[0];
  }
  function escapeHtml(s){
    return String(s==null?'':s).replace(/[&<>"']/g, function(c){
      return c==='&'?'&amp;': c==='<'?'&lt;': c==='>'?'&gt;': c==='"'?'&quot;':'&#39;';
    });
  }

  function setConn(kind, text){
    var t = document.getElementById('conn-text');
    var d = document.getElementById('conn-dot');
    if(t) t.textContent = text;
    if(d){ d.classList.remove('warn','bad'); if(kind==='warn') d.classList.add('warn'); if(kind==='bad') d.classList.add('bad'); }
  }

  /* ---------------- State ---------------- */
  var parametros = { id:1, jornada_mensal_horas:220, adicional_hora_extra:0.36, quinzenas_no_mes:2 };
  var colaboradores = [];
  var folhas = [];
  var currentFolhaId = null;
  var folhaItens = [];
  var editingColabId = null;
  var editingItemId = null;

  function hoje(){ return new Date().toISOString().slice(0,10); }
  function colabAtivo(c){ return !c.termino_contrato || c.termino_contrato >= hoje(); }
  function valorHora(c){ return (Number(c.salario_mensal)||0) / (Number(parametros.jornada_mensal_horas)||220); }
  function valorHoraExtra(c){ return valorHora(c) * (1 + (Number(parametros.adicional_hora_extra)||0)); }
  function valorQuinzena(c){ return (Number(c.salario_mensal)||0) / (Number(parametros.quinzenas_no_mes)||2); }

  async function loadAll(){
    setConn('warn', 'Carregando…');
    var pRes = await sb.from('folha_parametros').select('*').eq('id',1).maybeSingle();
    var cRes = await sb.from('colaboradores').select('*').order('nome',{ascending:true});
    var fRes = await sb.from('folhas').select('*').order('mes_ano',{ascending:false}).order('quinzena',{ascending:false});
    if(cRes.error || fRes.error){
      setConn('bad', 'Erro ao carregar dados: ' + ((cRes.error||fRes.error).message));
      return;
    }
    if(pRes.data) parametros = pRes.data;
    colaboradores = cRes.data || [];
    folhas = fRes.data || [];
    setConn('ok', 'Conectado · gravação automática');
    renderAll();
  }

  async function loadFolhaItens(id){
    if(!id){ folhaItens = []; renderFolhaPanel(); return; }
    var res = await sb.from('folha_itens').select('*').eq('folha_id', id).order('id',{ascending:true});
    if(res.error){ setConn('bad', 'Erro ao carregar itens da folha: ' + res.error.message); return; }
    folhaItens = res.data || [];
    renderFolhaPanel();
  }

  function renderAll(){
    renderColabTable();
    populateFolhaSelect();
    renderParametrosForm();
    populateItemColabSelect();
    var note = document.getElementById('last-updated-note');
    if(note) note.textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR');
  }

  /* ---------------- Colaboradores: filter/render ---------------- */
  function getFilteredColab(){
    var q = (document.getElementById('filter-colab-search').value||'').trim().toLowerCase();
    var status = document.getElementById('filter-colab-status').value;
    var tipo = document.getElementById('filter-colab-tipo').value;
    return colaboradores.filter(function(c){
      var nome=(c.nome||'').toLowerCase(), funcao=(c.funcao||'').toLowerCase();
      var matchesQ = !q || nome.indexOf(q)>-1 || funcao.indexOf(q)>-1;
      var ativo = colabAtivo(c);
      var matchesStatus = !status || (status==='ativo'?ativo:!ativo);
      var matchesTipo = !tipo || c.tipo===tipo;
      return matchesQ && matchesStatus && matchesTipo;
    }).sort(function(a,b){ return (a.nome||'').localeCompare(b.nome||'','pt-BR'); });
  }

  function tipoBadge(tipo){
    var span = document.createElement('span'); span.className='tipo-badge ' + (tipo==='Terceirizado'?'terceirizado':'proprio');
    span.textContent = tipo || 'Próprio';
    return span;
  }

  function buildColabRow(c){
    var tr = document.createElement('tr');
    var tdNome = document.createElement('td'); tdNome.textContent = c.nome || '';
    var tdFuncao = document.createElement('td'); tdFuncao.textContent = c.funcao || '';
    var tdTipo = document.createElement('td'); tdTipo.appendChild(tipoBadge(c.tipo));
    var tdSalario = document.createElement('td'); tdSalario.className='col-valor'; tdSalario.textContent = fmtBRL(c.salario_mensal);
    var tdQuinzena = document.createElement('td'); tdQuinzena.className='col-valor'; tdQuinzena.textContent = fmtBRL(valorQuinzena(c));
    var tdHE = document.createElement('td'); tdHE.className='col-valor'; tdHE.textContent = fmtBRL(valorHoraExtra(c));
    var tdPix = document.createElement('td'); tdPix.textContent = c.chave_pix || '';
    var tdContrato = document.createElement('td');
    tdContrato.textContent = (c.inicio_contrato?fmtDateBR(c.inicio_contrato):'—') + ' – ' + (c.termino_contrato?fmtDateBR(c.termino_contrato):'sem término');
    var tdStatus = document.createElement('td');
    var pill = document.createElement('span'); pill.className='status-pill ' + (colabAtivo(c)?'ativo':'inativo'); pill.textContent = colabAtivo(c)?'Ativo':'Inativo';
    tdStatus.appendChild(pill);
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar colaborador'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEditColab(c); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover colaborador'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir este colaborador? Isso não afeta folhas já lançadas.')) deleteColab(c.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdNome,tdFuncao,tdTipo,tdSalario,tdQuinzena,tdHE,tdPix,tdContrato,tdStatus,tdAct].forEach(function(td){ tr.appendChild(td); });
    return tr;
  }

  function renderColabTable(){
    var rows = getFilteredColab();
    var tbody = document.getElementById('tbody-colaboradores');
    tbody.innerHTML = '';
    if(!rows.length){
      tbody.innerHTML = '<tr><td colspan="10" class="empty-note">Nenhum colaborador encontrado.</td></tr>';
    } else {
      rows.forEach(function(c){ tbody.appendChild(buildColabRow(c)); });
    }
    document.getElementById('colab-count').textContent = rows.length + ' de ' + colaboradores.length + ' colaboradores';
    var ativos = colaboradores.filter(colabAtivo).length;
    var folhaMensal = colaboradores.filter(colabAtivo).reduce(function(a,c){ return a+(Number(c.salario_mensal)||0); },0);
    document.getElementById('colab-summary').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Colaboradores</div><div class="kpi-value tabular">'+colaboradores.length+'</div><div class="kpi-foot">cadastrados no total</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Ativos</div><div class="kpi-value tabular good">'+ativos+'</div><div class="kpi-foot">com contrato vigente</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Folha mensal (ativos)</div><div class="kpi-value tabular">'+fmtBRL(folhaMensal)+'</div><div class="kpi-foot">soma dos salários mensais</div></div>';
  }

  function populateItemColabSelect(){
    var sel = document.getElementById('new-item-colab');
    var jaNaFolha = {}; folhaItens.forEach(function(it){ if(it.colaborador_id) jaNaFolha[it.colaborador_id]=true; });
    var disponiveis = colaboradores.filter(function(c){ return !jaNaFolha[c.id]; }).sort(function(a,b){ return (a.nome||'').localeCompare(b.nome||'','pt-BR'); });
    sel.innerHTML = '<option value="">Selecione…</option>' + disponiveis.map(function(c){
      return '<option value="'+c.id+'">'+c.nome.replace(/</g,'&lt;')+(c.funcao?' — '+c.funcao.replace(/</g,'&lt;'):'')+'</option>';
    }).join('');
  }

  /* ---------------- Parâmetros ---------------- */
  function renderParametrosForm(){
    document.getElementById('param-jornada').value = fmtNum(parametros.jornada_mensal_horas, 0);
    document.getElementById('param-adicional').value = fmtNum((Number(parametros.adicional_hora_extra)||0)*100, 0);
    document.getElementById('param-quinzenas').value = fmtNum(parametros.quinzenas_no_mes, 0);
  }

  /* ---------------- Folha: select / render ---------------- */
  function folhaLabel(f){
    return (f.quinzena===1?'1ª':'2ª') + ' quinzena · ' + monthLabel(f.mes_ano);
  }

  function populateFolhaSelect(){
    var sel = document.getElementById('select-folha');
    var cur = currentFolhaId;
    sel.innerHTML = '<option value="">Selecione uma folha…</option>' + folhas.map(function(f){
      return '<option value="'+f.id+'">'+folhaLabel(f)+'</option>';
    }).join('');
    if(cur && folhas.some(function(f){ return f.id===cur; })){
      sel.value = String(cur);
    } else {
      currentFolhaId = null;
    }
    renderFolhaToggle();
  }

  function renderFolhaToggle(){
    var hasFolha = !!currentFolhaId;
    document.getElementById('folha-empty').hidden = hasFolha;
    document.getElementById('folha-content').hidden = !hasFolha;
    document.getElementById('btn-delete-folha').hidden = !hasFolha;
  }

  function itemCalc(it){
    var totalHE = (Number(it.qtd_horas_extras)||0) * (Number(it.valor_hora_extra)||0);
    var base = (it.tipo==='Terceirizado') ? 0 : (Number(it.valor_quinzena)||0);
    var bruto = base + totalHE - (Number(it.desconto_faltas)||0) - (Number(it.descontos)||0) + (Number(it.acrescimos)||0);
    var liquido = bruto - (Number(it.vale)||0);
    return { totalHE: totalHE, bruto: bruto, liquido: liquido };
  }

  function buildItemRow(it){
    var calc = itemCalc(it);
    var tr = document.createElement('tr');
    var tdColab = document.createElement('td'); tdColab.className='colaborador-cell';
    var nomeDiv = document.createElement('div'); nomeDiv.className='colaborador-nome'; nomeDiv.textContent = it.nome || '';
    var funcaoDiv = document.createElement('div'); funcaoDiv.className='colaborador-funcao'; funcaoDiv.textContent = it.funcao || '';
    tdColab.appendChild(nomeDiv); tdColab.appendChild(funcaoDiv);
    var tdVQ = document.createElement('td'); tdVQ.className='col-valor'; tdVQ.textContent = it.tipo==='Terceirizado' ? '—' : fmtBRL(it.valor_quinzena);
    var tdQtdHE = document.createElement('td'); tdQtdHE.className='col-valor'; tdQtdHE.textContent = fmtNum(it.qtd_horas_extras, 2);
    var tdTotalHE = document.createElement('td'); tdTotalHE.className='col-valor'; tdTotalHE.textContent = fmtBRL(calc.totalHE);
    var tdFaltas = document.createElement('td'); tdFaltas.className='col-valor'; tdFaltas.textContent = fmtNum(it.faltas, 0);
    var tdDescFaltas = document.createElement('td'); tdDescFaltas.className='col-valor'; tdDescFaltas.textContent = fmtBRL(it.desconto_faltas);
    var tdAcrescimos = document.createElement('td'); tdAcrescimos.className='col-valor'; tdAcrescimos.textContent = fmtBRL(it.acrescimos);
    var tdTotal = document.createElement('td'); tdTotal.className='col-valor'; tdTotal.style.fontWeight='800'; tdTotal.textContent = fmtBRL(calc.liquido);
    var tdPago = document.createElement('td'); tdPago.className='col-pago';
    var checkbox = document.createElement('input'); checkbox.type='checkbox'; checkbox.className='pago-checkbox'; checkbox.checked = !!it.pago;
    checkbox.title = 'Marcar como pago';
    checkbox.addEventListener('change', function(){ togglePago(it); });
    tdPago.appendChild(checkbox);
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar item'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEditItem(it); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover da folha'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Remover este colaborador desta folha?')) deleteItem(it.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdColab,tdVQ,tdQtdHE,tdTotalHE,tdFaltas,tdDescFaltas,tdAcrescimos,tdTotal,tdPago,tdAct].forEach(function(td){ tr.appendChild(td); });
    tr.classList.add('row-clickable');
    tr.title = 'Toque para editar';
    tr.addEventListener('click', function(e){
      if(e.target.closest('.actions-cell') || e.target.closest('.col-pago')) return;
      openEditItem(it);
    });
    return tr;
  }

  function renderFolhaPanel(){
    renderFolhaToggle();
    if(!currentFolhaId) return;
    var f = folhas.find(function(x){ return x.id===currentFolhaId; });
    document.getElementById('folha-titulo').textContent = f ? folhaLabel(f) + (f.data_pagamento ? ' · Pagamento em ' + fmtDateBR(f.data_pagamento) : '') : '';

    var tbody = document.getElementById('tbody-folha-itens');
    tbody.innerHTML = '';
    if(!folhaItens.length){
      tbody.innerHTML = '<tr><td colspan="15" class="empty-note">Nenhum colaborador nesta folha ainda.</td></tr>';
    } else {
      folhaItens.slice().sort(function(a,b){ return (a.nome||'').localeCompare(b.nome||'','pt-BR'); }).forEach(function(it){ tbody.appendChild(buildItemRow(it)); });
    }

    var totalBruto=0, totalVale=0, totalLiquido=0, pendentes=0;
    folhaItens.forEach(function(it){ var c=itemCalc(it); totalBruto+=c.bruto; totalVale+=Number(it.vale)||0; totalLiquido+=c.liquido; if(!it.pago) pendentes++; });
    document.getElementById('folha-total-liquido').textContent = fmtBRL(totalLiquido);
    document.getElementById('folha-summary').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Colaboradores na folha</div><div class="kpi-value tabular">'+folhaItens.length+'</div><div class="kpi-foot">itens lançados</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Total bruto</div><div class="kpi-value tabular">'+fmtBRL(totalBruto)+'</div><div class="kpi-foot">antes dos vales</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Total em vales</div><div class="kpi-value tabular">'+fmtBRL(totalVale)+'</div><div class="kpi-foot">já adiantado</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Total a pagar</div><div class="kpi-value tabular">'+fmtBRL(totalLiquido)+'</div><div class="kpi-foot">'+(pendentes? pendentes+' pendente(s) de pagamento' : 'tudo pago')+'</div></div>';

    renderFuncaoChart();
    populateItemColabSelect();
  }

  function funcaoBreakdown(){
    var porFuncao = {};
    folhaItens.forEach(function(it){
      var f2 = it.funcao || 'Sem função';
      if(!porFuncao[f2]) porFuncao[f2] = { qtd:0, total:0 };
      porFuncao[f2].qtd++;
      porFuncao[f2].total += itemCalc(it).liquido;
    });
    return Object.keys(porFuncao).map(function(f2){ return { funcao:f2, qtd:porFuncao[f2].qtd, total:porFuncao[f2].total }; })
      .sort(function(a,b){ return b.total - a.total; });
  }

  function renderFuncaoChart(){
    var container = document.getElementById('chart-funcao');
    var dist = funcaoBreakdown();
    container.innerHTML = '';
    if(!dist.length){
      var e = document.createElement('div'); e.className='empty-note'; e.textContent='Sem dados ainda.'; container.appendChild(e); return;
    }
    var max = Math.max.apply(null, dist.map(function(d){ return d.total; })) || 1;
    dist.forEach(function(d){
      var row = document.createElement('div'); row.className='bar-row';
      var lbl = document.createElement('div'); lbl.className='bar-label'; lbl.title = d.funcao; lbl.textContent = d.funcao;
      var track = document.createElement('div'); track.className='bar-track';
      var fill = document.createElement('div'); fill.className='bar-fill';
      track.appendChild(fill);
      var val = document.createElement('div'); val.className='bar-value'; val.textContent = fmtBRL(d.total);
      var count = document.createElement('span'); count.className='bar-count'; count.textContent = d.qtd + (d.qtd===1?' colaborador':' colaboradores');
      val.appendChild(count);
      row.appendChild(lbl); row.appendChild(track); row.appendChild(val);
      container.appendChild(row);
      (function(d, fill){ requestAnimationFrame(function(){ fill.style.width = Math.max(2, d.total/max*100)+'%'; }); })(d, fill);
    });
  }

  async function togglePago(it){
    var res = await sb.from('folha_itens').update({ pago: !it.pago }).eq('id', it.id);
    if(res.error){ alert('Erro ao atualizar status: ' + res.error.message); return; }
    await loadFolhaItens(currentFolhaId);
  }

  /* ---------------- CRUD: Colaboradores ---------------- */
  async function addColab(payload){
    var res = await sb.from('colaboradores').insert(payload);
    if(res.error){ alert('Erro ao adicionar colaborador: ' + res.error.message); return false; }
    await loadAll();
    return true;
  }
  async function updateColab(id, payload){
    var res = await sb.from('colaboradores').update(payload).eq('id', id);
    if(res.error){ alert('Erro ao salvar colaborador: ' + res.error.message); return false; }
    await loadAll();
    return true;
  }
  async function deleteColab(id){
    var res = await sb.from('colaboradores').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir colaborador: ' + res.error.message); return; }
    await loadAll();
  }

  /* ---------------- CRUD: Folhas ---------------- */
  async function addFolha(payload){
    var res = await sb.from('folhas').insert(payload).select().single();
    if(res.error){ alert('Erro ao criar folha: ' + res.error.message); return null; }
    return res.data;
  }
  async function deleteFolha(id){
    var res = await sb.from('folhas').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir folha: ' + res.error.message); return; }
    currentFolhaId = null;
    folhaItens = [];
    await loadAll();
    renderFolhaPanel();
  }

  /* ---------------- CRUD: Folha itens ---------------- */
  async function addItem(payload){
    var res = await sb.from('folha_itens').insert(payload);
    if(res.error){ alert('Erro ao adicionar colaborador à folha: ' + res.error.message); return false; }
    await loadFolhaItens(currentFolhaId);
    return true;
  }
  async function updateItem(id, payload){
    var res = await sb.from('folha_itens').update(payload).eq('id', id);
    if(res.error){ alert('Erro ao salvar item: ' + res.error.message); return false; }
    await loadFolhaItens(currentFolhaId);
    return true;
  }
  async function deleteItem(id){
    var res = await sb.from('folha_itens').delete().eq('id', id);
    if(res.error){ alert('Erro ao remover item: ' + res.error.message); return; }
    await loadFolhaItens(currentFolhaId);
  }

  /* ---------------- Tabs ---------------- */
  var appRoot = document.getElementById('app-root');
  document.querySelectorAll('.tab-btn').forEach(function(btn){
    btn.addEventListener('click', function(){ appRoot.dataset.tab = btn.dataset.tabTarget; });
  });

  /* ---------------- Colaboradores: filters ---------------- */
  document.getElementById('filter-colab-search').addEventListener('input', renderColabTable);
  document.getElementById('filter-colab-status').addEventListener('change', renderColabTable);
  document.getElementById('filter-colab-tipo').addEventListener('change', renderColabTable);

  /* ---------------- Colaboradores: add modal ---------------- */
  var modalAddColab = document.getElementById('modal-add-colab');
  document.getElementById('btn-open-add-colab').addEventListener('click', function(){
    ['new-colab-nome','new-colab-funcao','new-colab-salario','new-colab-pix','new-colab-banco','new-colab-inicio','new-colab-termino','new-colab-obs'].forEach(function(id){ document.getElementById(id).value=''; });
    document.getElementById('new-colab-tipo').value = 'Próprio';
    modalAddColab.showModal();
    document.getElementById('new-colab-nome').focus();
  });
  document.getElementById('close-modal-colab').addEventListener('click', function(){ modalAddColab.close(); });
  document.getElementById('cancel-add-colab').addEventListener('click', function(){ modalAddColab.close(); });
  modalAddColab.addEventListener('click', function(e){ if(e.target===modalAddColab) modalAddColab.close(); });
  document.getElementById('btn-add-colab').addEventListener('click', async function(){
    var nome = document.getElementById('new-colab-nome').value.trim();
    if(!nome){ alert('Informe o nome do colaborador.'); return; }
    var ok = await addColab({
      nome: nome,
      funcao: document.getElementById('new-colab-funcao').value.trim() || null,
      tipo: document.getElementById('new-colab-tipo').value,
      salario_mensal: parseBRL(document.getElementById('new-colab-salario').value),
      chave_pix: document.getElementById('new-colab-pix').value.trim() || null,
      banco: document.getElementById('new-colab-banco').value.trim() || null,
      inicio_contrato: parseDateBR(document.getElementById('new-colab-inicio').value),
      termino_contrato: parseDateBR(document.getElementById('new-colab-termino').value),
      observacoes: document.getElementById('new-colab-obs').value.trim() || null
    });
    if(ok) modalAddColab.close();
  });

  /* ---------------- Colaboradores: edit modal ---------------- */
  var modalEditColab = document.getElementById('modal-edit-colab');
  function openEditColab(c){
    editingColabId = c.id;
    document.getElementById('edit-colab-nome').value = c.nome || '';
    document.getElementById('edit-colab-funcao').value = c.funcao || '';
    document.getElementById('edit-colab-tipo').value = c.tipo || 'Próprio';
    document.getElementById('edit-colab-salario').value = fmtNum(c.salario_mensal);
    document.getElementById('edit-colab-pix').value = c.chave_pix || '';
    document.getElementById('edit-colab-banco').value = c.banco || '';
    document.getElementById('edit-colab-inicio').value = fmtDateBR(c.inicio_contrato);
    document.getElementById('edit-colab-termino').value = fmtDateBR(c.termino_contrato);
    document.getElementById('edit-colab-obs').value = c.observacoes || '';
    modalEditColab.showModal();
  }
  document.getElementById('close-modal-edit-colab').addEventListener('click', function(){ modalEditColab.close(); });
  document.getElementById('cancel-edit-colab').addEventListener('click', function(){ modalEditColab.close(); });
  modalEditColab.addEventListener('click', function(e){ if(e.target===modalEditColab) modalEditColab.close(); });
  document.getElementById('btn-save-edit-colab').addEventListener('click', async function(){
    var nome = document.getElementById('edit-colab-nome').value.trim();
    if(!nome){ alert('Informe o nome do colaborador.'); return; }
    var ok = await updateColab(editingColabId, {
      nome: nome,
      funcao: document.getElementById('edit-colab-funcao').value.trim() || null,
      tipo: document.getElementById('edit-colab-tipo').value,
      salario_mensal: parseBRL(document.getElementById('edit-colab-salario').value),
      chave_pix: document.getElementById('edit-colab-pix').value.trim() || null,
      banco: document.getElementById('edit-colab-banco').value.trim() || null,
      inicio_contrato: parseDateBR(document.getElementById('edit-colab-inicio').value),
      termino_contrato: parseDateBR(document.getElementById('edit-colab-termino').value),
      observacoes: document.getElementById('edit-colab-obs').value.trim() || null
    });
    if(ok) modalEditColab.close();
  });
  document.getElementById('btn-delete-edit-colab').addEventListener('click', async function(){
    if(!confirm('Excluir este colaborador? Isso não afeta folhas já lançadas.')) return;
    await deleteColab(editingColabId);
    modalEditColab.close();
  });

  /* ---------------- Folha: select / nova / excluir ---------------- */
  document.getElementById('select-folha').addEventListener('change', function(){
    currentFolhaId = this.value ? Number(this.value) : null;
    renderFolhaToggle();
    loadFolhaItens(currentFolhaId);
  });

  var modalAddFolha = document.getElementById('modal-add-folha');
  document.getElementById('btn-open-add-folha').addEventListener('click', function(){
    document.getElementById('new-folha-quinzena').value = '1';
    document.getElementById('new-folha-mesano').value = new Date().toISOString().slice(0,7);
    document.getElementById('new-folha-pagamento').value = '';
    document.getElementById('new-folha-obs').value = '';
    modalAddFolha.showModal();
  });
  document.getElementById('close-modal-folha').addEventListener('click', function(){ modalAddFolha.close(); });
  document.getElementById('cancel-add-folha').addEventListener('click', function(){ modalAddFolha.close(); });
  modalAddFolha.addEventListener('click', function(e){ if(e.target===modalAddFolha) modalAddFolha.close(); });
  document.getElementById('btn-add-folha').addEventListener('click', async function(){
    var mesano = document.getElementById('new-folha-mesano').value;
    if(!mesano){ alert('Informe o mês/ano da folha.'); return; }
    var novo = await addFolha({
      obra: 'Creche Chorozinho',
      quinzena: Number(document.getElementById('new-folha-quinzena').value),
      mes_ano: mesano + '-01',
      data_pagamento: parseDateBR(document.getElementById('new-folha-pagamento').value),
      observacoes: document.getElementById('new-folha-obs').value.trim() || null
    });
    if(novo){
      modalAddFolha.close();
      await loadAll();
      currentFolhaId = novo.id;
      document.getElementById('select-folha').value = String(novo.id);
      renderFolhaToggle();
      await loadFolhaItens(novo.id);
    }
  });

  document.getElementById('btn-delete-folha').addEventListener('click', async function(){
    if(!currentFolhaId) return;
    if(!confirm('Excluir esta folha e todos os seus itens? Esta ação não pode ser desfeita.')) return;
    await deleteFolha(currentFolhaId);
  });

  /* ---------------- Relatório PDF (folha quinzenal) ---------------- */
  function pdfKpiHtml(kpis){
    return '<div class="pdf-kpis">' + kpis.map(function(k){
      return '<div class="pdf-kpi'+(k.tone?' tone-'+k.tone:'')+'"><div class="l">'+escapeHtml(k.label)+'</div><div class="v">'+k.value+'</div></div>';
    }).join('') + '</div>';
  }

  function pdfFuncaoBarsHtml(dist){
    if(!dist.length) return '<div style="font-size:11px;color:#8b897f;">Sem dados de função.</div>';
    var total = dist.reduce(function(a,d){ return a+d.total; }, 0) || 1;
    var max = Math.max.apply(null, dist.map(function(d){ return d.total; })) || 1;
    var bars = dist.map(function(d){
      var pct = d.total/total*100;
      var widthPct = Math.max(3, d.total/max*100);
      return '<div class="pdf-catbar-row">' +
        '<div class="pdf-catbar-label">'+escapeHtml(d.funcao)+'</div>' +
        '<div class="pdf-catbar-track"><div class="pdf-catbar-fill" style="width:'+widthPct+'%"></div></div>' +
        '<div class="pdf-catbar-value">'+fmtBRL(d.total)+' <span style="color:#8b897f;font-weight:500;">('+d.qtd+' '+(d.qtd===1?'colab.':'colabs.')+')</span></div>' +
      '</div>';
    }).join('');
    var rows = dist.map(function(d){
      var pct = d.total/total*100;
      return '<tr><td>'+escapeHtml(d.funcao)+'</td><td class="valcell">'+d.qtd+'</td><td class="valcell">'+fmtBRL(d.total)+'</td><td class="valcell" style="font-weight:500;color:#57564f;">'+pct.toFixed(1)+'%</td></tr>';
    }).join('');
    return '<div class="pdf-catbars">'+bars+'</div>' +
      '<table><thead><tr><th>Função</th><th style="text-align:right;">Colaboradores</th><th style="text-align:right;">Total a pagar</th><th style="text-align:right;">% do total</th></tr></thead><tbody>'+rows+'</tbody></table>';
  }

  function buildFolhaPdfReport(){
    var f = folhas.find(function(x){ return x.id===currentFolhaId; });
    if(!f) return;
    var totalBruto=0, totalVale=0, totalLiquido=0, pendentes=0;
    folhaItens.forEach(function(it){ var c=itemCalc(it); totalBruto+=c.bruto; totalVale+=Number(it.vale)||0; totalLiquido+=c.liquido; if(!it.pago) pendentes++; });
    var dist = funcaoBreakdown();

    var ledgerColgroup = '<colgroup>' +
      '<col style="width:15%"><col style="width:11%"><col style="width:7%">' +
      '<col style="width:6%"><col style="width:7%"><col style="width:6%">' +
      '<col style="width:7%"><col style="width:7%"><col style="width:19%">' +
      '<col style="width:8%"><col style="width:7%">' +
      '</colgroup>';
    var ledgerHead = '<tr><th>Colaborador</th><th>Função</th><th style="text-align:right;">Quinzena</th><th style="text-align:right;">Qtd. HE</th><th style="text-align:right;">Total HE</th><th style="text-align:right;">Faltas</th><th style="text-align:right;">Desc. Faltas</th><th style="text-align:right;">Acréscimos</th><th>Observações</th><th style="text-align:right;">Total a Pagar</th><th>Status</th></tr>';
    var itensOrdenados = folhaItens.slice().sort(function(a,b){ return (a.nome||'').localeCompare(b.nome||'','pt-BR'); });
    var ledgerRows = itensOrdenados.map(function(it){
      var c = itemCalc(it);
      var vq = it.tipo==='Terceirizado' ? '—' : fmtBRL(it.valor_quinzena);
      var statusCls = it.pago ? 'pdf-status-pago' : 'pdf-status-pendente';
      var statusTxt = it.pago ? 'Pago' : 'Pendente';
      var obs = it.observacoes ? escapeHtml(it.observacoes) : '<span style="color:#b3b1a6;">—</span>';
      return '<tr><td>'+escapeHtml(it.nome)+'</td><td>'+escapeHtml(it.funcao||'')+'</td><td class="valcell">'+vq+'</td><td class="valcell">'+fmtNum(it.qtd_horas_extras,2)+'</td><td class="valcell">'+fmtBRL(c.totalHE)+'</td><td class="valcell">'+fmtNum(it.faltas,0)+'</td><td class="valcell">'+fmtBRL(it.desconto_faltas)+'</td><td class="valcell">'+fmtBRL(it.acrescimos)+'</td><td class="obscell">'+obs+'</td><td class="valcell" style="font-weight:800;">'+fmtBRL(c.liquido)+'</td><td class="'+statusCls+'" style="font-weight:700;">'+statusTxt+'</td></tr>';
    }).join('');

    var html = '';
    html += '<div class="pdf-cover">';
    html += '<div><div class="pdf-cover-brand">🏗️ Obra Creche Chorozinho</div><h1>Relatório de Folha de Pagamento</h1><div class="pdf-sub">'+escapeHtml(folhaLabel(f))+(f.data_pagamento?' · Pagamento em '+fmtDateBR(f.data_pagamento):'')+' · '+folhaItens.length+' colaborador(es)</div></div>';
    var agora = new Date();
    html += '<div class="pdf-meta">Gerado em<br>'+agora.toLocaleDateString('pt-BR')+' às '+agora.toLocaleTimeString('pt-BR')+'</div>';
    html += '</div>';

    html += pdfKpiHtml([
      {label:'Colaboradores', value: String(folhaItens.length), tone:''},
      {label:'Total bruto', value: fmtBRL(totalBruto), tone:''},
      {label:'Total a pagar', value: fmtBRL(totalLiquido), tone:'accent'},
      {label:'Pendentes de pagamento', value: String(pendentes), tone: pendentes>0?'crit':'good'}
    ]);

    html += '<div class="pdf-section"><div class="pdf-section-title">Distribuição por função</div>' + pdfFuncaoBarsHtml(dist) + '</div>';

    html += '<div class="pdf-detail-page"><div class="pdf-section-title">Colaboradores da folha</div>';
    html += ledgerRows ? ('<table>'+ledgerColgroup+'<thead>'+ledgerHead+'</thead><tbody>'+ledgerRows+'</tbody></table>') : '<div style="font-size:11px;color:#8b897f;">Nenhum colaborador nesta folha.</div>';
    html += '</div>';

    html += '<div class="pdf-footer"><span>Relatório gerado automaticamente pelo sistema de folha de pagamento.</span><span>Obra Creche Chorozinho · CE — Creche</span></div>';

    document.getElementById('pdf-report').innerHTML = html;
  }

  document.getElementById('btn-open-pdf-folha').addEventListener('click', function(){
    if(!currentFolhaId){ alert('Selecione uma folha primeiro.'); return; }
    buildFolhaPdfReport();
    setTimeout(function(){ window.print(); }, 80);
  });

  /* ---------------- Folha itens: add modal ---------------- */
  var modalAddItem = document.getElementById('modal-add-item');
  document.getElementById('btn-open-add-item').addEventListener('click', function(){
    if(!currentFolhaId){ alert('Selecione ou crie uma folha primeiro.'); return; }
    populateItemColabSelect();
    document.getElementById('new-item-colab').value = '';
    ['new-item-valorquinzena','new-item-qtdhe','new-item-faltas','new-item-descfaltas','new-item-descontos','new-item-acrescimos','new-item-vale','new-item-obs'].forEach(function(id){ document.getElementById(id).value=''; });
    document.getElementById('new-item-pago').checked = false;
    modalAddItem.showModal();
  });
  document.getElementById('close-modal-item').addEventListener('click', function(){ modalAddItem.close(); });
  document.getElementById('cancel-add-item').addEventListener('click', function(){ modalAddItem.close(); });
  modalAddItem.addEventListener('click', function(e){ if(e.target===modalAddItem) modalAddItem.close(); });
  document.getElementById('new-item-colab').addEventListener('change', function(){
    var selectedId = this.value;
    var c = colaboradores.find(function(x){ return String(x.id)===selectedId; });
    if(!c){ document.getElementById('new-item-valorquinzena').value=''; return; }
    document.getElementById('new-item-valorquinzena').value = fmtNum(valorQuinzena(c));
  });
  document.getElementById('btn-add-item').addEventListener('click', async function(){
    var colabId = document.getElementById('new-item-colab').value;
    if(!colabId){ alert('Selecione um colaborador.'); return; }
    var c = colaboradores.find(function(x){ return String(x.id)===colabId; });
    var ok = await addItem({
      folha_id: currentFolhaId,
      colaborador_id: c.id,
      nome: c.nome,
      funcao: c.funcao,
      tipo: c.tipo,
      valor_quinzena: parseBRL(document.getElementById('new-item-valorquinzena').value),
      qtd_horas_extras: parseBRL(document.getElementById('new-item-qtdhe').value),
      valor_hora_extra: valorHoraExtra(c),
      faltas: parseBRL(document.getElementById('new-item-faltas').value),
      desconto_faltas: parseBRL(document.getElementById('new-item-descfaltas').value),
      descontos: parseBRL(document.getElementById('new-item-descontos').value),
      acrescimos: parseBRL(document.getElementById('new-item-acrescimos').value),
      vale: parseBRL(document.getElementById('new-item-vale').value),
      pago: document.getElementById('new-item-pago').checked,
      observacoes: document.getElementById('new-item-obs').value.trim() || null
    });
    if(ok) modalAddItem.close();
  });

  /* ---------------- Folha itens: edit modal ---------------- */
  var modalEditItem = document.getElementById('modal-edit-item');
  function openEditItem(it){
    editingItemId = it.id;
    document.getElementById('edit-item-nome').value = it.nome + (it.funcao?' — '+it.funcao:'');
    document.getElementById('edit-item-valorquinzena').value = fmtNum(it.valor_quinzena);
    document.getElementById('edit-item-qtdhe').value = fmtNum(it.qtd_horas_extras, 2);
    document.getElementById('edit-item-faltas').value = fmtNum(it.faltas, 0);
    document.getElementById('edit-item-descfaltas').value = fmtNum(it.desconto_faltas);
    document.getElementById('edit-item-descontos').value = fmtNum(it.descontos);
    document.getElementById('edit-item-acrescimos').value = fmtNum(it.acrescimos);
    document.getElementById('edit-item-vale').value = fmtNum(it.vale);
    document.getElementById('edit-item-pago').checked = !!it.pago;
    document.getElementById('edit-item-obs').value = it.observacoes || '';
    modalEditItem.showModal();
  }
  document.getElementById('close-modal-edit-item').addEventListener('click', function(){ modalEditItem.close(); });
  document.getElementById('cancel-edit-item').addEventListener('click', function(){ modalEditItem.close(); });
  modalEditItem.addEventListener('click', function(e){ if(e.target===modalEditItem) modalEditItem.close(); });
  document.getElementById('btn-save-edit-item').addEventListener('click', async function(){
    var ok = await updateItem(editingItemId, {
      valor_quinzena: parseBRL(document.getElementById('edit-item-valorquinzena').value),
      qtd_horas_extras: parseBRL(document.getElementById('edit-item-qtdhe').value),
      faltas: parseBRL(document.getElementById('edit-item-faltas').value),
      desconto_faltas: parseBRL(document.getElementById('edit-item-descfaltas').value),
      descontos: parseBRL(document.getElementById('edit-item-descontos').value),
      acrescimos: parseBRL(document.getElementById('edit-item-acrescimos').value),
      vale: parseBRL(document.getElementById('edit-item-vale').value),
      pago: document.getElementById('edit-item-pago').checked,
      observacoes: document.getElementById('edit-item-obs').value.trim() || null
    });
    if(ok) modalEditItem.close();
  });
  document.getElementById('btn-delete-edit-item').addEventListener('click', async function(){
    if(!confirm('Remover este colaborador desta folha?')) return;
    await deleteItem(editingItemId);
    modalEditItem.close();
  });

  /* ---------------- Parâmetros ---------------- */
  document.getElementById('btn-save-param').addEventListener('click', async function(){
    var jornada = parseBRL(document.getElementById('param-jornada').value) || 220;
    var adicionalPct = parseBRL(document.getElementById('param-adicional').value) || 0;
    var quinzenas = parseBRL(document.getElementById('param-quinzenas').value) || 2;
    var res = await sb.from('folha_parametros').update({
      jornada_mensal_horas: jornada,
      adicional_hora_extra: adicionalPct/100,
      quinzenas_no_mes: quinzenas
    }).eq('id',1);
    if(res.error){ alert('Erro ao salvar parâmetros: ' + res.error.message); return; }
    await loadAll();
    alert('Parâmetros salvos. Folhas já lançadas mantêm os valores calculados no momento do lançamento.');
  });

  /* ---------------- Realtime: reload (debounced) when anyone changes data ---------------- */
  var realtimeTimer = null;
  function scheduleReload(){
    clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(function(){
      loadAll();
      if(currentFolhaId) loadFolhaItens(currentFolhaId);
    }, 500);
  }
  sb.channel('creche:colaboradores').on('postgres_changes', {event:'*', schema:'creche', table:'colaboradores'}, scheduleReload).subscribe();
  sb.channel('creche:folhas').on('postgres_changes', {event:'*', schema:'creche', table:'folhas'}, scheduleReload).subscribe();
  sb.channel('creche:folha_itens').on('postgres_changes', {event:'*', schema:'creche', table:'folha_itens'}, scheduleReload).subscribe();
  sb.channel('creche:folha_parametros').on('postgres_changes', {event:'*', schema:'creche', table:'folha_parametros'}, scheduleReload).subscribe();
})();
