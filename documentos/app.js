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
  var docsData = [];
  var editingId = null;
  var TIPO_FIXOS = ['ORÇAMENTO','ADITIVO','REEQUILÍBRIO','CONTRATO','OUTRO'];

  function getAllKnownTipos(){
    var set = {};
    TIPO_FIXOS.forEach(function(v){ set[v] = true; });
    docsData.forEach(function(r){ var v=(r.tipo||'').trim().toUpperCase(); if(v) set[v] = true; });
    return Object.keys(set).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
  }

  async function loadAll(){
    setConn('warn', 'Carregando…');
    var res = await sb.from('documentos_obra').select('*').order('data',{ascending:true, nullsFirst:false}).order('id',{ascending:true});
    if(res.error){
      setConn('bad', 'Erro ao carregar dados: ' + res.error.message);
      return;
    }
    docsData = res.data || [];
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
    var total = docsData.length;
    var comArquivo = docsData.filter(function(r){ return !!r.arquivo_url; }).length;
    var porTipo = {};
    docsData.forEach(function(r){ var t=(r.tipo||'OUTRO').trim().toUpperCase(); porTipo[t]=(porTipo[t]||0)+1; });
    var aditivos = porTipo['ADITIVO'] || 0;
    var orcamentos = porTipo['ORÇAMENTO'] || 0;
    document.getElementById('kpi-grid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total de documentos</div><div class="kpi-value tabular">'+total+'</div><div class="kpi-foot">registros no sistema</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Com arquivo anexado</div><div class="kpi-value tabular">'+comArquivo+'</div><div class="kpi-foot">de '+total+' documentos</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Aditivos</div><div class="kpi-value tabular">'+aditivos+'</div><div class="kpi-foot">registrados</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Orçamentos</div><div class="kpi-value tabular">'+orcamentos+'</div><div class="kpi-foot">registrados</div></div>';
  }

  function getFilteredSorted(){
    var q = (document.getElementById('filter-search').value||'').trim().toLowerCase();
    var tipo = document.getElementById('filter-tipo').value;
    var order = document.getElementById('sort-order').value;
    var rows = docsData.filter(function(r){
      var hay = ((r.titulo||'')+' '+(r.observacoes||'')).toLowerCase();
      var matchesQ = !q || hay.indexOf(q)>-1;
      var matchesTipo = !tipo || (r.tipo||'')===tipo;
      return matchesQ && matchesTipo;
    });
    rows.sort(function(a,b){
      var cmp = (a.data||'').localeCompare(b.data||'') || (a.id-b.id);
      return order==='desc' ? -cmp : cmp;
    });
    return rows;
  }

  function buildRow(r){
    var tr = document.createElement('tr');
    var tdDate = document.createElement('td'); tdDate.className='col-date tabular'; tdDate.textContent = r.data ? fmtDateBR(r.data) : '—';
    var tdTipo = document.createElement('td'); tdTipo.className='col-tipo';
    var pill = document.createElement('span'); pill.className='tipo-pill'; pill.textContent = r.tipo || '—';
    tdTipo.appendChild(pill);
    var tdTitulo = document.createElement('td');
    var tituloSpan = document.createElement('span'); tituloSpan.className='doc-titulo'; tituloSpan.textContent = r.titulo || '';
    tdTitulo.appendChild(tituloSpan);
    if(r.arquivo_url){
      var link = document.createElement('a');
      link.href = r.arquivo_url; link.target = '_blank'; link.rel = 'noopener';
      link.className = 'attach-link'; link.title = 'Abrir arquivo: ' + (r.arquivo_nome || 'arquivo anexado');
      link.textContent = '📎';
      tdTitulo.appendChild(link);
    } else {
      var noFile = document.createElement('span'); noFile.className='no-file'; noFile.textContent = ' sem arquivo';
      tdTitulo.appendChild(noFile);
    }
    var tdObs = document.createElement('td'); tdObs.textContent = r.observacoes || '';
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar documento'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEdit(r); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover documento'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir este documento?')) deleteDoc(r.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdDate,tdTipo,tdTitulo,tdObs,tdAct].forEach(function(td){ tr.appendChild(td); });
    tr.classList.add('row-clickable');
    tr.title = 'Toque para editar';
    tr.addEventListener('click', function(e){
      if(e.target.closest('.actions-cell') || e.target.closest('.attach-link')) return;
      openEdit(r);
    });
    return tr;
  }

  function renderTable(){
    var rows = getFilteredSorted();
    var tbody = document.getElementById('tbody-documentos');
    tbody.innerHTML = '';
    if(!rows.length){
      tbody.innerHTML = '<tr><td colspan="5" class="empty-note">Nenhum documento encontrado.</td></tr>';
    } else {
      rows.forEach(function(r){ tbody.appendChild(buildRow(r)); });
    }
    document.getElementById('result-count').textContent = rows.length + ' de ' + docsData.length + ' documentos';
  }

  function populateSelects(){
    var tipos = getAllKnownTipos();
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
  }

  /* ---------------- CRUD ---------------- */
  async function addDoc(fields){
    var res = await sb.from('documentos_obra').insert(fields).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    docsData.push(res.data);
    return res.data;
  }
  async function updateDoc(id, fields){
    var res = await sb.from('documentos_obra').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    var idx = docsData.findIndex(function(r){ return r.id===id; });
    if(idx>-1) docsData[idx] = res.data;
    return res.data;
  }
  async function deleteDoc(id){
    var res = await sb.from('documentos_obra').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    docsData = docsData.filter(function(r){ return r.id!==id; });
    renderAll();
  }

  /* ---------------- Upload do arquivo (reaproveita o bucket "comprovantes") ---------------- */
  var ARQUIVO_MAX_BYTES = 10 * 1024 * 1024; // 10MB
  async function uploadArquivo(file){
    if(!file) return null;
    if(file.size > ARQUIVO_MAX_BYTES){
      alert('O arquivo "'+file.name+'" tem '+(file.size/1024/1024).toFixed(1)+'MB — o limite é 10MB.');
      return null;
    }
    var extMatch = /\.([a-zA-Z0-9]+)$/.exec(file.name);
    var ext = extMatch ? extMatch[1].toLowerCase() : 'bin';
    var path = 'documentos/' + Date.now() + '-' + Math.random().toString(36).slice(2,8) + '.' + ext;
    var res = await sb.storage.from('comprovantes_creche').upload(path, file, { upsert: false, contentType: file.type || undefined });
    if(res.error){
      alert('Erro ao enviar arquivo: ' + res.error.message);
      return null;
    }
    var pub = sb.storage.from('comprovantes_creche').getPublicUrl(path);
    return { url: pub.data.publicUrl, nome: file.name };
  }

  /* ---------------- Filtros / ordenação ---------------- */
  ['filter-search','filter-tipo','sort-order'].forEach(function(id){
    document.getElementById(id).addEventListener('input', renderTable);
    document.getElementById(id).addEventListener('change', renderTable);
  });

  /* ---------------- Modal: novo documento ---------------- */
  var modalAdd = document.getElementById('modal-add');
  document.getElementById('btn-open-add').addEventListener('click', function(){
    document.getElementById('new-titulo').value = '';
    document.getElementById('new-data').value = '';
    document.getElementById('new-obs').value = '';
    document.getElementById('new-arquivo').value = '';
    document.getElementById('new-arquivo-status').textContent = '';
    modalAdd.showModal();
    document.getElementById('new-titulo').focus();
  });
  document.getElementById('close-modal-add').addEventListener('click', function(){ modalAdd.close(); });
  document.getElementById('cancel-add').addEventListener('click', function(){ modalAdd.close(); });
  modalAdd.addEventListener('click', function(e){ if(e.target===modalAdd) modalAdd.close(); });

  document.getElementById('btn-add').addEventListener('click', async function(){
    var titulo = document.getElementById('new-titulo').value.trim();
    var tipo = document.getElementById('new-tipo').value;
    var dateVal = document.getElementById('new-data').value.trim();
    var obs = document.getElementById('new-obs').value.trim();
    if(!titulo){ document.getElementById('new-titulo').focus(); return; }
    var iso = parseDateBR(dateVal);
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
    var payload = { titulo: titulo, tipo: tipo, data: iso, observacoes: obs };
    if(arquivo){ payload.arquivo_url = arquivo.url; payload.arquivo_nome = arquivo.nome; }
    var newRow = await addDoc(payload);
    btn.disabled = false;
    statusEl.textContent = '';
    if(!newRow) return;
    fileInput.value = '';
    renderAll();
    modalAdd.close();
  });

  /* ---------------- Modal: editar documento ---------------- */
  var modalEdit = document.getElementById('modal-edit');
  function openEdit(r){
    editingId = r.id;
    document.getElementById('edit-titulo').value = r.titulo || '';
    document.getElementById('edit-tipo').value = (r.tipo||'').toUpperCase();
    document.getElementById('edit-data').value = r.data ? fmtDateBR(r.data) : '';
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
    var titulo = document.getElementById('edit-titulo').value.trim();
    var tipo = document.getElementById('edit-tipo').value;
    var dateVal = document.getElementById('edit-data').value.trim();
    var obs = document.getElementById('edit-obs').value.trim();
    if(!titulo){ document.getElementById('edit-titulo').focus(); return; }
    var fields = { titulo: titulo, tipo: tipo, data: parseDateBR(dateVal), observacoes: obs };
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
    var ok = await updateDoc(editingId, fields);
    btn.disabled = false;
    if(!ok) return;
    fileInput.value = '';
    renderAll();
    modalEdit.close();
    editingId = null;
  });
  document.getElementById('btn-delete-edit').addEventListener('click', async function(){
    if(editingId==null) return;
    if(!confirm('Excluir este documento?')) return;
    await deleteDoc(editingId);
    modalEdit.close();
    editingId = null;
  });

  /* ---------------- Realtime: reload (debounced) when anyone changes data ---------------- */
  var realtimeTimer = null;
  function scheduleReload(){
    clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(loadAll, 500);
  }
  sb.channel('creche:documentos_obra').on('postgres_changes', {event:'*', schema:'creche', table:'documentos_obra'}, scheduleReload).subscribe();
})();
