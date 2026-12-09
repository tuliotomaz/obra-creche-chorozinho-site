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
  function parseBRL(s){
    if(!s) return 0;
    var cleaned = String(s).replace(/[^\d,.-]/g,'');
    if(cleaned.indexOf(',') > -1){ cleaned = cleaned.replace(/\./g,'').replace(',', '.'); }
    var v = parseFloat(cleaned);
    return isNaN(v) ? 0 : v;
  }
  function fmtDateBR(iso){
    if(!iso) return '';
    var p = String(iso).slice(0,10).split('-');
    if(p.length!==3) return iso;
    return p[2]+'/'+p[1]+'/'+p[0];
  }
  function parseDateBR(s){
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s||'').trim());
    if(!m) return null;
    return m[3]+'-'+m[2]+'-'+m[1];
  }
  function vencimentoDia(isoInicio){
    if(!isoInicio) return null;
    var p = String(isoInicio).slice(0,10).split('-').map(Number);
    if(p.length!==3 || !p[0]) return null;
    var d = new Date(Date.UTC(p[0], p[1]-1, p[2]));
    d.setUTCMonth(d.getUTCMonth() + 1);
    d.setUTCDate(d.getUTCDate() + 10);
    return d.getUTCDate();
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
  var frotaData = [];
  var editingId = null;
  var TIPO_FIXOS = ['MOTONIVELADORA','ROLO COMPACTADOR','RETROESCAVADEIRA','TRATOR DE PNEUS','ESCAVADEIRA HIDRÁULICA','CAMINHÃO PIPA','CAMINHÃO BASCULANTE','VEÍCULO','OUTRO'];
  var LOCACAO_FIXOS = ['LOCAÇÃO + OPERADOR','LOCAÇÃO MENSAL','AGREGADO AO SALÁRIO','PRÓPRIO','OUTRO'];
  var TIPO_COLORS = {
    "MOTONIVELADORA":          "#d99a00",
    "ROLO COMPACTADOR":        "#2a78d6",
    "RETROESCAVADEIRA":        "#6a4fb0",
    "TRATOR DE PNEUS":         "#1baf7a",
    "ESCAVADEIRA HIDRÁULICA":  "#eb6834",
    "CAMINHÃO PIPA":           "#3452a3",
    "CAMINHÃO BASCULANTE":     "#c23b6b",
    "VEÍCULO":                 "#5b6b8f",
    "OUTRO":                   "#7a7871"
  };
  var TIPO_FALLBACK_PALETTE = ["#2a78d6","#eb6834","#1baf7a","#d99a00","#e87ba4","#1f8a3b","#4a3aa7","#c23b6b","#3452a3"];
  function tipoColor(name){
    var key = (name||'').trim().toUpperCase();
    if(!key) return '#8b897f';
    if(TIPO_COLORS[key]) return TIPO_COLORS[key];
    var hash = 0;
    for(var i=0;i<key.length;i++){ hash = (hash*31 + key.charCodeAt(i)) >>> 0; }
    return TIPO_FALLBACK_PALETTE[hash % TIPO_FALLBACK_PALETTE.length];
  }

  function hoje(){ return new Date().toISOString().slice(0,10); }
  function statusOf(r){ return (!r.termino || r.termino >= hoje()) ? 'Ativo' : 'Inativo'; }

  function getAllKnown(fixos, field){
    var set = {};
    fixos.forEach(function(v){ set[v] = true; });
    frotaData.forEach(function(r){ var v=(r[field]||'').trim().toUpperCase(); if(v) set[v] = true; });
    return Object.keys(set).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
  }

  async function loadAll(){
    setConn('warn', 'Carregando…');
    var res = await sb.from('frota').select('*').order('prefixo',{ascending:true}).order('id',{ascending:true});
    if(res.error){
      setConn('bad', 'Erro ao carregar dados: ' + res.error.message);
      return;
    }
    frotaData = res.data || [];
    setConn('ok', 'Conectado · gravação automática');
    renderAll();
  }

  function renderAll(){
    renderKpis();
    renderTable();
    renderTipoChart();
    populateSelects();
    var note = document.getElementById('last-updated-note');
    if(note) note.textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR');
  }

  function renderKpis(){
    var total = frotaData.length;
    var ativos = frotaData.filter(function(r){ return statusOf(r)==='Ativo'; });
    var inativos = total - ativos.length;
    var totalMensal = ativos.reduce(function(a,r){ return a+(Number(r.valor_mensal)||0); }, 0);
    document.getElementById('kpi-grid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total de equipamentos</div><div class="kpi-value tabular">'+total+'</div><div class="kpi-foot">cadastrados no total</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Ativos</div><div class="kpi-value tabular good">'+ativos.length+'</div><div class="kpi-foot">em operação</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Inativos</div><div class="kpi-value tabular">'+inativos+'</div><div class="kpi-foot">contrato encerrado</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Valor mensal (ativos)</div><div class="kpi-value tabular">'+fmtBRL(totalMensal)+'</div><div class="kpi-foot">previsto por mês</div></div>';
  }

  function getFilteredSorted(){
    var q = (document.getElementById('filter-search').value||'').trim().toLowerCase();
    var tipo = document.getElementById('filter-tipo').value;
    var status = document.getElementById('filter-status').value;
    var rows = frotaData.filter(function(r){
      var hay = ((r.prefixo||'')+' '+(r.placa||'')+' '+(r.equipamento||'')).toLowerCase();
      var matchesQ = !q || hay.indexOf(q)>-1;
      var matchesTipo = !tipo || (r.tipo||'')===tipo;
      var matchesStatus = !status || statusOf(r)===status;
      return matchesQ && matchesTipo && matchesStatus;
    });
    rows.sort(function(a,b){ return (a.prefixo||'').localeCompare(b.prefixo||'','pt-BR') || (a.id-b.id); });
    return rows;
  }

  function buildRow(r){
    var tr = document.createElement('tr');
    var tdPrefixo = document.createElement('td'); tdPrefixo.className='col-prefixo';
    var prefixoSpan = document.createElement('span'); prefixoSpan.className='prefixo-tag'; prefixoSpan.textContent = r.prefixo || '—';
    tdPrefixo.appendChild(prefixoSpan);
    var tdPlaca = document.createElement('td'); tdPlaca.className='col-placa tabular'; tdPlaca.textContent = r.placa || '';
    var tdEquip = document.createElement('td'); tdEquip.textContent = r.equipamento || '';
    var tdTipo = document.createElement('td'); tdTipo.className='col-tipo';
    var pill = document.createElement('span'); pill.className='tipo-pill'; pill.textContent = r.tipo || '—';
    if(r.tipo) pill.style.setProperty('--tipo-c', tipoColor(r.tipo));
    tdTipo.appendChild(pill);
    var tdLocacao = document.createElement('td'); tdLocacao.className='col-locacao'; tdLocacao.textContent = r.tipo_locacao || '';
    var tdValor = document.createElement('td'); tdValor.className='col-valor'; tdValor.textContent = fmtBRL(r.valor_mensal);
    var tdInicio = document.createElement('td'); tdInicio.className='col-date tabular'; tdInicio.textContent = fmtDateBR(r.inicio);
    var tdVenc = document.createElement('td'); tdVenc.className='col-venc tabular';
    var vDia = vencimentoDia(r.inicio);
    if(vDia){
      var vencBadge = document.createElement('span'); vencBadge.className='venc-badge'; vencBadge.textContent = 'Dia ' + vDia;
      tdVenc.appendChild(vencBadge);
    } else {
      tdVenc.textContent = '—';
    }
    var tdTermino = document.createElement('td'); tdTermino.className='col-date tabular'; tdTermino.textContent = r.termino ? fmtDateBR(r.termino) : '—';
    var tdStatus = document.createElement('td'); tdStatus.className='col-status';
    var st = statusOf(r);
    var statusPill = document.createElement('span'); statusPill.className='status-pill ' + (st==='Ativo'?'ativo':'inativo'); statusPill.textContent = st;
    tdStatus.appendChild(statusPill);
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar equipamento'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEdit(r); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover equipamento'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir este equipamento?')) deleteEquip(r.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdPrefixo,tdPlaca,tdEquip,tdTipo,tdLocacao,tdValor,tdInicio,tdVenc,tdTermino,tdStatus,tdAct].forEach(function(td){ tr.appendChild(td); });
    tr.classList.add('row-clickable');
    tr.title = 'Toque para ver detalhes e medições';
    tr.addEventListener('click', function(e){
      if(e.target.closest('.actions-cell')) return;
      window.location.href = 'equipamento/?id=' + encodeURIComponent(r.id);
    });
    return tr;
  }

  function renderTable(){
    var rows = getFilteredSorted();
    var tbody = document.getElementById('tbody-frota');
    tbody.innerHTML = '';
    if(!rows.length){
      tbody.innerHTML = '<tr><td colspan="11" class="empty-note">Nenhum equipamento encontrado.</td></tr>';
    } else {
      rows.forEach(function(r){ tbody.appendChild(buildRow(r)); });
    }
    document.getElementById('result-count').textContent = rows.length + ' de ' + frotaData.length + ' equipamentos';

    var totalAtivosFiltrado = rows.filter(function(r){ return statusOf(r)==='Ativo'; }).reduce(function(a,r){ return a+(Number(r.valor_mensal)||0); }, 0);
    document.getElementById('total-mensal-ativos').textContent = fmtBRL(totalAtivosFiltrado);
  }

  function renderTipoChart(){
    var container = document.getElementById('chart-tipo');
    var ativos = frotaData.filter(function(r){ return statusOf(r)==='Ativo'; });
    var porTipo = {};
    ativos.forEach(function(r){
      var t = (r.tipo||'OUTRO').trim().toUpperCase();
      if(!porTipo[t]) porTipo[t] = { qtd:0, total:0 };
      porTipo[t].qtd++;
      porTipo[t].total += Number(r.valor_mensal)||0;
    });
    var dist = Object.keys(porTipo).map(function(t){ return { tipo:t, qtd:porTipo[t].qtd, total:porTipo[t].total }; })
      .sort(function(a,b){ return b.total - a.total; });
    container.innerHTML = '';
    if(!dist.length){
      var e = document.createElement('div'); e.className='empty-note'; e.textContent='Sem equipamentos ativos ainda.'; container.appendChild(e); return;
    }
    var max = Math.max.apply(null, dist.map(function(d){ return d.total; })) || 1;
    dist.forEach(function(d){
      var row = document.createElement('div'); row.className='bar-row';
      var lbl = document.createElement('div'); lbl.className='bar-label'; lbl.title = d.tipo; lbl.textContent = d.tipo;
      var track = document.createElement('div'); track.className='bar-track';
      var fill = document.createElement('div'); fill.className='bar-fill';
      fill.style.background = tipoColor(d.tipo);
      track.appendChild(fill);
      var val = document.createElement('div'); val.className='bar-value'; val.textContent = fmtBRL(d.total);
      var count = document.createElement('span'); count.className='bar-count'; count.textContent = d.qtd + (d.qtd===1?' equip.':' equips.');
      val.appendChild(count);
      row.appendChild(lbl); row.appendChild(track); row.appendChild(val);
      container.appendChild(row);
      (function(d, fill){ requestAnimationFrame(function(){ fill.style.width = Math.max(2, d.total/max*100)+'%'; }); })(d, fill);
    });
  }

  function populateSelects(){
    var tipos = getAllKnown(TIPO_FIXOS, 'tipo');
    var locacoes = getAllKnown(LOCACAO_FIXOS, 'tipo_locacao');

    var filterTipo = document.getElementById('filter-tipo');
    var curFT = filterTipo.value;
    filterTipo.innerHTML = '<option value="">Todos os tipos</option>' + tipos.map(function(t){ return '<option value="'+escapeHtml(t)+'">'+escapeHtml(t)+'</option>'; }).join('');
    filterTipo.value = curFT;

    ['new-tipo','edit-tipo'].forEach(function(id){
      var sel = document.getElementById(id);
      var cur = sel.value;
      sel.innerHTML = tipos.map(function(t){ return '<option value="'+escapeHtml(t)+'">'+escapeHtml(t)+'</option>'; }).join('');
      if(cur) sel.value = cur;
    });
    ['new-locacao','edit-locacao'].forEach(function(id){
      var sel = document.getElementById(id);
      var cur = sel.value;
      sel.innerHTML = locacoes.map(function(t){ return '<option value="'+escapeHtml(t)+'">'+escapeHtml(t)+'</option>'; }).join('');
      if(cur) sel.value = cur;
    });
  }

  /* ---------------- CRUD ---------------- */
  async function addEquip(fields){
    var res = await sb.from('frota').insert(fields).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    frotaData.push(res.data);
    return res.data;
  }
  async function updateEquip(id, fields){
    var res = await sb.from('frota').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    var idx = frotaData.findIndex(function(r){ return r.id===id; });
    if(idx>-1) frotaData[idx] = res.data;
    return res.data;
  }
  async function deleteEquip(id){
    var res = await sb.from('frota').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    frotaData = frotaData.filter(function(r){ return r.id!==id; });
    renderAll();
  }

  /* ---------------- Filtros ---------------- */
  ['filter-search','filter-tipo','filter-status'].forEach(function(id){
    document.getElementById(id).addEventListener('input', renderTable);
    document.getElementById(id).addEventListener('change', renderTable);
  });

  /* ---------------- Modal: novo equipamento ---------------- */
  var modalAdd = document.getElementById('modal-add');
  document.getElementById('btn-open-add').addEventListener('click', function(){
    document.getElementById('new-prefixo').value = '';
    document.getElementById('new-placa').value = '';
    document.getElementById('new-equipamento').value = '';
    document.getElementById('new-valor').value = '';
    document.getElementById('new-inicio').value = '';
    document.getElementById('new-termino').value = '';
    document.getElementById('new-obs').value = '';
    document.getElementById('new-venc-hint').textContent = 'Vencimento: informe o início';
    modalAdd.showModal();
    document.getElementById('new-equipamento').focus();
  });
  document.getElementById('close-modal-add').addEventListener('click', function(){ modalAdd.close(); });
  document.getElementById('cancel-add').addEventListener('click', function(){ modalAdd.close(); });
  modalAdd.addEventListener('click', function(e){ if(e.target===modalAdd) modalAdd.close(); });

  function wireVencHint(inicioId, hintId){
    var input = document.getElementById(inicioId);
    var hint = document.getElementById(hintId);
    input.addEventListener('input', function(){
      var iso = parseDateBR(input.value);
      var dia = vencimentoDia(iso);
      hint.textContent = dia ? ('Vencimento: dia ' + dia + ' de cada mês (início + 1 mês + 10 dias)') : 'Vencimento: informe o início';
    });
  }
  wireVencHint('new-inicio', 'new-venc-hint');
  wireVencHint('edit-inicio', 'edit-venc-hint');

  document.getElementById('btn-add').addEventListener('click', async function(){
    var prefixo = document.getElementById('new-prefixo').value.trim();
    var placa = document.getElementById('new-placa').value.trim();
    var equipamento = document.getElementById('new-equipamento').value.trim();
    var tipo = document.getElementById('new-tipo').value;
    var locacao = document.getElementById('new-locacao').value;
    var valor = parseBRL(document.getElementById('new-valor').value);
    var inicio = parseDateBR(document.getElementById('new-inicio').value);
    var termino = parseDateBR(document.getElementById('new-termino').value);
    var obs = document.getElementById('new-obs').value.trim();
    if(!equipamento){ document.getElementById('new-equipamento').focus(); return; }
    var btn = this; btn.disabled = true;
    var newRow = await addEquip({
      prefixo: prefixo, placa: placa, equipamento: equipamento, tipo: tipo, tipo_locacao: locacao,
      valor_mensal: valor, inicio: inicio, termino: termino, observacoes: obs
    });
    btn.disabled = false;
    if(!newRow) return;
    renderAll();
    modalAdd.close();
  });

  /* ---------------- Modal: editar equipamento ---------------- */
  var modalEdit = document.getElementById('modal-edit');
  function openEdit(r){
    editingId = r.id;
    document.getElementById('edit-prefixo').value = r.prefixo || '';
    document.getElementById('edit-placa').value = r.placa || '';
    document.getElementById('edit-equipamento').value = r.equipamento || '';
    document.getElementById('edit-tipo').value = (r.tipo||'').toUpperCase();
    document.getElementById('edit-locacao').value = (r.tipo_locacao||'').toUpperCase();
    document.getElementById('edit-valor').value = fmtNum(r.valor_mensal);
    document.getElementById('edit-inicio').value = fmtDateBR(r.inicio);
    var vDia = vencimentoDia(r.inicio);
    document.getElementById('edit-venc-hint').textContent = vDia ? ('Vencimento: dia ' + vDia + ' de cada mês (início + 1 mês + 10 dias)') : 'Vencimento: informe o início';
    document.getElementById('edit-termino').value = r.termino ? fmtDateBR(r.termino) : '';
    document.getElementById('edit-obs').value = r.observacoes || '';
    modalEdit.showModal();
  }
  function fmtNum(n){ return (Number(n)||0).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
  document.getElementById('close-modal-edit').addEventListener('click', function(){ modalEdit.close(); });
  document.getElementById('cancel-edit').addEventListener('click', function(){ modalEdit.close(); });
  modalEdit.addEventListener('click', function(e){ if(e.target===modalEdit) modalEdit.close(); });

  document.getElementById('btn-save-edit').addEventListener('click', async function(){
    if(editingId==null) return;
    var prefixo = document.getElementById('edit-prefixo').value.trim();
    var placa = document.getElementById('edit-placa').value.trim();
    var equipamento = document.getElementById('edit-equipamento').value.trim();
    var tipo = document.getElementById('edit-tipo').value;
    var locacao = document.getElementById('edit-locacao').value;
    var valor = parseBRL(document.getElementById('edit-valor').value);
    var inicio = parseDateBR(document.getElementById('edit-inicio').value);
    var terminoVal = document.getElementById('edit-termino').value.trim();
    var termino = terminoVal ? parseDateBR(terminoVal) : null;
    var obs = document.getElementById('edit-obs').value.trim();
    if(!equipamento){ document.getElementById('edit-equipamento').focus(); return; }
    var btn = this; btn.disabled = true;
    var ok = await updateEquip(editingId, {
      prefixo: prefixo, placa: placa, equipamento: equipamento, tipo: tipo, tipo_locacao: locacao,
      valor_mensal: valor, inicio: inicio, termino: termino, observacoes: obs
    });
    btn.disabled = false;
    if(!ok) return;
    renderAll();
    modalEdit.close();
    editingId = null;
  });
  document.getElementById('btn-delete-edit').addEventListener('click', async function(){
    if(editingId==null) return;
    if(!confirm('Excluir este equipamento?')) return;
    await deleteEquip(editingId);
    modalEdit.close();
    editingId = null;
  });

  /* ---------------- Realtime: reload (debounced) when anyone changes data ---------------- */
  var realtimeTimer = null;
  function scheduleReload(){
    clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(loadAll, 500);
  }
  sb.channel('creche:frota').on('postgres_changes', {event:'*', schema:'creche', table:'frota'}, scheduleReload).subscribe();
})();
