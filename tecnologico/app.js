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

  function escapeHtml(s){
    return String(s==null?'':s).replace(/[&<>"']/g, function(c){
      return c==='&'?'&amp;': c==='<'?'&lt;': c==='>'?'&gt;': c==='"'?'&quot;':'&#39;';
    });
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

  function setConn(kind, text){
    var t = document.getElementById('conn-text');
    var d = document.getElementById('conn-dot');
    if(t) t.textContent = text;
    if(d){ d.classList.remove('warn','bad'); if(kind==='warn') d.classList.add('warn'); if(kind==='bad') d.classList.add('bad'); }
  }

  /* ---------------- State ---------------- */
  var ensaiosData = [];
  var editingId = null;
  var TIPO_ENSAIO_FIXOS = ['CARACTERIZAÇÃO','DENSIDADE IN SITU','COMPACTAÇÃO (PROCTOR)','CBR / ISC','CARACTERIZAÇÃO DE BRITA','GRANULOMETRIA'];
  var CAMADA_FIXAS = ['SUBLEITO','SUB-BASE','BASE','REVESTIMENTO','BRITA'];

  function getAllKnown(fixos, field){
    var set = {};
    fixos.forEach(function(v){ set[v] = true; });
    ensaiosData.forEach(function(r){ var v=(r[field]||'').trim().toUpperCase(); if(v) set[v] = true; });
    return Object.keys(set).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
  }

  function splitCamadas(str){
    return (str||'').split(',').map(function(s){ return s.trim().toUpperCase(); }).filter(Boolean);
  }

  function getAllKnownCamadas(){
    var set = {};
    CAMADA_FIXAS.forEach(function(v){ set[v] = true; });
    ensaiosData.forEach(function(r){ splitCamadas(r.camada).forEach(function(v){ set[v] = true; }); });
    return Object.keys(set).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
  }

  async function loadAll(){
    setConn('warn', 'Carregando…');
    var res = await sb.from('ensaios_tecnologicos').select('*').order('data',{ascending:true}).order('id',{ascending:true});
    if(res.error){
      setConn('bad', 'Erro ao carregar dados: ' + res.error.message);
      return;
    }
    ensaiosData = res.data || [];
    setConn('ok', 'Conectado · gravação automática');
    renderAll();
  }

  function renderAll(){
    renderKpis();
    renderTable();
    populateSelects();
    var note = document.getElementById('last-updated-note');
    if(note) note.textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR');
  }

  function renderKpis(){
    var total = ensaiosData.length;
    var aprovados = ensaiosData.filter(function(r){ return r.status==='Aprovado'; }).length;
    var reprovados = ensaiosData.filter(function(r){ return r.status==='Reprovado'; }).length;
    var pendentes = ensaiosData.filter(function(r){ return r.status==='Pendente'; }).length;
    document.getElementById('kpi-grid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total de ensaios</div><div class="kpi-value tabular">'+total+'</div><div class="kpi-foot">registros no sistema</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Aprovados</div><div class="kpi-value tabular good">'+aprovados+'</div><div class="kpi-foot">dentro da especificação</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Reprovados</div><div class="kpi-value tabular crit">'+reprovados+'</div><div class="kpi-foot">fora da especificação</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Pendentes</div><div class="kpi-value tabular warn">'+pendentes+'</div><div class="kpi-foot">aguardando resultado</div></div>';
  }

  function statusPill(r){
    var st = r.status || 'Pendente';
    var cls = st==='Aprovado' ? 'st-aprovado' : st==='Reprovado' ? 'st-reprovado' : 'st-pendente';
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'status-pill ' + cls; btn.textContent = st;
    btn.title = 'Clique para alternar status';
    btn.addEventListener('click', function(e){ e.stopPropagation(); cycleStatus(r); });
    return btn;
  }

  async function cycleStatus(r){
    var order = ['Pendente','Aprovado','Reprovado'];
    var idx = order.indexOf(r.status||'Pendente');
    var next = order[(idx+1) % order.length];
    await updateEnsaio(r.id, { status: next });
    renderAll();
  }

  function getFilteredSorted(){
    var q = (document.getElementById('filter-search').value||'').trim().toLowerCase();
    var tipo = document.getElementById('filter-tipo').value;
    var camada = document.getElementById('filter-camada').value;
    var status = document.getElementById('filter-status').value;
    var order = document.getElementById('sort-order').value;
    var rows = ensaiosData.filter(function(r){
      var hay = ((r.tipo_ensaio||'')+' '+(r.estaca||'')+' '+(r.resultado||'')+' '+(r.observacoes||'')).toLowerCase();
      var matchesQ = !q || hay.indexOf(q)>-1;
      var matchesTipo = !tipo || (r.tipo_ensaio||'')===tipo;
      var matchesCamada = !camada || splitCamadas(r.camada).indexOf(camada)>-1;
      var matchesStatus = !status || (r.status||'Pendente')===status;
      return matchesQ && matchesTipo && matchesCamada && matchesStatus;
    });
    rows.sort(function(a,b){
      var cmp = (a.data||'').localeCompare(b.data||'') || (a.id-b.id);
      return order==='desc' ? -cmp : cmp;
    });
    return rows;
  }

  function buildRow(r){
    var tr = document.createElement('tr');
    var tdDate = document.createElement('td'); tdDate.className='col-date tabular'; tdDate.textContent = fmtDateBR(r.data);
    var tdTipo = document.createElement('td'); tdTipo.className='col-tipo';
    var pill = document.createElement('span'); pill.className='tipo-pill'; pill.textContent = r.tipo_ensaio || '—';
    tdTipo.appendChild(pill);
    var tdCamada = document.createElement('td'); tdCamada.className='col-camada';
    var camadasList = splitCamadas(r.camada);
    if(!camadasList.length){
      tdCamada.textContent = '—';
    } else {
      camadasList.forEach(function(c){
        var cp = document.createElement('span'); cp.className='camada-pill'; cp.textContent = c;
        tdCamada.appendChild(cp);
      });
    }
    var tdEstaca = document.createElement('td'); tdEstaca.className='col-estaca'; tdEstaca.textContent = r.estaca || '';
    var tdResultado = document.createElement('td'); tdResultado.textContent = r.resultado || '';
    if(r.arquivo_url){
      var link = document.createElement('a');
      link.href = r.arquivo_url; link.target = '_blank'; link.rel = 'noopener';
      link.className = 'attach-link'; link.title = 'Ver relatório: ' + (r.arquivo_nome || 'arquivo anexado');
      link.textContent = '📎';
      tdResultado.appendChild(link);
    }
    var tdStatus = document.createElement('td'); tdStatus.className='col-status'; tdStatus.appendChild(statusPill(r));
    var tdObs = document.createElement('td'); tdObs.textContent = r.observacoes || '';
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar ensaio'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEdit(r); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover ensaio'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir este ensaio?')) deleteEnsaio(r.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdDate,tdTipo,tdCamada,tdEstaca,tdResultado,tdStatus,tdObs,tdAct].forEach(function(td){ tr.appendChild(td); });
    tr.classList.add('row-clickable');
    tr.title = 'Toque para editar';
    tr.addEventListener('click', function(e){
      if(e.target.closest('.actions-cell') || e.target.closest('.attach-link') || e.target.closest('.status-pill')) return;
      openEdit(r);
    });
    return tr;
  }

  function renderTable(){
    var rows = getFilteredSorted();
    var tbody = document.getElementById('tbody-ensaios');
    tbody.innerHTML = '';
    if(!rows.length){
      tbody.innerHTML = '<tr><td colspan="8" class="empty-note">Nenhum ensaio encontrado.</td></tr>';
    } else {
      rows.forEach(function(r){ tbody.appendChild(buildRow(r)); });
    }
    document.getElementById('result-count').textContent = rows.length + ' de ' + ensaiosData.length + ' ensaios';
  }

  function getCheckedCamadas(groupId){
    return Array.from(document.querySelectorAll('#'+groupId+' input:checked')).map(function(i){ return i.value; });
  }

  function buildCamadaCheckboxGroup(groupId, camadas){
    var group = document.getElementById(groupId);
    var prevChecked = getCheckedCamadas(groupId);
    group.innerHTML = camadas.map(function(c){
      var checked = prevChecked.indexOf(c)>-1 ? ' checked' : '';
      return '<label class="checkbox-item"><input type="checkbox" value="'+escapeHtml(c)+'"'+checked+'>'+escapeHtml(c)+'</label>';
    }).join('');
  }

  function populateSelects(){
    var tipos = getAllKnown(TIPO_ENSAIO_FIXOS, 'tipo_ensaio');
    var camadas = getAllKnownCamadas();

    var filterTipo = document.getElementById('filter-tipo');
    var curFT = filterTipo.value;
    filterTipo.innerHTML = '<option value="">Todos os tipos</option>' + tipos.map(function(t){ return '<option value="'+escapeHtml(t)+'">'+escapeHtml(t)+'</option>'; }).join('');
    filterTipo.value = curFT;

    var filterCamada = document.getElementById('filter-camada');
    var curFC = filterCamada.value;
    filterCamada.innerHTML = '<option value="">Todas as camadas</option>' + camadas.map(function(c){ return '<option value="'+escapeHtml(c)+'">'+escapeHtml(c)+'</option>'; }).join('');
    filterCamada.value = curFC;

    ['new-tipo','edit-tipo'].forEach(function(id){
      var sel = document.getElementById(id);
      var cur = sel.value;
      sel.innerHTML = tipos.map(function(t){ return '<option value="'+escapeHtml(t)+'">'+escapeHtml(t)+'</option>'; }).join('');
      if(cur) sel.value = cur;
    });
    buildCamadaCheckboxGroup('new-camada-group', camadas);
    buildCamadaCheckboxGroup('edit-camada-group', camadas);
  }

  /* ---------------- CRUD ---------------- */
  async function addEnsaio(fields){
    var res = await sb.from('ensaios_tecnologicos').insert(fields).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    ensaiosData.push(res.data);
    return res.data;
  }
  async function updateEnsaio(id, fields){
    var res = await sb.from('ensaios_tecnologicos').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    var idx = ensaiosData.findIndex(function(r){ return r.id===id; });
    if(idx>-1) ensaiosData[idx] = res.data;
    return res.data;
  }
  async function deleteEnsaio(id){
    var res = await sb.from('ensaios_tecnologicos').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    ensaiosData = ensaiosData.filter(function(r){ return r.id!==id; });
    renderAll();
  }

  /* ---------------- Upload do relatório (reaproveita o bucket "comprovantes") ---------------- */
  var ARQUIVO_MAX_BYTES = 10 * 1024 * 1024; // 10MB
  async function uploadArquivo(file){
    if(!file) return null;
    if(file.size > ARQUIVO_MAX_BYTES){
      alert('O arquivo "'+file.name+'" tem '+(file.size/1024/1024).toFixed(1)+'MB — o limite é 10MB.');
      return null;
    }
    var extMatch = /\.([a-zA-Z0-9]+)$/.exec(file.name);
    var ext = extMatch ? extMatch[1].toLowerCase() : 'bin';
    var path = 'ensaios/' + Date.now() + '-' + Math.random().toString(36).slice(2,8) + '.' + ext;
    var res = await sb.storage.from('comprovantes_creche').upload(path, file, { upsert: false, contentType: file.type || undefined });
    if(res.error){
      alert('Erro ao enviar arquivo: ' + res.error.message);
      return null;
    }
    var pub = sb.storage.from('comprovantes_creche').getPublicUrl(path);
    return { url: pub.data.publicUrl, nome: file.name };
  }

  /* ---------------- Filtros / ordenação ---------------- */
  ['filter-search','filter-tipo','filter-camada','filter-status','sort-order'].forEach(function(id){
    document.getElementById(id).addEventListener('input', renderTable);
    document.getElementById(id).addEventListener('change', renderTable);
  });

  /* ---------------- Modal: novo ensaio ---------------- */
  var modalAdd = document.getElementById('modal-add');
  document.getElementById('btn-open-add').addEventListener('click', function(){
    var hojeD = new Date();
    document.getElementById('new-data').value = String(hojeD.getDate()).padStart(2,'0') + '/' + String(hojeD.getMonth()+1).padStart(2,'0') + '/' + hojeD.getFullYear();
    document.getElementById('new-estaca').value = '';
    document.getElementById('new-resultado').value = '';
    document.getElementById('new-obs').value = '';
    document.getElementById('new-status').value = 'Pendente';
    document.getElementById('new-arquivo').value = '';
    document.getElementById('new-arquivo-status').textContent = '';
    document.querySelectorAll('#new-camada-group input').forEach(function(i){ i.checked = false; });
    modalAdd.showModal();
  });
  document.getElementById('close-modal-add').addEventListener('click', function(){ modalAdd.close(); });
  document.getElementById('cancel-add').addEventListener('click', function(){ modalAdd.close(); });
  modalAdd.addEventListener('click', function(e){ if(e.target===modalAdd) modalAdd.close(); });

  document.getElementById('btn-add').addEventListener('click', async function(){
    var dateVal = document.getElementById('new-data').value.trim();
    var tipo = document.getElementById('new-tipo').value;
    var camada = getCheckedCamadas('new-camada-group').join(', ');
    var estaca = document.getElementById('new-estaca').value.trim();
    var resultado = document.getElementById('new-resultado').value.trim();
    var status = document.getElementById('new-status').value;
    var obs = document.getElementById('new-obs').value.trim();
    if(!tipo){ alert('Selecione o tipo de ensaio.'); return; }
    var iso = parseDateBR(dateVal) || new Date().toISOString().slice(0,10);
    var fileInput = document.getElementById('new-arquivo');
    var file = fileInput.files[0] || null;
    var statusEl = document.getElementById('new-arquivo-status');
    var btn = this; btn.disabled = true;
    var arquivo = null;
    if(file){
      statusEl.textContent = 'Enviando arquivo…';
      arquivo = await uploadArquivo(file);
      if(!arquivo){ btn.disabled = false; statusEl.textContent = ''; return; }
    }
    var payload = { data: iso, tipo_ensaio: tipo, camada: camada, estaca: estaca, resultado: resultado, status: status, observacoes: obs };
    if(arquivo){ payload.arquivo_url = arquivo.url; payload.arquivo_nome = arquivo.nome; }
    var newRow = await addEnsaio(payload);
    btn.disabled = false;
    statusEl.textContent = '';
    if(!newRow) return;
    fileInput.value = '';
    renderAll();
    modalAdd.close();
  });

  /* ---------------- Modal: editar ensaio ---------------- */
  var modalEdit = document.getElementById('modal-edit');
  function openEdit(r){
    editingId = r.id;
    document.getElementById('edit-data').value = fmtDateBR(r.data);
    document.getElementById('edit-tipo').value = (r.tipo_ensaio||'').toUpperCase();
    var editCamadaVals = splitCamadas(r.camada);
    document.querySelectorAll('#edit-camada-group input').forEach(function(i){ i.checked = editCamadaVals.indexOf(i.value)>-1; });
    document.getElementById('edit-estaca').value = r.estaca || '';
    document.getElementById('edit-resultado').value = r.resultado || '';
    document.getElementById('edit-status').value = r.status || 'Pendente';
    document.getElementById('edit-obs').value = r.observacoes || '';
    document.getElementById('edit-arquivo').value = '';
    var arqStatus = document.getElementById('edit-arquivo-status');
    arqStatus.innerHTML = r.arquivo_url
      ? 'Atual: <a href="'+escapeHtml(r.arquivo_url)+'" target="_blank" rel="noopener">'+escapeHtml(r.arquivo_nome||'ver arquivo')+'</a> — escolher outro arquivo substitui.'
      : 'Nenhum arquivo anexado ainda.';
    modalEdit.showModal();
  }
  document.getElementById('close-modal-edit').addEventListener('click', function(){ modalEdit.close(); });
  document.getElementById('cancel-edit').addEventListener('click', function(){ modalEdit.close(); });
  modalEdit.addEventListener('click', function(e){ if(e.target===modalEdit) modalEdit.close(); });

  document.getElementById('btn-save-edit').addEventListener('click', async function(){
    if(editingId==null) return;
    var dateVal = document.getElementById('edit-data').value.trim();
    var tipo = document.getElementById('edit-tipo').value;
    var camada = getCheckedCamadas('edit-camada-group').join(', ');
    var estaca = document.getElementById('edit-estaca').value.trim();
    var resultado = document.getElementById('edit-resultado').value.trim();
    var status = document.getElementById('edit-status').value;
    var obs = document.getElementById('edit-obs').value.trim();
    if(!tipo){ alert('Selecione o tipo de ensaio.'); return; }
    var iso = parseDateBR(dateVal);
    var fields = { tipo_ensaio: tipo, camada: camada, estaca: estaca, resultado: resultado, status: status, observacoes: obs };
    if(iso) fields.data = iso;
    var fileInput = document.getElementById('edit-arquivo');
    var file = fileInput.files[0] || null;
    var statusEl = document.getElementById('edit-arquivo-status');
    var btn = this; btn.disabled = true;
    if(file){
      statusEl.textContent = 'Enviando arquivo…';
      var arquivo = await uploadArquivo(file);
      if(!arquivo){ btn.disabled = false; return; }
      fields.arquivo_url = arquivo.url;
      fields.arquivo_nome = arquivo.nome;
    }
    var ok = await updateEnsaio(editingId, fields);
    btn.disabled = false;
    if(!ok) return;
    fileInput.value = '';
    renderAll();
    modalEdit.close();
    editingId = null;
  });
  document.getElementById('btn-delete-edit').addEventListener('click', async function(){
    if(editingId==null) return;
    if(!confirm('Excluir este ensaio?')) return;
    await deleteEnsaio(editingId);
    modalEdit.close();
    editingId = null;
  });

  /* ---------------- Realtime: reload (debounced) when anyone changes data ---------------- */
  var realtimeTimer = null;
  function scheduleReload(){
    clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(loadAll, 500);
  }
  sb.channel('creche:ensaios_tecnologicos').on('postgres_changes', {event:'*', schema:'creche', table:'ensaios_tecnologicos'}, scheduleReload).subscribe();
})();
