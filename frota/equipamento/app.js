(function(){
  "use strict";

  var SUPABASE_URL = 'https://ivahlwvrwjrvvbwquykp.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_eZtoqGFCHqwNIFqIUpO0Yg_MmD4Vtur';

  if(!window.supabase){
    setConn('bad', 'Não foi possível carregar a biblioteca do Supabase (verifique sua conexão)');
    return;
  }
  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { db: { schema: 'creche' } });

  var frotaId = Number(new URLSearchParams(window.location.search).get('id'));
  if(!frotaId){ window.location.href = '../'; return; }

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
  function fmtNum(n){ return (Number(n)||0).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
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

  var MESES_PT = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  var DIAS_SEMANA_PT = ['Domingo','Segunda-Feira','Terça-Feira','Quarta-Feira','Quinta-Feira','Sexta-Feira','Sábado'];
  function dateFromIso(iso){ var p=String(iso).slice(0,10).split('-').map(Number); return new Date(Date.UTC(p[0],p[1]-1,p[2])); }
  function isoAddDays(iso, n){ var d=dateFromIso(iso); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); }
  function weekdayLabel(iso){ return DIAS_SEMANA_PT[dateFromIso(iso).getUTCDay()]; }
  function mesReferenciaLabel(iso){ var d=dateFromIso(iso); return MESES_PT[d.getUTCMonth()]+'/'+d.getUTCFullYear(); }
  function isWeekend(iso){ var wd=dateFromIso(iso).getUTCDay(); return wd===0||wd===6; }
  function fmtNum1(n){ return (Number(n)||0).toLocaleString('pt-BR', { minimumFractionDigits:1, maximumFractionDigits:1 }); }
  function fmtNumFree(n){ return (Number(n)||0).toLocaleString('pt-BR', { maximumFractionDigits:3 }); }
  function fmtNumSmart(n){
    var v = Number(n)||0;
    return (Math.round(v*10)%10===0) ? String(Math.round(v)) : v.toLocaleString('pt-BR', { minimumFractionDigits:1, maximumFractionDigits:1 });
  }
  function parseNumSimple(s){
    if(s==null) return null;
    var t = String(s).trim();
    if(t==='') return null;
    var v = parseFloat(t.replace(',', '.'));
    return isNaN(v) ? null : v;
  }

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

  /* ---------------- State ---------------- */
  var equipRow = null;
  var frotaData = [];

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
    equipRow = frotaData.find(function(r){ return r.id===frotaId; }) || null;
    setConn('ok', 'Conectado · gravação automática');
    if(!equipRow){
      document.getElementById('not-found-card').hidden = false;
      document.getElementById('equip-content').hidden = true;
      return;
    }
    document.getElementById('not-found-card').hidden = true;
    document.getElementById('equip-content').hidden = false;
    renderDetail();
    populateSelects();
    loadMedicoes();
    var note = document.getElementById('last-updated-note');
    if(note) note.textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR');
  }

  function renderDetail(){
    var r = equipRow;
    document.getElementById('equip-title').textContent = (r.prefixo ? r.prefixo + ' — ' : '') + (r.equipamento || '—');
    document.getElementById('equip-subtitle').textContent = 'Detalhes do equipamento e medições já geradas.';
    document.getElementById('d-prefixo').textContent = r.prefixo || '—';
    document.getElementById('d-placa').textContent = r.placa || '—';
    var tipoEl = document.getElementById('d-tipo');
    tipoEl.innerHTML = '';
    if(r.tipo){
      var pill = document.createElement('span'); pill.className='tipo-pill'; pill.textContent = r.tipo;
      pill.style.setProperty('--tipo-c', tipoColor(r.tipo));
      tipoEl.appendChild(pill);
    } else { tipoEl.textContent = '—'; }
    document.getElementById('d-locacao').textContent = r.tipo_locacao || '—';
    document.getElementById('d-valor').textContent = fmtBRL(r.valor_mensal);
    document.getElementById('d-inicio').textContent = r.inicio ? fmtDateBR(r.inicio) : '—';
    var vDia = vencimentoDia(r.inicio);
    document.getElementById('d-vencimento').textContent = vDia ? ('Dia ' + vDia) : '—';
    document.getElementById('d-termino').textContent = r.termino ? fmtDateBR(r.termino) : '—';
    var st = statusOf(r);
    var statusEl = document.getElementById('d-status');
    statusEl.innerHTML = '';
    var statusPill = document.createElement('span'); statusPill.className='status-pill ' + (st==='Ativo'?'ativo':'inativo'); statusPill.textContent = st;
    statusEl.appendChild(statusPill);
    document.getElementById('d-obs').textContent = r.observacoes || '—';
  }

  function populateSelects(){
    var tipos = getAllKnown(TIPO_FIXOS, 'tipo');
    var locacoes = getAllKnown(LOCACAO_FIXOS, 'tipo_locacao');
    ['edit-tipo'].forEach(function(id){
      var sel = document.getElementById(id);
      var cur = sel.value;
      sel.innerHTML = tipos.map(function(t){ return '<option value="'+escapeHtml(t)+'">'+escapeHtml(t)+'</option>'; }).join('');
      if(cur) sel.value = cur;
    });
    ['edit-locacao'].forEach(function(id){
      var sel = document.getElementById(id);
      var cur = sel.value;
      sel.innerHTML = locacoes.map(function(t){ return '<option value="'+escapeHtml(t)+'">'+escapeHtml(t)+'</option>'; }).join('');
      if(cur) sel.value = cur;
    });
  }

  /* ---------------- CRUD equipamento ---------------- */
  async function updateEquip(id, fields){
    var res = await sb.from('frota').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    return res.data;
  }
  async function deleteEquip(id){
    var res = await sb.from('frota').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return false; }
    return true;
  }

  /* ---------------- Modal: editar equipamento ---------------- */
  var modalEdit = document.getElementById('modal-edit');
  function openEdit(){
    var r = equipRow;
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
  document.getElementById('btn-edit-equip').addEventListener('click', openEdit);
  document.getElementById('close-modal-edit').addEventListener('click', function(){ modalEdit.close(); });
  document.getElementById('cancel-edit').addEventListener('click', function(){ modalEdit.close(); });
  modalEdit.addEventListener('click', function(e){ if(e.target===modalEdit) modalEdit.close(); });
  document.getElementById('edit-inicio').addEventListener('input', function(){
    var iso = parseDateBR(this.value);
    var dia = vencimentoDia(iso);
    document.getElementById('edit-venc-hint').textContent = dia ? ('Vencimento: dia ' + dia + ' de cada mês (início + 1 mês + 10 dias)') : 'Vencimento: informe o início';
  });

  document.getElementById('btn-save-edit').addEventListener('click', async function(){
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
    var ok = await updateEquip(frotaId, {
      prefixo: prefixo, placa: placa, equipamento: equipamento, tipo: tipo, tipo_locacao: locacao,
      valor_mensal: valor, inicio: inicio, termino: termino, observacoes: obs
    });
    btn.disabled = false;
    if(!ok) return;
    equipRow = ok;
    renderDetail();
    modalEdit.close();
  });
  document.getElementById('btn-delete-equip').addEventListener('click', async function(){
    if(!confirm('Excluir este equipamento? Isso também excluirá suas medições.')) return;
    var ok = await deleteEquip(frotaId);
    if(ok) window.location.href = '../';
  });

  /* ---------------- Medições ---------------- */
  var medicoesData = [];
  var editingMedicaoId = null;
  var MEDICAO_MAX_BYTES = 10 * 1024 * 1024; // 10MB

  async function loadMedicoes(){
    var tbody = document.getElementById('tbody-medicoes');
    tbody.innerHTML = '<tr><td colspan="6" class="empty-note">Carregando…</td></tr>';
    var res = await sb.from('frota_medicoes').select('*').eq('frota_id', frotaId)
      .order('periodo_inicio', {ascending:false}).order('id', {ascending:false});
    if(res.error){
      tbody.innerHTML = '<tr><td colspan="6" class="empty-note">Erro ao carregar: '+escapeHtml(res.error.message)+'</td></tr>';
      return;
    }
    medicoesData = res.data || [];
    renderMedicoesTable();
  }

  async function addMedicao(fields){
    var res = await sb.from('frota_medicoes').insert(fields).select().single();
    if(res.error){ alert('Erro ao salvar medição: ' + res.error.message); return null; }
    medicoesData.unshift(res.data);
    return res.data;
  }
  async function updateMedicao(id, fields){
    var res = await sb.from('frota_medicoes').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar medição: ' + res.error.message); return null; }
    var idx = medicoesData.findIndex(function(r){ return r.id===id; });
    if(idx>-1) medicoesData[idx] = res.data;
    return res.data;
  }
  async function deleteMedicao(id){
    var res = await sb.from('frota_medicoes').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    medicoesData = medicoesData.filter(function(r){ return r.id!==id; });
    renderMedicoesTable();
  }

  async function uploadMedicaoArquivo(file){
    if(!file) return null;
    if(file.size > MEDICAO_MAX_BYTES){
      alert('O arquivo "'+file.name+'" tem '+(file.size/1024/1024).toFixed(1)+'MB — o limite é 10MB.');
      return null;
    }
    var extMatch = /\.([a-zA-Z0-9]+)$/.exec(file.name);
    var ext = extMatch ? extMatch[1].toLowerCase() : 'pdf';
    var path = 'medicoes/' + Date.now() + '-' + Math.random().toString(36).slice(2,8) + '.' + ext;
    var res = await sb.storage.from('comprovantes_creche').upload(path, file, { upsert:false, contentType:file.type||undefined });
    if(res.error){
      alert('Erro ao enviar arquivo: ' + res.error.message);
      return null;
    }
    var pub = sb.storage.from('comprovantes_creche').getPublicUrl(path);
    return { url: pub.data.publicUrl, nome: file.name };
  }

  function periodoLabel(r){
    if(!r.periodo_inicio && !r.periodo_fim) return '—';
    return (r.periodo_inicio ? fmtDateBR(r.periodo_inicio) : '?') + ' a ' + (r.periodo_fim ? fmtDateBR(r.periodo_fim) : '?');
  }

  async function toggleMedicaoPago(r){
    var res = await sb.from('frota_medicoes').update({ pago: !r.pago }).eq('id', r.id);
    if(res.error){ alert('Erro ao atualizar status: ' + res.error.message); return; }
    await loadMedicoes();
  }

  function buildMedicaoRow(r){
    var tr = document.createElement('tr');
    var tdNum = document.createElement('td'); tdNum.textContent = r.numero_medicao || '—';
    var tdPeriodo = document.createElement('td'); tdPeriodo.className='tabular'; tdPeriodo.textContent = periodoLabel(r);
    var tdValor = document.createElement('td'); tdValor.className='col-valor'; tdValor.textContent = fmtBRL(r.valor);
    var tdPago = document.createElement('td'); tdPago.className='col-pago';
    var checkbox = document.createElement('input'); checkbox.type='checkbox'; checkbox.className='pago-checkbox'; checkbox.checked = !!r.pago;
    checkbox.title = 'Marcar como pago';
    checkbox.addEventListener('change', function(){ toggleMedicaoPago(r); });
    tdPago.appendChild(checkbox);
    var tdArq = document.createElement('td');
    if(r.arquivo_url){
      var a = document.createElement('a'); a.href = r.arquivo_url; a.target = '_blank'; a.rel = 'noopener';
      a.className = 'attach-link'; a.title = 'Ver PDF: ' + (r.arquivo_nome || 'arquivo anexado'); a.textContent = '📄';
      tdArq.appendChild(a);
    } else {
      tdArq.textContent = '—';
    }
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var planBtn = document.createElement('button'); planBtn.className='btn-icon btn-planilha'; planBtn.title='Planilha de controle diário'; planBtn.innerHTML='&#128197;';
    planBtn.addEventListener('click', function(){ openPlanilha(r); });
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar medição'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEditMedicao(r); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover medição'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir esta medição?')) deleteMedicao(r.id); });
    wrap.appendChild(planBtn); wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdNum,tdPeriodo,tdValor,tdPago,tdArq,tdAct].forEach(function(td){ tr.appendChild(td); });
    return tr;
  }

  function renderMedicoesTable(){
    var tbody = document.getElementById('tbody-medicoes');
    tbody.innerHTML = '';
    if(!medicoesData.length){
      tbody.innerHTML = '<tr><td colspan="6" class="empty-note">Nenhuma medição cadastrada para este equipamento.</td></tr>';
    } else {
      medicoesData.forEach(function(r){ tbody.appendChild(buildMedicaoRow(r)); });
    }
    var total = medicoesData.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var totalPago = medicoesData.reduce(function(a,r){ return a+(r.pago?(Number(r.valor)||0):0); }, 0);
    var totalPendente = total - totalPago;
    document.getElementById('medicoes-total').textContent = fmtBRL(total);
    document.getElementById('medicoes-kpis').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total medido</div><div class="kpi-value tabular">'+fmtBRL(total)+'</div><div class="kpi-foot">'+medicoesData.length+' medição(ões)</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Já pago</div><div class="kpi-value tabular good">'+fmtBRL(totalPago)+'</div><div class="kpi-foot">pago pela obra</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Pendente</div><div class="kpi-value tabular '+(totalPendente>0?'crit':'')+'">'+fmtBRL(totalPendente)+'</div><div class="kpi-foot">'+(totalPendente>0?'a pagar ao proprietário':'tudo em dia')+'</div></div>';
  }

  /* ---------------- Modal: nova medição ---------------- */
  var modalAddMedicao = document.getElementById('modal-add-medicao');
  document.getElementById('btn-open-add-medicao').addEventListener('click', function(){
    document.getElementById('new-med-numero').value = '';
    document.getElementById('new-med-valor').value = '';
    document.getElementById('new-med-inicio').value = '';
    document.getElementById('new-med-fim').value = '';
    document.getElementById('new-med-pago').checked = false;
    document.getElementById('new-med-pagamento').value = '';
    document.getElementById('new-med-arquivo').value = '';
    modalAddMedicao.showModal();
    document.getElementById('new-med-numero').focus();
  });
  document.getElementById('close-modal-add-medicao').addEventListener('click', function(){ modalAddMedicao.close(); });
  document.getElementById('cancel-add-medicao').addEventListener('click', function(){ modalAddMedicao.close(); });
  modalAddMedicao.addEventListener('click', function(e){ if(e.target===modalAddMedicao) modalAddMedicao.close(); });

  document.getElementById('btn-add-medicao').addEventListener('click', async function(){
    var numero = document.getElementById('new-med-numero').value.trim();
    var valor = parseBRL(document.getElementById('new-med-valor').value);
    var inicio = parseDateBR(document.getElementById('new-med-inicio').value);
    var fim = parseDateBR(document.getElementById('new-med-fim').value);
    var pago = document.getElementById('new-med-pago').checked;
    var pagamento = document.getElementById('new-med-pagamento').value.trim();
    var fileInput = document.getElementById('new-med-arquivo');
    var file = fileInput.files[0] || null;
    var btn = this; btn.disabled = true;
    var arquivo = null;
    if(file){
      arquivo = await uploadMedicaoArquivo(file);
      if(!arquivo){ btn.disabled = false; return; }
    }
    var novo = await addMedicao({
      frota_id: frotaId,
      numero_medicao: numero || null,
      periodo_inicio: inicio,
      periodo_fim: fim,
      valor: valor,
      pago: pago,
      dados_pagamento: pagamento || null,
      arquivo_url: arquivo ? arquivo.url : null,
      arquivo_nome: arquivo ? arquivo.nome : null
    });
    btn.disabled = false;
    if(!novo) return;
    fileInput.value = '';
    renderMedicoesTable();
    modalAddMedicao.close();
  });

  /* ---------------- Modal: editar medição ---------------- */
  var modalEditMedicao = document.getElementById('modal-edit-medicao');
  function openEditMedicao(r){
    editingMedicaoId = r.id;
    document.getElementById('edit-med-numero').value = r.numero_medicao || '';
    document.getElementById('edit-med-valor').value = fmtNum(r.valor);
    document.getElementById('edit-med-inicio').value = r.periodo_inicio ? fmtDateBR(r.periodo_inicio) : '';
    document.getElementById('edit-med-fim').value = r.periodo_fim ? fmtDateBR(r.periodo_fim) : '';
    document.getElementById('edit-med-pago').checked = !!r.pago;
    document.getElementById('edit-med-pagamento').value = r.dados_pagamento || '';
    document.getElementById('edit-med-arquivo').value = '';
    document.getElementById('edit-med-arquivo-status').textContent = r.arquivo_url
      ? ('Arquivo atual: ' + (r.arquivo_nome || 'anexado') + ' — escolha outro para substituir.')
      : 'Nenhum arquivo anexado.';
    modalEditMedicao.showModal();
  }
  document.getElementById('close-modal-edit-medicao').addEventListener('click', function(){ modalEditMedicao.close(); });
  document.getElementById('cancel-edit-medicao').addEventListener('click', function(){ modalEditMedicao.close(); });
  modalEditMedicao.addEventListener('click', function(e){ if(e.target===modalEditMedicao) modalEditMedicao.close(); });

  document.getElementById('btn-save-edit-medicao').addEventListener('click', async function(){
    if(editingMedicaoId==null) return;
    var numero = document.getElementById('edit-med-numero').value.trim();
    var valor = parseBRL(document.getElementById('edit-med-valor').value);
    var inicio = parseDateBR(document.getElementById('edit-med-inicio').value);
    var fim = parseDateBR(document.getElementById('edit-med-fim').value);
    var pago = document.getElementById('edit-med-pago').checked;
    var pagamento = document.getElementById('edit-med-pagamento').value.trim();
    var fields = {
      numero_medicao: numero || null, periodo_inicio: inicio, periodo_fim: fim,
      valor: valor, pago: pago, dados_pagamento: pagamento || null
    };
    var fileInput = document.getElementById('edit-med-arquivo');
    var file = fileInput.files[0] || null;
    var btn = this; btn.disabled = true;
    if(file){
      var arquivo = await uploadMedicaoArquivo(file);
      if(!arquivo){ btn.disabled = false; return; }
      fields.arquivo_url = arquivo.url;
      fields.arquivo_nome = arquivo.nome;
    }
    var ok = await updateMedicao(editingMedicaoId, fields);
    btn.disabled = false;
    if(!ok) return;
    fileInput.value = '';
    renderMedicoesTable();
    modalEditMedicao.close();
    editingMedicaoId = null;
  });
  document.getElementById('btn-delete-medicao').addEventListener('click', async function(){
    if(editingMedicaoId==null) return;
    if(!confirm('Excluir esta medição?')) return;
    await deleteMedicao(editingMedicaoId);
    modalEditMedicao.close();
    editingMedicaoId = null;
  });

  /* ---------------- Planilha de controle diário (por medição) ---------------- */
  var planilhaDiasData = [];
  var currentPlanilhaMedicao = null;
  var modalPlanilha = document.getElementById('modal-planilha');

  async function loadPlanilhaDias(medicaoId, inicio, fim){
    var res = await sb.from('frota_medicao_dias').select('*').eq('medicao_id', medicaoId);
    if(res.error){ alert('Erro ao carregar planilha: ' + res.error.message); return []; }
    var byDate = {};
    (res.data||[]).forEach(function(d){ byDate[d.data] = d; });
    var days = [];
    var cur = inicio;
    var guard = 0;
    while(cur <= fim && guard < 400){
      var existing = byDate[cur];
      days.push(existing ? {
        data: cur,
        dias_trabalhados: existing.dias_trabalhados,
        abastecimento: existing.abastecimento,
        horimetro: existing.horimetro,
        observacao: existing.observacao || ''
      } : { data: cur, dias_trabalhados: null, abastecimento: null, horimetro: null, observacao: '' });
      cur = isoAddDays(cur, 1);
      guard++;
    }
    return days;
  }

  async function savePlanilhaDias(medicaoId, days){
    var rows = days.map(function(d){
      return {
        medicao_id: medicaoId,
        data: d.data,
        dias_trabalhados: (d.dias_trabalhados===null||d.dias_trabalhados===undefined) ? null : Number(d.dias_trabalhados),
        abastecimento: (d.abastecimento===null||d.abastecimento===undefined) ? null : Number(d.abastecimento),
        horimetro: (d.horimetro===null||d.horimetro===undefined) ? null : Number(d.horimetro),
        observacao: d.observacao ? d.observacao.trim() : null
      };
    });
    var res = await sb.from('frota_medicao_dias').upsert(rows, { onConflict: 'medicao_id,data' });
    if(res.error){ alert('Erro ao salvar planilha: ' + res.error.message); return false; }
    return true;
  }

  function computePlanilhaSummary(days){
    var totalAbast = 0, diasUteisTrabalhados = 0, finsDeSemanaTrabalhados = 0, diasParados = 0, diariasExtrasQtd = 0;
    var horimetros = [];
    days.forEach(function(d){
      var v = (d.dias_trabalhados===null||d.dias_trabalhados===undefined||d.dias_trabalhados==='') ? null : Number(d.dias_trabalhados);
      var weekend = isWeekend(d.data);
      if(v!=null){
        if(weekend){ if(v>0) finsDeSemanaTrabalhados++; }
        else { if(v===0) diasParados++; else diasUteisTrabalhados += v; }
      }
      if(weekend && v>0) diariasExtrasQtd++;
      if(d.abastecimento) totalAbast += Number(d.abastecimento)||0;
      if(d.horimetro!=null && d.horimetro!=='') horimetros.push(Number(d.horimetro));
    });
    var totalKm = horimetros.length>=2 ? (Math.max.apply(null,horimetros) - Math.min.apply(null,horimetros)) : 0;
    var kmPorLitro = totalAbast>0 ? (totalKm/totalAbast) : 0;
    return {
      totalAbast: totalAbast, totalKm: totalKm, kmPorLitro: kmPorLitro,
      diasUteisTrabalhados: diasUteisTrabalhados, finsDeSemanaTrabalhados: finsDeSemanaTrabalhados,
      diasParados: diasParados, diariasExtrasQtd: diariasExtrasQtd
    };
  }

  function updateTrabColor(sel){
    sel.classList.remove('trab-0','trab-05','trab-1');
    if(sel.value==='0') sel.classList.add('trab-0');
    else if(sel.value==='0.5') sel.classList.add('trab-05');
    else if(sel.value==='1') sel.classList.add('trab-1');
  }

  function renderPlanilhaDaysTable(){
    var tbody = document.getElementById('tbody-planilha-dias');
    tbody.innerHTML = '';
    planilhaDiasData.forEach(function(d){
      var tr = document.createElement('tr');
      if(isWeekend(d.data)) tr.classList.add('dia-weekend');
      var tdDia = document.createElement('td'); tdDia.className='col-plan-dia tabular'; tdDia.textContent = fmtDateBR(d.data);
      var tdSemana = document.createElement('td'); tdSemana.className='col-plan-semana'; tdSemana.textContent = weekdayLabel(d.data);
      var tdTrab = document.createElement('td'); tdTrab.className='col-plan-trab';
      var selTrab = document.createElement('select');
      [['','—'],['1','1,0'],['0.5','0,5'],['0','0']].forEach(function(o){
        var opt = document.createElement('option'); opt.value=o[0]; opt.textContent=o[1]; selTrab.appendChild(opt);
      });
      selTrab.value = (d.dias_trabalhados===null||d.dias_trabalhados===undefined) ? '' : String(d.dias_trabalhados);
      updateTrabColor(selTrab);
      selTrab.addEventListener('change', function(){ d.dias_trabalhados = selTrab.value===''? null : Number(selTrab.value); updateTrabColor(selTrab); recomputePlanilha(); });
      tdTrab.appendChild(selTrab);
      var tdAbast = document.createElement('td'); tdAbast.className='col-plan-abast';
      var inpAbast = document.createElement('input'); inpAbast.type='text'; inpAbast.inputMode='decimal'; inpAbast.placeholder='—';
      inpAbast.value = d.abastecimento!=null ? String(d.abastecimento).replace('.',',') : '';
      inpAbast.addEventListener('input', function(){ d.abastecimento = parseNumSimple(inpAbast.value); recomputePlanilha(); });
      tdAbast.appendChild(inpAbast);
      var tdHorim = document.createElement('td'); tdHorim.className='col-plan-horim';
      var inpHorim = document.createElement('input'); inpHorim.type='text'; inpHorim.inputMode='decimal'; inpHorim.placeholder='Ex.: 720827';
      inpHorim.value = d.horimetro!=null ? String(d.horimetro).replace('.',',') : '';
      inpHorim.addEventListener('input', function(){ d.horimetro = parseNumSimple(inpHorim.value); recomputePlanilha(); });
      tdHorim.appendChild(inpHorim);
      var tdObs = document.createElement('td');
      var inpObs = document.createElement('input'); inpObs.type='text'; inpObs.value = d.observacao||'';
      inpObs.addEventListener('input', function(){ d.observacao = inpObs.value; });
      tdObs.appendChild(inpObs);
      [tdDia,tdSemana,tdTrab,tdAbast,tdHorim,tdObs].forEach(function(td){ tr.appendChild(td); });
      tbody.appendChild(tr);
    });
  }

  function recomputePlanilha(){
    var s = computePlanilhaSummary(planilhaDiasData);
    document.getElementById('planilha-foot-abast').textContent = fmtNum(s.totalAbast)+' L';
    document.getElementById('planilha-foot-km').textContent = fmtNum(s.totalKm)+' KM';
    document.getElementById('planilha-foot-kml').textContent = (s.kmPorLitro ? s.kmPorLitro.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}) : '0,00')+' KM/L';
    document.getElementById('planilha-dias-parados').value = s.diasParados + ' dias';
    document.getElementById('planilha-diarias-extras-qtd').value = s.diariasExtrasQtd + ' diárias';

    var locacaoMensal = parseBRL(document.getElementById('planilha-locacao-mensal').value);
    var descontoDiasParados = parseBRL(document.getElementById('planilha-desconto-dias-parados').value);
    var outrosDescontos = parseBRL(document.getElementById('planilha-outros-descontos').value);
    var diariasExtrasValor = parseBRL(document.getElementById('planilha-diarias-extras-valor').value);
    var totalDescontos = descontoDiasParados + outrosDescontos;
    var totalPagar = locacaoMensal - totalDescontos + diariasExtrasValor;
    document.getElementById('planilha-total-descontos').value = fmtBRL(totalDescontos);
    document.getElementById('planilha-total-pagar').value = fmtBRL(totalPagar);
    return {
      summary: s, locacaoMensal: locacaoMensal, descontoDiasParados: descontoDiasParados,
      outrosDescontos: outrosDescontos, diariasExtrasValor: diariasExtrasValor,
      totalDescontos: totalDescontos, totalPagar: totalPagar
    };
  }
  ['planilha-locacao-mensal','planilha-desconto-dias-parados','planilha-outros-descontos','planilha-diarias-extras-valor'].forEach(function(id){
    document.getElementById(id).addEventListener('input', recomputePlanilha);
  });

  async function openPlanilha(medicaoRow){
    if(!medicaoRow.periodo_inicio || !medicaoRow.periodo_fim){
      alert('Defina o período (início e fim) desta medição antes de gerar a planilha de controle diário.');
      return;
    }
    currentPlanilhaMedicao = medicaoRow;
    document.getElementById('planilha-equip-label').textContent = (equipRow.prefixo ? equipRow.prefixo+' — ' : '') + (equipRow.equipamento||'');
    document.getElementById('planilha-periodo-label').textContent = 'Período: ' + fmtDateBR(medicaoRow.periodo_inicio) + ' a ' + fmtDateBR(medicaoRow.periodo_fim);

    document.getElementById('planilha-data-inicio-locacao').value = medicaoRow.data_inicio_locacao
      ? fmtDateBR(medicaoRow.data_inicio_locacao)
      : (equipRow.inicio ? fmtDateBR(equipRow.inicio) : '');
    document.getElementById('planilha-locacao-mensal').value = fmtNum(medicaoRow.locacao_mensal!=null ? medicaoRow.locacao_mensal : equipRow.valor_mensal);
    document.getElementById('planilha-desconto-dias-parados').value = fmtNum(medicaoRow.desconto_dias_parados);
    document.getElementById('planilha-outros-descontos').value = fmtNum(medicaoRow.outros_descontos);
    document.getElementById('planilha-diarias-extras-valor').value = fmtNum(medicaoRow.diarias_extras_valor);
    document.getElementById('planilha-observacoes').value = medicaoRow.observacoes_planilha || '';
    document.getElementById('planilha-dados-pagamento').value = medicaoRow.dados_pagamento || '';

    modalPlanilha.showModal();
    document.getElementById('tbody-planilha-dias').innerHTML = '<tr><td colspan="6" class="empty-note">Carregando…</td></tr>';
    planilhaDiasData = await loadPlanilhaDias(medicaoRow.id, medicaoRow.periodo_inicio, medicaoRow.periodo_fim);
    renderPlanilhaDaysTable();
    recomputePlanilha();
  }

  async function persistPlanilha(){
    if(!currentPlanilhaMedicao) return null;
    var calc = recomputePlanilha();
    var dataInicioLocacao = parseDateBR(document.getElementById('planilha-data-inicio-locacao').value);
    var fields = {
      data_inicio_locacao: dataInicioLocacao,
      locacao_mensal: calc.locacaoMensal,
      dias_parados: calc.summary.diasParados,
      desconto_dias_parados: calc.descontoDiasParados,
      outros_descontos: calc.outrosDescontos,
      diarias_extras_qtd: calc.summary.diariasExtrasQtd,
      diarias_extras_valor: calc.diariasExtrasValor,
      observacoes_planilha: document.getElementById('planilha-observacoes').value.trim() || null,
      dados_pagamento: document.getElementById('planilha-dados-pagamento').value.trim() || null,
      valor: calc.totalPagar
    };
    var ok = await updateMedicao(currentPlanilhaMedicao.id, fields);
    if(!ok) return null;
    currentPlanilhaMedicao = ok;
    var okDays = await savePlanilhaDias(currentPlanilhaMedicao.id, planilhaDiasData);
    if(!okDays) return null;
    renderMedicoesTable();
    return { frotaRow: equipRow, medicaoRow: currentPlanilhaMedicao, days: planilhaDiasData, calc: calc.summary };
  }

  function buildPlanilhaPdfReport(frotaRow, medicaoRow, days, calc){
    var mesRef = days.length ? mesReferenciaLabel(days[0].data) : '';
    var status = statusOf(frotaRow);
    var rowsHtml = days.map(function(d){
      var weekend = isWeekend(d.data);
      var trab = (d.dias_trabalhados===null||d.dias_trabalhados===undefined||d.dias_trabalhados==='') ? '' : fmtNum1(d.dias_trabalhados);
      var abast = d.abastecimento ? fmtNum(d.abastecimento) : '';
      var horim = (d.horimetro!=null && d.horimetro!=='') ? fmtNumFree(d.horimetro) : '';
      return '<tr'+(weekend?' class="weekend"':'')+'>'
        +'<td>'+fmtDateBR(d.data)+'</td>'
        +'<td>'+weekdayLabel(d.data)+'</td>'
        +'<td style="text-align:center;">'+trab+'</td>'
        +'<td style="text-align:right;">'+abast+'</td>'
        +'<td style="text-align:right;">'+horim+'</td>'
        +'<td>'+escapeHtml(d.observacao||'')+'</td>'
        +'</tr>';
    }).join('');

    var html = ''
      + '<h1>CONTROLE DIÁRIO DE MAQUINÁRIO</h1>'
      + '<table class="plan-head"><tr><td class="lbl" style="width:12%;">OBRA</td><td colspan="5">CRECHE - CHOROZINHO</td></tr>'
      + '<tr><td class="lbl">PREFIXO</td><td class="lbl">PLACA/ID</td><td class="lbl" colspan="2">EQUIPAMENTO</td><td class="lbl">MÊS DE REFERÊNCIA</td><td class="lbl">STATUS</td></tr>'
      + '<tr><td>'+escapeHtml(frotaRow.prefixo||'—')+'</td><td>'+escapeHtml(frotaRow.placa||'—')+'</td><td colspan="2">'+escapeHtml(frotaRow.equipamento||'—')+'</td><td>'+mesRef+'</td><td>'+status+'</td></tr>'
      + '</table>'
      + '<table class="plan-days" style="margin-top:6px;"><colgroup><col style="width:9%"><col style="width:13%"><col style="width:13%"><col style="width:14%"><col style="width:14%"><col style="width:37%"></colgroup>'
      + '<thead><tr><th>DIA</th><th>DIA DA SEMANA</th><th>DIAS TRABALHADOS</th><th>ABASTECIMENTO (L)</th><th>HORÍMETRO/KM</th><th>OBSERVAÇÃO</th></tr></thead>'
      + '<tbody>'+rowsHtml+'</tbody>'
      + '<tfoot><tr class="total-row"><td colspan="2">TOTAL</td><td></td><td style="text-align:right;">'+fmtNum(calc.totalAbast)+' L</td><td style="text-align:right;">'+fmtNum(calc.totalKm)+' KM</td><td style="text-align:right;">'+(calc.kmPorLitro? calc.kmPorLitro.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}) : '0,00')+' KM/L</td></tr></tfoot>'
      + '</table>'
      + '<div style="display:flex;gap:10px;margin-top:8px;">'
      +   '<table class="plan-summary" style="flex:1;">'
      +     '<tr><td class="lbl" colspan="2">RESUMO DO MÊS</td></tr>'
      +     '<tr><td>Dias úteis trabalhados (seg-sex)</td><td>'+fmtNumSmart(calc.diasUteisTrabalhados)+' dias</td></tr>'
      +     '<tr><td>Fins de semana trabalhados (sáb/dom)</td><td>'+calc.finsDeSemanaTrabalhados+' dias</td></tr>'
      +     '<tr><td class="lbl" colspan="2">OBSERVAÇÕES</td></tr>'
      +     '<tr><td colspan="2" style="white-space:pre-wrap;">'+escapeHtml(medicaoRow.observacoes_planilha||'—')+'</td></tr>'
      +     '<tr><td class="lbl" colspan="2">DADOS PAGAMENTO</td></tr>'
      +     '<tr><td colspan="2" style="white-space:pre-wrap;">'+escapeHtml(medicaoRow.dados_pagamento||'—')+'</td></tr>'
      +   '</table>'
      +   '<table class="plan-summary" style="flex:1;">'
      +     '<tr><td class="lbl" colspan="2">CÁLCULO DO PAGAMENTO</td></tr>'
      +     '<tr><td>Data de início da locação</td><td>'+(medicaoRow.data_inicio_locacao? fmtDateBR(medicaoRow.data_inicio_locacao):'—')+'</td></tr>'
      +     '<tr><td>Locação mensal cheia (maquinário + operador)</td><td>'+fmtBRL(medicaoRow.locacao_mensal)+'</td></tr>'
      +     '<tr><td>Dias parados</td><td>'+(medicaoRow.dias_parados||0)+' dias</td></tr>'
      +     '<tr><td>Desconto por dias parados</td><td>'+fmtBRL(medicaoRow.desconto_dias_parados)+'</td></tr>'
      +     '<tr><td>Outros descontos</td><td>'+fmtBRL(medicaoRow.outros_descontos)+'</td></tr>'
      +     '<tr><td class="lbl">Total de descontos</td><td class="lbl">'+fmtBRL((Number(medicaoRow.desconto_dias_parados)||0)+(Number(medicaoRow.outros_descontos)||0))+'</td></tr>'
      +     '<tr><td>Diárias extras (feriados e sábados)</td><td>'+(medicaoRow.diarias_extras_qtd||0)+' diárias</td></tr>'
      +     '<tr><td>Diárias extras (feriados e sábados)</td><td>'+fmtBRL(medicaoRow.diarias_extras_valor)+'</td></tr>'
      +     '<tr><td class="total">TOTAL A PAGAR</td><td class="total">'+fmtBRL(medicaoRow.valor)+'</td></tr>'
      +   '</table>'
      + '</div>';

    document.getElementById('pdf-report').innerHTML = html;
  }

  document.getElementById('close-modal-planilha').addEventListener('click', function(){ modalPlanilha.close(); });
  document.getElementById('close-modal-planilha-2').addEventListener('click', function(){ modalPlanilha.close(); });
  modalPlanilha.addEventListener('click', function(e){ if(e.target===modalPlanilha) modalPlanilha.close(); });
  modalPlanilha.addEventListener('close', function(){ currentPlanilhaMedicao = null; planilhaDiasData = []; });

  document.getElementById('btn-save-planilha').addEventListener('click', async function(){
    var btn = this; btn.disabled = true;
    var result = await persistPlanilha();
    btn.disabled = false;
    if(result) modalPlanilha.close();
  });

  document.getElementById('btn-planilha-pdf').addEventListener('click', async function(){
    var btn = this; btn.disabled = true;
    var result = await persistPlanilha();
    btn.disabled = false;
    if(!result) return;
    buildPlanilhaPdfReport(result.frotaRow, result.medicaoRow, result.days, result.calc);
    setTimeout(function(){ window.print(); }, 50);
  });

  /* ---------------- Realtime: reload (debounced) when anyone changes data ---------------- */
  var realtimeTimer = null;
  function scheduleReload(){
    clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(loadAll, 500);
  }
  sb.channel('creche:frota').on('postgres_changes', {event:'*', schema:'creche', table:'frota'}, scheduleReload).subscribe();
  sb.channel('creche:frota_medicoes').on('postgres_changes', {event:'*', schema:'creche', table:'frota_medicoes'}, function(){
    loadMedicoes();
  }).subscribe();
})();
