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
  /* Aceita dd/mm/aaaa, dd/mm/aa, dd/mm (ano atual) e só o dia (mês e ano atuais). Data impossível (ex.: 31/02) = null. */
  function parseDateBR(s){
    var m = /^(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2}|\d{4}))?)?$/.exec((s||'').trim());
    if(!m) return null;
    var hoje = new Date();
    var dia = +m[1];
    var mes = m[2] ? +m[2] : hoje.getMonth() + 1;
    var ano = m[3] ? (m[3].length === 2 ? 2000 + (+m[3]) : +m[3]) : hoje.getFullYear();
    if(mes < 1 || mes > 12 || dia < 1 || dia > new Date(ano, mes, 0).getDate()) return null;
    return ano + '-' + pad2(mes) + '-' + pad2(dia);
  }
  function fmtDateBR(iso){
    if(!iso) return '';
    var p = String(iso).slice(0,10).split('-');
    if(p.length!==3) return iso;
    return p[2]+'/'+p[1]+'/'+p[0];
  }
  function monthLabel(iso){
    if(!iso) return '';
    var MESES = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
    var p = String(iso).slice(0,10).split('-');
    var idx = parseInt(p[1],10)-1;
    if(idx<0||idx>11) return '';
    return MESES[idx] + '/' + p[0].slice(2);
  }

  var CATEGORY_COLORS = {
    /* Categorias de edificação (Creche) */
    "CIMENTO E ARGAMASSA":  "#6b7280",
    "AREIA E BRITA":        "#a15c2e",
    "AÇO E FERRAGENS":      "#2a78d6",
    "CONCRETO USINADO":     "#4a3aa7",
    "BLOCOS E TIJOLOS":     "#c2571a",
    "MADEIRA E FORMAS":     "#8a6a2f",
    "COBERTURA":            "#0e8a9a",
    "ESQUADRIAS":           "#6a4fb0",
    "INST. ELÉTRICAS":      "#d99a00",
    "INST. HIDROSSANITÁRIAS": "#1f6fb2",
    "REVESTIMENTOS E PISOS": "#9c4f96",
    "LOUÇAS E METAIS":      "#3f8f8a",
    "PINTURA":              "#e87ba4",
    "MATERIAL":             "#3452a3",
    "EQUIPAMENTOS":         "#5d7c2f",
    "FERRAMENTAS":          "#5b6b8f",
    "FRETE":                "#b5651d",
    "COMBUSTÍVEL":          "#eb6834",
    "FOLHA":                "#1baf7a",
    "TERCEIRIZADO":         "#c23b6b",
    "E.P.I":                "#d03b3b",
    "ALIMENTAÇÃO":          "#b8860b",
    "ALOJAMENTO":           "#1f8a3b",
    "ADMINISTRATIVO":       "#475569",
    "OUTROS":               "#7a7871"
  };
  var FALLBACK_PALETTE = ["#2a78d6","#eb6834","#1baf7a","#d99a00","#e87ba4","#1f8a3b","#4a3aa7","#c23b6b","#3452a3","#a15c2e","#5b6b8f","#d03b3b"];
  function categoryColor(name){
    var key = (name||'').trim().toUpperCase();
    if(!key) return '#8b897f';
    if(CATEGORY_COLORS[key]) return CATEGORY_COLORS[key];
    var hash = 0;
    for(var i=0;i<key.length;i++){ hash = (hash*31 + key.charCodeAt(i)) >>> 0; }
    return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
  }

  function setConn(kind, text){
    var t = document.getElementById('conn-text');
    var d = document.getElementById('conn-dot');
    if(t) t.textContent = text;
    if(d){ d.classList.remove('warn','bad'); if(kind==='warn') d.classList.add('warn'); if(kind==='bad') d.classList.add('bad'); }
  }

  /* ---------------- State ---------------- */
  var lancData = [];
  var ttsData = [];
  var editingLancId = null;
  var editingLancIso = null;
  var editingTtsId = null;
  var aportesData = [];
  var aportesErro = '';   // preenchido se a tabela aportes_socios ainda não existe (não derruba o resto do sistema)
  var editingAporteId = null;

  async function loadAll(){
    setConn('warn', 'Carregando…');
    var lancRes = await sb.from('lancamentos').select('*').order('data',{ascending:true}).order('id',{ascending:true});
    var ttsRes = await sb.from('tts_inter').select('*').order('data',{ascending:true}).order('id',{ascending:true});
    if(lancRes.error || ttsRes.error){
      setConn('bad', 'Erro ao carregar dados: ' + ((lancRes.error||ttsRes.error).message));
      return;
    }
    lancData = lancRes.data || [];
    ttsData = ttsRes.data || [];
    var apRes = await sb.from('aportes_socios').select('*').order('data',{ascending:true}).order('id',{ascending:true});
    aportesErro = apRes.error ? apRes.error.message : '';
    aportesData = apRes.error ? [] : (apRes.data || []);
    setConn('ok', 'Conectado · gravação automática');
    renderAll();
  }

  function renderAll(){
    renderDashboard();
    renderLancTable();
    renderTtsTable();
    renderAportes();
    renderResumo();
    populateFornList();
    populatePagoPorList();
    populateLancFilters();
    populateCategorySelects();
    var note = document.getElementById('last-updated-note');
    if(note) note.textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR');
  }

  /* ---------------- Accumulated (always true chronological order) ---------------- */
  function computeAccumulated(rows, deltaFn){
    var sorted = rows.slice().sort(function(a,b){
      return (a.data||'').localeCompare(b.data||'') || (a.id - b.id);
    });
    var map = {}, running = 0;
    sorted.forEach(function(r){ running += deltaFn(r); map[r.id] = running; });
    return map;
  }

  /* ---------------- Charts ---------------- */
  function buildHBars(container, items, opts){
    opts = opts || {};
    container.innerHTML = '';
    if(!items.length){
      var e = document.createElement('div'); e.className='empty-note'; e.textContent='Sem dados ainda.'; container.appendChild(e); return;
    }
    var max = Math.max.apply(null, items.map(function(i){ return i.value; })) || 1;
    var total = opts.total || items.reduce(function(a,i){ return a+i.value; }, 0);
    items.forEach(function(item){
      var row = document.createElement('div'); row.className='bar-row';
      if(item.onClick){
        row.classList.add('clickable');
        row.setAttribute('role','button');
        row.tabIndex = 0;
        row.title = 'Ver lançamentos de ' + item.label;
        row.addEventListener('click', item.onClick);
        row.addEventListener('keydown', function(e){ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); item.onClick(); } });
      }
      var lbl = document.createElement('div'); lbl.className='bar-label'; lbl.title=item.label;
      if(item.color){ var dot=document.createElement('span'); dot.className='bar-label-dot'; dot.style.background=item.color; lbl.appendChild(dot); }
      var lblText = document.createElement('span'); lblText.textContent = item.label; lbl.appendChild(lblText);
      var track = document.createElement('div'); track.className='bar-track';
      var fill = document.createElement('div'); fill.className='bar-fill';
      if(item.color) fill.style.background = item.color;
      track.appendChild(fill);
      var val = document.createElement('div'); val.className='bar-value'; val.textContent = fmtBRL(item.value);
      if(total){ var pct=document.createElement('span'); pct.className='bar-pct'; pct.textContent=(item.value/total*100).toFixed(1)+'%'; val.appendChild(pct); }
      row.appendChild(lbl); row.appendChild(track); row.appendChild(val);
      container.appendChild(row);
      requestAnimationFrame(function(){ fill.style.width = Math.max(2, item.value/max*100)+'%'; });
    });
  }

  function buildVBars(container, items){
    container.innerHTML = '';
    if(!items.length){
      var e = document.createElement('div'); e.className='empty-note'; e.textContent='Sem dados ainda.'; container.appendChild(e); return;
    }
    var max = Math.max.apply(null, items.map(function(i){ return i.value; })) || 1;
    items.forEach(function(item){
      var col = document.createElement('div'); col.className='vbar-col';
      var val = document.createElement('div'); val.className='vbar-value'; val.textContent = fmtBRL(item.value);
      var shape = document.createElement('div'); shape.className='vbar-shape'; shape.style.height='2px';
      var lbl = document.createElement('div'); lbl.className='vbar-label'; lbl.textContent = item.label;
      col.appendChild(val); col.appendChild(shape); col.appendChild(lbl);
      container.appendChild(col);
      requestAnimationFrame(function(){ shape.style.height = Math.max(4, item.value/max*160)+'px'; });
    });
  }

  /* ---------------- Dashboard ---------------- */
  function renderDashboard(){
    var totalCustos = lancData.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var totalEntradasTTS = ttsData.filter(function(r){ return r.tipo==='entrada'; }).reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var totalSaidasTTS = ttsData.filter(function(r){ return r.tipo==='saida'; }).reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var saldoTTS = totalEntradasTTS - totalSaidasTTS;

    document.getElementById('kpi-grid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total investido na obra</div><div class="kpi-value tabular">'+fmtBRL(totalCustos)+'</div><div class="kpi-foot">'+lancData.length+' lançamentos · aba Lançamentos</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Total de entradas na conta (TTS)</div><div class="kpi-value tabular">'+fmtBRL(totalEntradasTTS)+'</div><div class="kpi-foot">Entradas na conta TTS Inter</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Pago pela conta TTS Inter</div><div class="kpi-value tabular">'+fmtBRL(totalSaidasTTS)+'</div><div class="kpi-foot">'+ttsData.length+' registros de caixa</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Saldo em caixa</div><div class="kpi-value tabular '+(saldoTTS<0?'crit':'good')+'">'+fmtBRL(saldoTTS)+'</div><div class="kpi-foot">Entradas − saídas · TTS Inter</div></div>';

    var byCat = {};
    lancData.forEach(function(r){ var c=(r.categoria||'SEM CATEGORIA').trim()||'SEM CATEGORIA'; byCat[c]=(byCat[c]||0)+(Number(r.valor)||0); });
    var catItems = Object.keys(byCat).map(function(k){
      return {label:k, value:byCat[k], color:categoryColor(k), onClick: k==='SEM CATEGORIA' ? null : function(){ goToCategoria(k); }};
    }).sort(function(a,b){ return b.value-a.value; });
    buildHBars(document.getElementById('chart-categoria'), catItems, {total: totalCustos});

    var byForn = {};
    lancData.forEach(function(r){ var n=(r.destinatario||'').trim()||'Não informado'; byForn[n]=(byForn[n]||0)+(Number(r.valor)||0); });
    var fornItems = Object.keys(byForn).map(function(k){
      return {label:k, value:byForn[k], onClick: function(){ goToFornecedor(k); }};
    }).sort(function(a,b){ return b.value-a.value; }).slice(0,8);
    buildHBars(document.getElementById('chart-fornecedor'), fornItems, {total: totalCustos});

    var byMonth = {}, isoSeen = {};
    lancData.forEach(function(r){ var m=monthLabel(r.data); if(!m) return; byMonth[m]=(byMonth[m]||0)+(Number(r.valor)||0); if(!isoSeen[m]) isoSeen[m]=String(r.data).slice(0,7); });
    var monthOrder = Object.keys(byMonth).sort(function(a,b){ return (isoSeen[a]||'').localeCompare(isoSeen[b]||''); });
    buildVBars(document.getElementById('chart-mensal'), monthOrder.map(function(k){ return {label:k, value:byMonth[k]}; }));

    buildHBars(document.getElementById('chart-tts-cmp'), [
      {label:'Entradas', value: totalEntradasTTS, color:'var(--series-1)'},
      {label:'Saídas', value: totalSaidasTTS, color:'var(--series-2)'}
    ], {total: totalEntradasTTS + totalSaidasTTS});

    var pendentes = lancData.filter(function(r){
      return (r.pago_por||'OBRA').trim().toUpperCase() !== 'OBRA' && !r.reembolsado;
    });
    var reembolsosCard = document.getElementById('reembolsos-card');
    if(pendentes.length){
      reembolsosCard.hidden = false;
      var porSocio = {};
      pendentes.forEach(function(r){ var s=r.pago_por.trim(); porSocio[s]=(porSocio[s]||0)+(Number(r.valor)||0); });
      var totalPendente = pendentes.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
      document.getElementById('reembolsos-total-note').textContent = fmtBRL(totalPendente) + ' no total';
      var socioItems = Object.keys(porSocio).map(function(s){
        return {label:s, value:porSocio[s], onClick: function(){ goToSocio(s); }};
      }).sort(function(a,b){ return b.value-a.value; });
      buildHBars(document.getElementById('reembolsos-list'), socioItems, {total: totalPendente});
    } else {
      reembolsosCard.hidden = true;
    }

    var alerts = [];
    lancData.forEach(function(r){
      var desc = r.descricao || 'sem descrição';
      if(!r.categoria){ alerts.push('Sem categoria: "'+desc+'"'); }
      if(!(Number(r.valor)>0)){ alerts.push('Valor zerado: "'+desc+'"'); }
    });
    var alertsCard = document.getElementById('alerts-card');
    if(alerts.length){
      alertsCard.hidden = false;
      document.getElementById('alerts-list').innerHTML = alerts.slice(0,8).map(function(a){ return '<div class="alert-item"><span class="dot"></span>'+a+'</div>'; }).join('');
    } else {
      alertsCard.hidden = true;
    }
  }

  /* ---------------- Lançamentos: filter/sort/render ---------------- */
  function getFilteredSortedLanc(){
    var q = (document.getElementById('filter-lanc-search').value||'').trim().toLowerCase();
    var cat = document.getElementById('filter-lanc-cat').value;
    var mes = document.getElementById('filter-lanc-mes').value;
    var pagoPor = document.getElementById('filter-lanc-pagopor').value;
    var order = document.getElementById('sort-lanc-order').value;
    var rows = lancData.filter(function(r){
      var desc=(r.descricao||'').toLowerCase(), forn=(r.destinatario||'').toLowerCase();
      var matchesQ = !q || desc.indexOf(q)>-1 || forn.indexOf(q)>-1;
      var matchesCat = !cat || (r.categoria||'')===cat;
      var matchesMes = !mes || monthLabel(r.data)===mes;
      var matchesPagoPor = !pagoPor || (r.pago_por||'OBRA')===pagoPor;
      return matchesQ && matchesCat && matchesMes && matchesPagoPor;
    });
    rows.sort(function(a,b){
      var cmp = (a.data||'').localeCompare(b.data||'') || (a.id-b.id);
      return order==='desc' ? -cmp : cmp;
    });
    return rows;
  }

  function catPill(categoria){
    var wrap = document.createElement('span'); wrap.className='cat-pill';
    wrap.style.setProperty('--cat-c', categoryColor(categoria));
    var dot = document.createElement('span'); dot.className='cat-dot';
    wrap.appendChild(dot);
    wrap.appendChild(document.createTextNode(categoria || 'Sem categoria'));
    return wrap;
  }

  function pagoPorPill(r){
    var pagoPor = (r.pago_por || 'OBRA').trim();
    if(pagoPor.toUpperCase() === 'OBRA'){
      var wrap = document.createElement('span'); wrap.className='pagopor-pill'; wrap.textContent = 'OBRA';
      return wrap;
    }
    var btn = document.createElement('button'); btn.type='button'; btn.className='pagopor-pill';
    if(r.reembolsado){
      btn.classList.add('reembolsado');
      btn.textContent = pagoPor + ' ✓';
      btn.title = 'Já reembolsado pela obra — clique para marcar como pendente';
    } else {
      btn.classList.add('pendente');
      btn.textContent = pagoPor + ' ⏳';
      btn.title = 'Aguardando reembolso da obra — clique para marcar como reembolsado';
    }
    btn.addEventListener('click', function(e){ e.stopPropagation(); toggleReembolsado(r); });
    return btn;
  }

  async function toggleReembolsado(r){
    await updateLancamento(r.id, { reembolsado: !r.reembolsado });
    renderAll();
  }

  function buildLancRow(r, acc){
    var tr = document.createElement('tr');
    var tdDate = document.createElement('td'); tdDate.className='col-date tabular'; tdDate.textContent = fmtDateBR(r.data);
    var tdDesc = document.createElement('td'); tdDesc.textContent = r.descricao || '';
    if(r.comprovante_url){
      var attachLink = document.createElement('a');
      attachLink.href = r.comprovante_url; attachLink.target = '_blank'; attachLink.rel = 'noopener';
      attachLink.className = 'attach-link'; attachLink.title = 'Ver comprovante: ' + (r.comprovante_nome || 'arquivo anexado');
      attachLink.textContent = '📎';
      tdDesc.appendChild(attachLink);
    }
    if(r.nota_fiscal_url){
      var nfLink = document.createElement('a');
      nfLink.href = r.nota_fiscal_url; nfLink.target = '_blank'; nfLink.rel = 'noopener';
      nfLink.className = 'attach-link'; nfLink.title = 'Ver nota fiscal: ' + (r.nota_fiscal_nome || 'arquivo anexado');
      nfLink.textContent = '🧾';
      tdDesc.appendChild(nfLink);
    }
    var tdCat = document.createElement('td'); tdCat.className='col-cat'; tdCat.appendChild(catPill(r.categoria));
    var tdPagoPor = document.createElement('td'); tdPagoPor.className='col-pagopor'; tdPagoPor.appendChild(pagoPorPill(r));
    var tdForn = document.createElement('td'); tdForn.textContent = r.destinatario || '';
    var tdValor = document.createElement('td'); tdValor.className='col-valor'; tdValor.textContent = fmtBRL(r.valor);
    var tdAcc = document.createElement('td'); tdAcc.className='col-acc'; tdAcc.textContent = fmtBRL(acc);
    if(acc<0) tdAcc.classList.add('crit');
    var tdObs = document.createElement('td'); tdObs.className='col-obs'; tdObs.textContent = r.observacao || '';
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar lançamento'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEditLanc(r); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover item'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir este lançamento?')) deleteLancamento(r.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdDate,tdDesc,tdCat,tdPagoPor,tdForn,tdValor,tdAcc,tdObs,tdAct].forEach(function(td){ tr.appendChild(td); });
    tr.classList.add('row-clickable');
    tr.title = 'Toque para editar';
    tr.addEventListener('click', function(e){
      if(e.target.closest('.actions-cell') || e.target.closest('.attach-link')) return;
      openEditLanc(r);
    });
    return tr;
  }

  function renderLancTable(){
    var accMap = computeAccumulated(lancData, function(r){ return Number(r.valor)||0; });
    var rows = getFilteredSortedLanc();
    var tbody = document.getElementById('tbody-lancamentos');
    tbody.innerHTML = '';
    if(!rows.length){
      tbody.innerHTML = '<tr><td colspan="9" class="empty-note">Nenhum lançamento encontrado.</td></tr>';
    } else {
      rows.forEach(function(r){ tbody.appendChild(buildLancRow(r, accMap[r.id])); });
    }
    var totalFiltrado = rows.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    document.getElementById('lanc-total-filtrado').textContent = fmtBRL(totalFiltrado);
    document.getElementById('lanc-count').textContent = rows.length + ' de ' + lancData.length + ' lançamentos';

    var count = lancData.length;
    var fornSet = {}; lancData.forEach(function(r){ if(r.destinatario) fornSet[r.destinatario.trim()]=true; });
    document.getElementById('lanc-summary').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total investido</div><div class="kpi-value tabular">'+fmtBRL(lancData.reduce(function(a,r){return a+(Number(r.valor)||0);},0))+'</div><div class="kpi-foot">soma de todos os lançamentos</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Lançamentos</div><div class="kpi-value tabular">'+count+'</div><div class="kpi-foot">registros na tabela</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Fornecedores distintos</div><div class="kpi-value tabular">'+Object.keys(fornSet).length+'</div><div class="kpi-foot">use o autopreenchimento p/ evitar duplicados</div></div>';
  }

  function populateLancFilters(){
    var catSel = document.getElementById('filter-lanc-cat');
    var mesSel = document.getElementById('filter-lanc-mes');
    var pagoPorSel = document.getElementById('filter-lanc-pagopor');
    var curCat = catSel.value, curMes = mesSel.value, curPagoPor = pagoPorSel.value;
    var cats = Array.from(new Set(lancData.map(function(r){ return (r.categoria||'').trim(); }).filter(Boolean))).sort();
    var isoSeen = {};
    lancData.forEach(function(r){ var m=monthLabel(r.data); if(m && !isoSeen[m]) isoSeen[m]=String(r.data).slice(0,7); });
    var meses = Object.keys(isoSeen).sort(function(a,b){ return isoSeen[a].localeCompare(isoSeen[b]); });
    var pagoPores = Array.from(new Set(lancData.map(function(r){ return (r.pago_por||'OBRA').trim(); }))).sort(function(a,b){
      if(a==='OBRA') return -1; if(b==='OBRA') return 1; return a.localeCompare(b,'pt-BR');
    });
    catSel.innerHTML = '<option value="">Todas as categorias</option>' + cats.map(function(c){ return '<option value="'+c+'">'+c+'</option>'; }).join('');
    mesSel.innerHTML = '<option value="">Todos os meses</option>' + meses.map(function(m){ return '<option value="'+m+'">'+m+'</option>'; }).join('');
    pagoPorSel.innerHTML = '<option value="">Pago por: todos</option>' + pagoPores.map(function(p){ return '<option value="'+p+'">'+p+'</option>'; }).join('');
    catSel.value = curCat; mesSel.value = curMes; pagoPorSel.value = curPagoPor;
  }

  function populateFornList(){
    var names = {};
    lancData.concat(ttsData).forEach(function(r){ if(r.destinatario) names[r.destinatario.trim()] = true; });
    var sorted = Object.keys(names).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
    document.getElementById('forn-list').innerHTML = sorted.map(function(n){ return '<option value="'+n.replace(/"/g,'&quot;')+'">'; }).join('');
  }

  /* ---------------- Categoria: lista travada (sem digitação livre) ---------------- */
  function getAllKnownCategories(){
    var set = {};
    Object.keys(CATEGORY_COLORS).forEach(function(c){ set[c] = true; });
    lancData.concat(ttsData).forEach(function(r){ var c=(r.categoria||'').trim().toUpperCase(); if(c) set[c] = true; });
    return Object.keys(set).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
  }

  function populateCategorySelects(){
    var cats = getAllKnownCategories();
    var optionsHtml = '<option value="">Selecione a categoria…</option>' + cats.map(function(c){
      return '<option value="'+c.replace(/"/g,'&quot;')+'">'+c+'</option>';
    }).join('');
    ['new-lanc-cat','edit-lanc-cat','new-tts-cat','edit-tts-cat'].forEach(function(id){
      var sel = document.getElementById(id);
      var cur = sel.value;
      sel.innerHTML = optionsHtml;
      sel.value = cur;
    });
  }

  function populatePagoPorList(){
    var names = { "OBRA": true, "Tulio Soares": true, "Carlos Alexandre": true, "Xavier Filho": true };
    lancData.forEach(function(r){ if(r.pago_por) names[r.pago_por.trim()] = true; });
    var sorted = Object.keys(names).sort(function(a,b){ if(a==='OBRA') return -1; if(b==='OBRA') return 1; return a.localeCompare(b,'pt-BR'); });
    document.getElementById('pagopor-list').innerHTML = sorted.map(function(n){ return '<option value="'+n.replace(/"/g,'&quot;')+'">'; }).join('');
  }

  /* ---------------- TTS Inter: filter/sort/render ---------------- */
  function getFilteredSortedTts(){
    var q = (document.getElementById('filter-tts-search').value||'').trim().toLowerCase();
    var tipo = document.getElementById('filter-tts-tipo').value;
    var order = document.getElementById('sort-tts-order').value;
    var rows = ttsData.filter(function(r){
      var desc=(r.descricao||'').toLowerCase(), forn=(r.destinatario||'').toLowerCase();
      var matchesQ = !q || desc.indexOf(q)>-1 || forn.indexOf(q)>-1;
      var matchesTipo = !tipo || r.tipo===tipo;
      return matchesQ && matchesTipo;
    });
    rows.sort(function(a,b){
      var cmp = (a.data||'').localeCompare(b.data||'') || (a.id-b.id);
      return order==='desc' ? -cmp : cmp;
    });
    return rows;
  }

  function buildTtsRow(r, acc){
    var tr = document.createElement('tr');
    if(r.tipo==='entrada') tr.classList.add('row-entrada');
    var tdDate = document.createElement('td'); tdDate.className='col-date tabular'; tdDate.textContent = fmtDateBR(r.data);
    var tdDesc = document.createElement('td'); tdDesc.textContent = r.descricao || '';
    if(r.comprovante_url){
      var attachLink = document.createElement('a');
      attachLink.href = r.comprovante_url; attachLink.target = '_blank'; attachLink.rel = 'noopener';
      attachLink.className = 'attach-link'; attachLink.title = 'Ver comprovante: ' + (r.comprovante_nome || 'arquivo anexado');
      attachLink.textContent = '📎';
      tdDesc.appendChild(attachLink);
    }
    if(r.nota_fiscal_url){
      var nfLink = document.createElement('a');
      nfLink.href = r.nota_fiscal_url; nfLink.target = '_blank'; nfLink.rel = 'noopener';
      nfLink.className = 'attach-link'; nfLink.title = 'Ver nota fiscal: ' + (r.nota_fiscal_nome || 'arquivo anexado');
      nfLink.textContent = '🧾';
      tdDesc.appendChild(nfLink);
    }
    var tdTipo = document.createElement('td'); tdTipo.className='col-tipo';
    var tipoBtn = document.createElement('button'); tipoBtn.type='button'; tipoBtn.className='tipo-toggle tipo-'+r.tipo; tipoBtn.textContent = r.tipo==='entrada'?'Entrada':'Saída';
    tipoBtn.title = 'Clique para alternar Entrada/Saída';
    tipoBtn.addEventListener('click', function(){ toggleTipoTts(r); });
    tdTipo.appendChild(tipoBtn);
    var tdCat = document.createElement('td'); tdCat.className='col-cat';
    if(r.categoria) tdCat.appendChild(catPill(r.categoria));
    var tdForn = document.createElement('td'); tdForn.textContent = r.destinatario || '';
    var tdValor = document.createElement('td'); tdValor.className='col-valor'; tdValor.textContent = fmtBRL(r.valor);
    var tdAcc = document.createElement('td'); tdAcc.className='col-acc'; tdAcc.textContent = fmtBRL(acc);
    if(acc<0) tdAcc.classList.add('crit');
    var tdObs = document.createElement('td'); tdObs.className='col-obs'; tdObs.textContent = r.observacao || '';
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar registro'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEditTts(r); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover item'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir este registro?')) deleteTts(r.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdDate,tdDesc,tdTipo,tdCat,tdForn,tdValor,tdAcc,tdObs,tdAct].forEach(function(td){ tr.appendChild(td); });
    return tr;
  }

  function renderTtsTable(){
    var accMap = computeAccumulated(ttsData, function(r){ return r.tipo==='entrada' ? (Number(r.valor)||0) : -(Number(r.valor)||0); });
    var rows = getFilteredSortedTts();
    var tbody = document.getElementById('tbody-tts');
    tbody.innerHTML = '';
    if(!rows.length){
      tbody.innerHTML = '<tr><td colspan="9" class="empty-note">Nenhum registro encontrado.</td></tr>';
    } else {
      rows.forEach(function(r){ tbody.appendChild(buildTtsRow(r, accMap[r.id])); });
    }
    var saldo = rows.reduce(function(a,r){ return a + (r.tipo==='entrada' ? (Number(r.valor)||0) : -(Number(r.valor)||0)); }, 0);
    document.getElementById('tts-saldo-filtrado').textContent = fmtBRL(saldo);
    document.getElementById('tts-count').textContent = rows.length + ' de ' + ttsData.length + ' registros';

    var totalEntradasTTS = ttsData.filter(function(r){ return r.tipo==='entrada'; }).reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var totalSaidasTTS = ttsData.filter(function(r){ return r.tipo==='saida'; }).reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var saldoGeral = totalEntradasTTS - totalSaidasTTS;
    document.getElementById('tts-summary').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Entradas</div><div class="kpi-value tabular">'+fmtBRL(totalEntradasTTS)+'</div><div class="kpi-foot">aportes e medições recebidas</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Saídas</div><div class="kpi-value tabular">'+fmtBRL(totalSaidasTTS)+'</div><div class="kpi-foot">pagamentos feitos pela conta</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Saldo acumulado</div><div class="kpi-value tabular '+(saldoGeral<0?'crit':'good')+'">'+fmtBRL(saldoGeral)+'</div><div class="kpi-foot">entradas − saídas, geral</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Registros</div><div class="kpi-value tabular">'+ttsData.length+'</div><div class="kpi-foot">linhas na Caixa TTS Inter</div></div>';
  }

  async function toggleTipoTts(r){
    var next = r.tipo==='entrada' ? 'saida' : 'entrada';
    await updateTts(r.id, { tipo: next });
    renderAll();
  }

  /* ---------------- CRUD: lancamentos ---------------- */
  async function addLancamento(fields){
    var res = await sb.from('lancamentos').insert(fields).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    lancData.push(res.data);
    return res.data;
  }
  async function updateLancamento(id, fields){
    var res = await sb.from('lancamentos').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    var idx = lancData.findIndex(function(r){ return r.id===id; });
    if(idx>-1) lancData[idx] = res.data;
    return res.data;
  }
  async function deleteLancamento(id){
    var row = lancData.find(function(r){ return r.id===id; });
    var res = await sb.from('lancamentos').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    if(row && row.tts_id){ await deleteTts(row.tts_id); }
    lancData = lancData.filter(function(r){ return r.id!==id; });
    renderAll();
  }

  /* ---------------- Comprovantes (PDF/imagem anexados a um lançamento) ---------------- */
  var COMPROVANTE_MAX_BYTES = 10 * 1024 * 1024; // 10MB
  async function uploadComprovante(file){
    if(!file) return null;
    if(file.size > COMPROVANTE_MAX_BYTES){
      alert('O arquivo "'+file.name+'" tem '+(file.size/1024/1024).toFixed(1)+'MB — o limite é 10MB.');
      return null;
    }
    var extMatch = /\.([a-zA-Z0-9]+)$/.exec(file.name);
    var ext = extMatch ? extMatch[1].toLowerCase() : 'bin';
    var path = 'lancamentos/' + Date.now() + '-' + Math.random().toString(36).slice(2,8) + '.' + ext;
    var res = await sb.storage.from('comprovantes_creche').upload(path, file, { upsert: false, contentType: file.type || undefined });
    if(res.error){
      alert('Erro ao enviar comprovante: ' + res.error.message + '\n\n(Se a mensagem falar em "bucket not found", ainda falta rodar a migração SQL de comprovantes no Supabase.)');
      return null;
    }
    var pub = sb.storage.from('comprovantes_creche').getPublicUrl(path);
    return { url: pub.data.publicUrl, nome: file.name };
  }

  /* ---------------- CRUD: tts_inter ---------------- */
  async function addTts(fields){
    var res = await sb.from('tts_inter').insert(fields).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    ttsData.push(res.data);
    return res.data;
  }
  async function updateTts(id, fields){
    var res = await sb.from('tts_inter').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    var idx = ttsData.findIndex(function(r){ return r.id===id; });
    if(idx>-1) ttsData[idx] = res.data;
    return res.data;
  }
  async function deleteTts(id){
    var res = await sb.from('tts_inter').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    ttsData = ttsData.filter(function(r){ return r.id!==id; });
    renderAll();
  }

  /* ---------------- Aportes dos sócios (empréstimos à obra) ----------------
     Controle separado do Fluxo Caixa e dos custos: quanto cada sócio emprestou e quanto já foi devolvido. */
  function aporteInfo(r){
    var valor = Number(r.valor)||0, dev = Number(r.valor_devolvido)||0;
    var aberto = Math.max(valor - dev, 0);
    var status = dev <= 0.004 ? 'pendente' : (aberto <= 0.004 ? 'quitado' : 'parcial');
    return { valor: valor, dev: dev, aberto: aberto, status: status };
  }

  async function addAporte(fields){
    var res = await sb.from('aportes_socios').insert(fields).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message + '\n\n(Se a mensagem falar em tabela não encontrada, ainda falta rodar o SQL de aportes no Supabase.)'); return null; }
    aportesData.push(res.data);
    return res.data;
  }
  async function updateAporte(id, fields){
    var res = await sb.from('aportes_socios').update(fields).eq('id', id).select().single();
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return null; }
    var idx = aportesData.findIndex(function(r){ return r.id===id; });
    if(idx>-1) aportesData[idx] = res.data;
    return res.data;
  }
  async function deleteAporte(id){
    var res = await sb.from('aportes_socios').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    aportesData = aportesData.filter(function(r){ return r.id!==id; });
    renderAll();
  }

  async function toggleAporteDevolvido(r){
    var info = aporteInfo(r);
    if(info.status === 'quitado'){
      if(!confirm('Desfazer a devolução deste aporte? O valor devolvido volta a zero.')) return;
      await updateAporte(r.id, { valor_devolvido: 0, data_devolucao: null });
    } else {
      await updateAporte(r.id, { valor_devolvido: info.valor, data_devolucao: hojeISO() });
    }
    renderAll();
  }

  function aporteStatusPill(r){
    var info = aporteInfo(r);
    var btn = document.createElement('button'); btn.type='button'; btn.className='pagopor-pill';
    btn.style.whiteSpace = 'nowrap';
    if(info.status === 'quitado'){
      btn.classList.add('reembolsado');
      btn.textContent = 'Devolvido ✓' + (r.data_devolucao ? ' · ' + fmtDateBR(r.data_devolucao) : '');
      btn.title = 'Já devolvido ao sócio — clique para desfazer';
    } else if(info.status === 'parcial'){
      btn.classList.add('parcial');
      btn.textContent = 'Parcial · ' + fmtBRL(info.dev);
      btn.title = 'Devolvido em parte — clique para marcar o restante como devolvido (hoje)';
    } else {
      btn.classList.add('pendente');
      btn.textContent = 'A devolver ⏳';
      btn.title = 'Ainda não devolvido — clique para marcar como devolvido (hoje)';
    }
    btn.addEventListener('click', function(e){ e.stopPropagation(); toggleAporteDevolvido(r); });
    return btn;
  }

  function getFilteredSortedAportes(){
    var q = document.getElementById('filter-aporte-search').value.trim().toLowerCase();
    var socio = document.getElementById('filter-aporte-socio').value;
    var st = document.getElementById('filter-aporte-status').value;
    var order = document.getElementById('sort-aporte-order').value;
    var rows = aportesData.filter(function(r){
      var info = aporteInfo(r);
      if(socio && (r.socio||'').trim() !== socio) return false;
      if(st === 'aberto'){ if(info.status === 'quitado') return false; }
      else if(st && info.status !== st) return false;
      if(q && ((r.socio||'') + ' ' + (r.observacao||'')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    rows.sort(function(a,b){
      var cmp = (a.data||'').localeCompare(b.data||'') || (a.id-b.id);
      return order==='desc' ? -cmp : cmp;
    });
    return rows;
  }

  function buildAporteRow(r){
    var info = aporteInfo(r);
    var tr = document.createElement('tr');
    if(info.status === 'quitado') tr.classList.add('row-entrada');
    var tdDate = document.createElement('td'); tdDate.className='col-date tabular'; tdDate.textContent = fmtDateBR(r.data);
    var tdSocio = document.createElement('td'); tdSocio.textContent = r.socio || '';
    var tdValor = document.createElement('td'); tdValor.className='col-valor'; tdValor.textContent = fmtBRL(r.valor);
    var tdSt = document.createElement('td'); tdSt.appendChild(aporteStatusPill(r));
    var tdAb = document.createElement('td'); tdAb.className='col-acc'; tdAb.textContent = fmtBRL(info.aberto);
    if(info.aberto > 0.004) tdAb.classList.add('crit');
    var tdObs = document.createElement('td'); tdObs.className='col-obs'; tdObs.textContent = r.observacao || '';
    var tdAct = document.createElement('td'); tdAct.className='col-actions';
    var wrap = document.createElement('div'); wrap.className='actions-cell';
    var editBtn = document.createElement('button'); editBtn.className='btn-icon btn-edit'; editBtn.title='Editar aporte'; editBtn.innerHTML='&#9998;';
    editBtn.addEventListener('click', function(){ openEditAporte(r); });
    var delBtn = document.createElement('button'); delBtn.className='btn-icon btn-del'; delBtn.title='Remover aporte'; delBtn.innerHTML='&times;';
    delBtn.addEventListener('click', function(){ if(confirm('Excluir este aporte?')) deleteAporte(r.id); });
    wrap.appendChild(editBtn); wrap.appendChild(delBtn); tdAct.appendChild(wrap);
    [tdDate,tdSocio,tdValor,tdSt,tdAb,tdObs,tdAct].forEach(function(td){ tr.appendChild(td); });
    tr.classList.add('row-clickable');
    tr.title = 'Toque para editar';
    tr.addEventListener('click', function(e){
      if(e.target.closest('.actions-cell') || e.target.closest('.pagopor-pill')) return;
      openEditAporte(r);
    });
    return tr;
  }

  function populateSocioControls(){
    var names = { "Tulio Soares": true, "Carlos Alexandre": true, "Xavier Filho": true };
    aportesData.forEach(function(r){ if(r.socio) names[r.socio.trim()] = true; });
    lancData.forEach(function(r){ var p=(r.pago_por||'').trim(); if(p && p.toUpperCase()!=='OBRA') names[p] = true; });
    var sorted = Object.keys(names).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
    document.getElementById('socio-list').innerHTML = sorted.map(function(n){ return '<option value="'+n.replace(/"/g,'&quot;')+'">'; }).join('');
    var sel = document.getElementById('filter-aporte-socio');
    var keep = sel.value;
    var usados = Array.from(new Set(aportesData.map(function(r){ return (r.socio||'').trim(); }).filter(Boolean))).sort(function(a,b){ return a.localeCompare(b,'pt-BR'); });
    sel.innerHTML = '<option value="">Todos os sócios</option>' + usados.map(function(n){ return '<option value="'+n.replace(/"/g,'&quot;')+'">'+n.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</option>'; }).join('');
    sel.value = usados.indexOf(keep) > -1 ? keep : '';
  }

  function renderAportes(){
    var tbody = document.getElementById('tbody-aportes');
    var summary = document.getElementById('aportes-summary');
    var posCard = document.getElementById('aportes-socios-card');
    var dashCard = document.getElementById('aportes-card');

    if(aportesErro){
      summary.innerHTML = '';
      posCard.hidden = true; dashCard.hidden = true;
      tbody.innerHTML = '<tr><td colspan="7" class="empty-note">Não consegui abrir a tabela de aportes (' + aportesErro.replace(/</g,'&lt;') + '). Ela precisa ser criada no Supabase com o SQL de aportes.</td></tr>';
      document.getElementById('aportes-count').textContent = '';
      return;
    }

    populateSocioControls();

    var totalAportado = 0, totalDevolvido = 0, totalAberto = 0, pendentes = 0;
    var porSocio = {};
    aportesData.forEach(function(r){
      var i = aporteInfo(r), nome = (r.socio||'Sem nome').trim() || 'Sem nome';
      totalAportado += i.valor; totalDevolvido += Math.min(i.dev, i.valor); totalAberto += i.aberto;
      if(i.status !== 'quitado') pendentes++;
      var s = porSocio[nome] || (porSocio[nome] = { nome: nome, aportado: 0, devolvido: 0, aberto: 0 });
      s.aportado += i.valor; s.devolvido += Math.min(i.dev, i.valor); s.aberto += i.aberto;
    });

    summary.innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Total aportado</div><div class="kpi-value tabular">'+fmtBRL(totalAportado)+'</div><div class="kpi-foot">emprestado pelos sócios à obra</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Já devolvido</div><div class="kpi-value tabular good">'+fmtBRL(totalDevolvido)+'</div><div class="kpi-foot">reembolsado aos sócios</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">A devolver</div><div class="kpi-value tabular '+(totalAberto>0.004?'crit':'good')+'">'+fmtBRL(totalAberto)+'</div><div class="kpi-foot">saldo que a obra ainda deve</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Aportes</div><div class="kpi-value tabular">'+aportesData.length+'</div><div class="kpi-foot">'+pendentes+' ainda em aberto</div></div>';

    var socios = Object.keys(porSocio).map(function(k){ return porSocio[k]; }).sort(function(a,b){ return b.aberto - a.aberto || a.nome.localeCompare(b.nome,'pt-BR'); });
    posCard.hidden = !socios.length;
    var tb = document.getElementById('tbody-aportes-socios');
    tb.innerHTML = '';
    socios.forEach(function(s){
      var tr = document.createElement('tr');
      var tdN = document.createElement('td'); tdN.textContent = s.nome;
      var tdA = document.createElement('td'); tdA.className='col-valor'; tdA.textContent = fmtBRL(s.aportado);
      var tdD = document.createElement('td'); tdD.className='col-valor'; tdD.textContent = fmtBRL(s.devolvido);
      var tdP = document.createElement('td'); tdP.className='col-valor'; tdP.textContent = fmtBRL(s.aberto);
      if(s.aberto > 0.004) tdP.style.color = 'var(--crit)';
      [tdN,tdA,tdD,tdP].forEach(function(td){ tr.appendChild(td); });
      tb.appendChild(tr);
    });

    /* Dashboard: quanto falta devolver a cada sócio */
    var itens = socios.filter(function(s){ return s.aberto > 0.004; }).map(function(s){ return { label: s.nome, value: s.aberto }; });
    if(itens.length){
      dashCard.hidden = false;
      document.getElementById('aportes-total-note').textContent = fmtBRL(totalAberto) + ' no total';
      buildHBars(document.getElementById('aportes-list'), itens, { total: totalAberto });
    } else {
      dashCard.hidden = true;
    }

    var rows = getFilteredSortedAportes();
    tbody.innerHTML = '';
    if(!rows.length){
      tbody.innerHTML = '<tr><td colspan="7" class="empty-note">' + (aportesData.length ? 'Nenhum aporte encontrado com esses filtros.' : 'Nenhum aporte registrado ainda. Use “+ Novo aporte”.') + '</td></tr>';
    } else {
      rows.forEach(function(r){ tbody.appendChild(buildAporteRow(r)); });
    }
    var fTotal = 0, fAberto = 0;
    rows.forEach(function(r){ var i = aporteInfo(r); fTotal += i.valor; fAberto += i.aberto; });
    document.getElementById('aportes-total-filtrado').textContent = fmtBRL(fTotal);
    document.getElementById('aportes-devolver-filtrado').textContent = fmtBRL(fAberto);
    document.getElementById('aportes-count').textContent = rows.length + ' de ' + aportesData.length + ' aportes';
  }

  /* ---------------- Resumo do período: o que foi pago (por quem) × aportes recebidos ----------------
     Escolhe-se um período (padrão: hoje) e o sistema mostra, por sócio, o aporte do período, quanto ele pagou e quanto resta.
     O quadro é feito para tirar print, e há um botão que copia o mesmo resumo em texto para o WhatsApp. */
  var resumoTexto = '';
  function nrm(s){ return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim(); }
  function addDiasISO(iso, n){
    var p = iso.split('-'), d = new Date(+p[0], +p[1]-1, +p[2] + n);
    return d.getFullYear() + '-' + pad2(d.getMonth()+1) + '-' + pad2(d.getDate());
  }

  function resumoPeriodo(){
    var txtDe = document.getElementById('resumo-de').value.trim();
    var txtAte = document.getElementById('resumo-ate').value.trim();
    var de = parseDateBR(txtDe), ate = parseDateBR(txtAte);
    if((txtDe && !de) || (txtAte && !ate)) return { erro: 'Data inválida. Use dd/mm/aaaa (ou só o dia).' };
    if(!de && !ate) return { erro: 'Informe a data inicial (ou clique em “Hoje”).' };
    if(!de) de = ate;
    if(!ate) ate = de;
    if(de > ate){ var t = de; de = ate; ate = t; }
    return { de: de, ate: ate };
  }

  function resumoRotulo(per){
    if(per.de === per.ate) return fmtDateBR(per.de);
    return fmtDateBR(per.de).slice(0,5) + ' a ' + fmtDateBR(per.ate);
  }

  function renderResumo(){
    var out = document.getElementById('resumo-saida');
    var hint = document.getElementById('resumo-hint');
    if(!out) return;
    var per = resumoPeriodo();
    var dicaPadrao = 'Escolha o período. Para o dia de hoje basta clicar em “Hoje”. Dica: tire um print do quadro abaixo para mandar no grupo dos sócios.';
    if(per.erro){ hint.textContent = per.erro; hint.className = 'resumo-hint crit'; out.innerHTML = ''; resumoTexto = ''; return; }
    hint.textContent = dicaPadrao; hint.className = 'resumo-hint';

    var mostrarLista = document.getElementById('resumo-lista').checked;
    var varios = per.de !== per.ate;
    var lancs = lancData.filter(function(r){ return r.data >= per.de && r.data <= per.ate; })
      .sort(function(a,b){ return (a.data||'').localeCompare(b.data||'') || (a.id - b.id); });
    var aps = aportesErro ? [] : aportesData.filter(function(r){ return r.data >= per.de && r.data <= per.ate; });

    var grupos = {};
    function grupo(nome){
      var k = nrm(nome);
      if(!grupos[k]) grupos[k] = { nome: nome.trim(), aporte: 0, pagos: [], total: 0, obra: k === 'obra' };
      return grupos[k];
    }
    aps.forEach(function(a){ grupo((a.socio || 'Sem nome').trim() || 'Sem nome').aporte += Number(a.valor)||0; });
    lancs.forEach(function(r){
      var g = grupo((r.pago_por || 'OBRA').trim() || 'OBRA');
      g.pagos.push(r); g.total += Number(r.valor)||0;
    });

    var lista = Object.keys(grupos).map(function(k){ return grupos[k]; });
    var socios = lista.filter(function(g){ return !g.obra; }).sort(function(a,b){
      return b.aporte - a.aporte || b.total - a.total || a.nome.localeCompare(b.nome,'pt-BR');
    });
    var obra = lista.filter(function(g){ return g.obra && g.pagos.length; })[0] || null;

    var totalPago = lancs.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var totalAporte = aps.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var rotulo = resumoRotulo(per);

    function itemHtml(r){
      var extra = (varios ? fmtDateBR(r.data).slice(0,5) + ' · ' : '') + (r.categoria || '');
      return '<tr><td>' + escapeHtml(r.descricao || '') + (r.destinatario ? ' <span style="color:var(--muted)">— ' + escapeHtml(r.destinatario) + '</span>' : '') +
        '</td><td class="c">' + escapeHtml(extra) + '</td><td class="v">' + fmtBRL(r.valor) + '</td></tr>';
    }
    function itensHtml(g){
      if(!mostrarLista || !g.pagos.length) return '';
      return '<table class="resumo-itens"><tbody>' + g.pagos.map(itemHtml).join('') + '</tbody></table>';
    }

    var html = '<h2 class="resumo-titulo">Pagamentos de ' + escapeHtml(rotulo) + '</h2>' +
      '<div class="resumo-sub">Obra Creche Chorozinho · ' + lancs.length + ' lançamento(s)' + (totalAporte ? ' · aportes no período: ' + fmtBRL(totalAporte) : '') + '</div>' +
      '<div class="resumo-total"><span>Total pago no período</span><strong class="tabular">' + fmtBRL(totalPago) + '</strong></div>';

    socios.forEach(function(g){
      var resta = g.aporte - g.total;
      var pct = g.aporte > 0 ? Math.min(100, g.total / g.aporte * 100) : 0;
      html += '<div class="resumo-socio"><div class="resumo-socio-head"><span class="resumo-socio-nome">' + escapeHtml(g.nome) + '</span>' +
        (g.aporte > 0 ? '<span class="card-note">' + Math.round(g.total / g.aporte * 100) + '% do aporte usado</span>' : '') + '</div>';
      if(g.aporte > 0){
        html += '<div class="resumo-nums"><div><small>Aporte</small><b>' + fmtBRL(g.aporte) + '</b></div>' +
          '<div><small>Pagou</small><b>' + fmtBRL(g.total) + '</b></div>' +
          '<div><small>' + (resta < 0 ? 'Passou do aporte' : 'Resta do aporte') + '</small><b class="' + (resta < 0 ? 'crit' : 'good') + '">' + fmtBRL(Math.abs(resta)) + '</b></div></div>' +
          '<div class="resumo-bar"><i style="width:' + pct + '%;' + (resta < 0 ? 'background:var(--crit);' : '') + '"></i></div>';
      } else {
        html += '<div class="resumo-nums"><div><small>Pagou</small><b>' + fmtBRL(g.total) + '</b></div><div><small>Lançamentos</small><b>' + g.pagos.length + '</b></div></div>';
      }
      html += (g.pagos.length ? itensHtml(g) : '<div class="resumo-vazio">Nenhum pagamento feito por ele neste período.</div>') + '</div>';
    });

    if(obra){
      html += '<div class="resumo-socio resumo-obra"><div class="resumo-socio-head"><span class="resumo-socio-nome">Pago pela obra</span><span class="card-note">sem sócio indicado</span></div>' +
        '<div class="resumo-nums"><div><small>Pago</small><b>' + fmtBRL(obra.total) + '</b></div><div><small>Lançamentos</small><b>' + obra.pagos.length + '</b></div></div>' +
        itensHtml(obra) + '</div>';
    }
    if(!lancs.length && !aps.length) html += '<div class="resumo-vazio">Nenhum pagamento nem aporte neste período.</div>';
    out.innerHTML = html;

    /* Texto para WhatsApp/Telegram (o *asterisco* vira negrito) */
    var t = ['📊 *Obra Creche Chorozinho — Pagamentos de ' + rotulo + '*', 'Total pago: ' + fmtBRL(totalPago) + ' (' + lancs.length + ' lançamento' + (lancs.length === 1 ? '' : 's') + ')'];
    if(totalAporte) t.push('Aportes no período: ' + fmtBRL(totalAporte));
    function linhasTxt(g){
      if(!mostrarLista) return [];
      return g.pagos.map(function(r){ return '  • ' + (varios ? fmtDateBR(r.data).slice(0,5) + ' ' : '') + (r.descricao || '') + ' — ' + fmtBRL(r.valor); });
    }
    socios.forEach(function(g){
      t.push('', '👤 *' + g.nome + '*');
      if(g.aporte > 0){
        var rs = g.aporte - g.total;
        t.push('Aporte: ' + fmtBRL(g.aporte), 'Pagou: ' + fmtBRL(g.total), (rs < 0 ? 'Passou do aporte: ' : 'Resta do aporte: ') + fmtBRL(Math.abs(rs)));
      } else {
        t.push('Pagou: ' + fmtBRL(g.total));
      }
      linhasTxt(g).forEach(function(l){ t.push(l); });
    });
    if(obra){ t.push('', '🏗️ *Pago pela obra*', 'Pago: ' + fmtBRL(obra.total)); linhasTxt(obra).forEach(function(l){ t.push(l); }); }
    resumoTexto = t.join('\n');
  }

  function setResumoPeriodo(deISO, ateISO){
    document.getElementById('resumo-de').value = fmtDateBR(deISO);
    document.getElementById('resumo-ate').value = fmtDateBR(ateISO);
    renderResumo();
  }
  document.querySelectorAll('[data-resumo-preset]').forEach(function(b){
    b.addEventListener('click', function(){
      var h = hojeISO(), k = b.dataset.resumoPreset;
      if(k === 'hoje') setResumoPeriodo(h, h);
      else if(k === 'ontem'){ var o = addDiasISO(h, -1); setResumoPeriodo(o, o); }
      else if(k === '7dias') setResumoPeriodo(addDiasISO(h, -6), h);
      else if(k === 'mes') setResumoPeriodo(h.slice(0,8) + '01', h);
    });
  });
  ['resumo-de','resumo-ate'].forEach(function(id){
    var el = document.getElementById(id);
    el.addEventListener('input', renderResumo);
    el.addEventListener('focus', function(){ el.select(); });
    el.addEventListener('blur', function(){ var iso = parseDateBR(el.value); if(iso){ el.value = fmtDateBR(iso); renderResumo(); } });
  });
  document.getElementById('resumo-lista').addEventListener('change', renderResumo);
  document.getElementById('btn-resumo-copiar').addEventListener('click', async function(){
    var btn = this, antes = btn.textContent;
    if(!resumoTexto){ return; }
    var ok = false;
    try{ await navigator.clipboard.writeText(resumoTexto); ok = true; }
    catch(e){
      try{ var ta = document.createElement('textarea'); ta.value = resumoTexto; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); document.body.removeChild(ta); }catch(e2){}
    }
    btn.textContent = ok ? '✅ Copiado! Cole no WhatsApp' : 'Não consegui copiar';
    setTimeout(function(){ btn.textContent = antes; }, 2200);
  });
  (function(){ var h = hojeISO(); document.getElementById('resumo-de').value = fmtDateBR(h); document.getElementById('resumo-ate').value = fmtDateBR(h); })();

  /* ---------------- Category preview (add/edit modals) ---------------- */
  function updateCatPreview(inputId, dotId, labelId){
    var input = document.getElementById(inputId);
    var dot = document.getElementById(dotId);
    var label = document.getElementById(labelId);
    function refresh(){
      var v = input.value.trim();
      dot.style.background = categoryColor(v);
      label.textContent = v ? v.toUpperCase() : 'sem categoria';
    }
    input.addEventListener('input', refresh);
    input.addEventListener('change', refresh);
    refresh();
  }

  /* ---------------- Tabs ---------------- */
  var appRoot = document.getElementById('app-root');
  document.querySelectorAll('.tab-btn').forEach(function(btn){
    btn.addEventListener('click', function(){ appRoot.dataset.tab = btn.dataset.tabTarget; });
  });

  /* ---------------- Dashboard → Lançamentos: clicar num fornecedor filtra a tabela por ele ---------------- */
  function goToFornecedor(name){
    appRoot.dataset.tab = 'lancamentos';
    document.getElementById('filter-lanc-cat').value = '';
    document.getElementById('filter-lanc-mes').value = '';
    document.getElementById('filter-lanc-pagopor').value = '';
    var searchInput = document.getElementById('filter-lanc-search');
    searchInput.value = name;
    searchInput.dispatchEvent(new Event('input'));
    searchInput.scrollIntoView({behavior:'smooth', block:'center'});
  }

  function goToCategoria(cat){
    appRoot.dataset.tab = 'lancamentos';
    document.getElementById('filter-lanc-search').value = '';
    document.getElementById('filter-lanc-mes').value = '';
    document.getElementById('filter-lanc-pagopor').value = '';
    var catSelect = document.getElementById('filter-lanc-cat');
    catSelect.value = cat;
    catSelect.dispatchEvent(new Event('change'));
    catSelect.scrollIntoView({behavior:'smooth', block:'center'});
  }

  function goToSocio(nome){
    appRoot.dataset.tab = 'lancamentos';
    document.getElementById('filter-lanc-search').value = '';
    document.getElementById('filter-lanc-mes').value = '';
    document.getElementById('filter-lanc-cat').value = '';
    var pagoPorSelect = document.getElementById('filter-lanc-pagopor');
    pagoPorSelect.value = nome;
    pagoPorSelect.dispatchEvent(new Event('change'));
    pagoPorSelect.scrollIntoView({behavior:'smooth', block:'center'});
  }

  /* ---------------- Filters & sort wiring ---------------- */
  ['filter-lanc-search','filter-lanc-cat','filter-lanc-mes','filter-lanc-pagopor','sort-lanc-order'].forEach(function(id){
    document.getElementById(id).addEventListener('input', renderLancTable);
    document.getElementById(id).addEventListener('change', renderLancTable);
  });
  ['filter-tts-search','filter-tts-tipo','sort-tts-order'].forEach(function(id){
    document.getElementById(id).addEventListener('input', renderTtsTable);
    document.getElementById(id).addEventListener('change', renderTtsTable);
  });

  /* ---------------- Add-lançamento modal ---------------- */
  var modalAddLanc = document.getElementById('modal-add-lanc');
  /* "Hoje" no fuso do computador (toISOString usaria UTC e viraria o dia depois das 21h). */
  function pad2(n){ return (n < 10 ? '0' : '') + n; }
  function hojeBR(){ var d = new Date(); return pad2(d.getDate()) + '/' + pad2(d.getMonth()+1) + '/' + d.getFullYear(); }
  function hojeISO(){ var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth()+1) + '-' + pad2(d.getDate()); }

  /* Campos de data: seleciona tudo ao entrar (digitar substitui) e completa datas curtas ao sair (12 -> 12/11/2026). */
  ['new-lanc-date','edit-lanc-date','new-tts-date','edit-tts-date','new-aporte-date','edit-aporte-date','edit-aporte-devdate'].forEach(function(id){
    var el = document.getElementById(id);
    if(!el) return;
    el.addEventListener('focus', function(){ el.select(); });
    el.addEventListener('blur', function(){
      var iso = parseDateBR(el.value);
      if(iso && el.value.trim() !== fmtDateBR(iso)){ el.value = fmtDateBR(iso); }
    });
  });
  document.getElementById('btn-open-add-lanc').addEventListener('click', function(){
    document.getElementById('new-lanc-date').value = hojeBR();
    modalAddLanc.showModal();
    document.getElementById('new-lanc-desc').focus();
  });
  document.getElementById('close-modal-lanc').addEventListener('click', function(){ modalAddLanc.close(); });
  document.getElementById('cancel-add-lanc').addEventListener('click', function(){ modalAddLanc.close(); });
  modalAddLanc.addEventListener('click', function(e){ if(e.target===modalAddLanc) modalAddLanc.close(); });

  function wirePagoPorToggle(inputId, fieldId, checkboxId){
    var input = document.getElementById(inputId);
    var field = document.getElementById(fieldId);
    var checkbox = document.getElementById(checkboxId);
    function refresh(){
      var isObra = (input.value || 'OBRA').trim().toUpperCase() === 'OBRA';
      field.hidden = isObra;
      if(isObra) checkbox.checked = false;
    }
    input.addEventListener('input', refresh);
    refresh();
  }
  wirePagoPorToggle('new-lanc-pagopor', 'new-lanc-reembolso-field', 'new-lanc-reembolsado');
  wirePagoPorToggle('edit-lanc-pagopor', 'edit-lanc-reembolso-field', 'edit-lanc-reembolsado');

  document.getElementById('btn-add-lanc').addEventListener('click', async function(){
    var dateVal = document.getElementById('new-lanc-date').value.trim();
    var desc = document.getElementById('new-lanc-desc').value.trim();
    var cat = document.getElementById('new-lanc-cat').value.trim().toUpperCase();
    var forn = document.getElementById('new-lanc-forn').value.trim();
    var valor = parseBRL(document.getElementById('new-lanc-valor').value);
    var obs = document.getElementById('new-lanc-obs').value.trim();
    var pagoPor = document.getElementById('new-lanc-pagopor').value.trim() || 'OBRA';
    var reembolsado = pagoPor.toUpperCase()==='OBRA' ? true : document.getElementById('new-lanc-reembolsado').checked;
    if(!desc || !valor){ document.getElementById('new-lanc-desc').focus(); return; }
    if(dateVal && !parseDateBR(dateVal)){ alert('Data inválida. Use dd/mm/aaaa (ou só o dia).'); document.getElementById('new-lanc-date').focus(); return; }
    var iso = parseDateBR(dateVal) || hojeISO();
    if(document.getElementById('new-lanc-also-tts').checked && !confirmTtsDuplicate(iso, valor)) return;
    var fileInput = document.getElementById('new-lanc-comprovante');
    var file = fileInput.files[0] || null;
    var statusEl = document.getElementById('new-lanc-comprovante-status');
    var nfInput = document.getElementById('new-lanc-notafiscal');
    var nfFile = nfInput.files[0] || null;
    var nfStatusEl = document.getElementById('new-lanc-notafiscal-status');
    var btn = this; btn.disabled = true;
    var comprovante = null;
    if(file){
      statusEl.textContent = 'Enviando comprovante…';
      comprovante = await uploadComprovante(file);
      if(!comprovante){ btn.disabled = false; statusEl.textContent = ''; return; }
    }
    var notaFiscal = null;
    if(nfFile){
      nfStatusEl.textContent = 'Enviando nota fiscal…';
      notaFiscal = await uploadComprovante(nfFile);
      if(!notaFiscal){ btn.disabled = false; nfStatusEl.textContent = ''; return; }
    }
    var payload = { data: iso, descricao: desc, categoria: cat, destinatario: forn, valor: valor, observacao: obs, pago_por: pagoPor, reembolsado: reembolsado };
    if(comprovante){ payload.comprovante_url = comprovante.url; payload.comprovante_nome = comprovante.nome; }
    if(notaFiscal){ payload.nota_fiscal_url = notaFiscal.url; payload.nota_fiscal_nome = notaFiscal.nome; }
    if(document.getElementById('new-lanc-also-tts').checked){
      var ttsFields = { data: iso, descricao: desc, tipo: 'saida', categoria: cat, destinatario: forn, valor: valor, observacao: obs };
      if(comprovante){ ttsFields.comprovante_url = comprovante.url; ttsFields.comprovante_nome = comprovante.nome; }
      if(notaFiscal){ ttsFields.nota_fiscal_url = notaFiscal.url; ttsFields.nota_fiscal_nome = notaFiscal.nome; }
      var ttsRow = await addTts(ttsFields);
      if(ttsRow) payload.tts_id = ttsRow.id;
    }
    var newRow = await addLancamento(payload);
    btn.disabled = false;
    statusEl.textContent = '';
    nfStatusEl.textContent = '';
    if(!newRow) return;
    ['new-lanc-date','new-lanc-desc','new-lanc-cat','new-lanc-forn','new-lanc-valor','new-lanc-obs','new-lanc-pagopor'].forEach(function(id){ document.getElementById(id).value=''; });
    fileInput.value = '';
    nfInput.value = '';
    document.getElementById('new-lanc-also-tts').checked = false;
    document.getElementById('new-lanc-reembolsado').checked = false;
    document.getElementById('new-lanc-pagopor').dispatchEvent(new Event('input'));
    renderAll();
    modalAddLanc.close();
  });

  /* ---------------- Edit-lançamento modal ---------------- */
  var modalEditLanc = document.getElementById('modal-edit-lanc');
  function openEditLanc(r){
    editingLancId = r.id;
    editingLancIso = r.data;
    document.getElementById('edit-lanc-date').value = fmtDateBR(r.data);
    document.getElementById('edit-lanc-desc').value = r.descricao || '';
    var catInput = document.getElementById('edit-lanc-cat');
    catInput.value = (r.categoria||'').trim().toUpperCase();
    catInput.dispatchEvent(new Event('input'));
    document.getElementById('edit-lanc-forn').value = r.destinatario || '';
    document.getElementById('edit-lanc-valor').value = fmtBRL(r.valor);
    document.getElementById('edit-lanc-obs').value = r.observacao || '';
    var pagoPorInput = document.getElementById('edit-lanc-pagopor');
    pagoPorInput.value = r.pago_por || 'OBRA';
    document.getElementById('edit-lanc-reembolsado').checked = !!r.reembolsado;
    pagoPorInput.dispatchEvent(new Event('input'));
    document.getElementById('edit-lanc-comprovante').value = '';
    var compStatus = document.getElementById('edit-lanc-comprovante-status');
    compStatus.innerHTML = r.comprovante_url
      ? 'Atual: <a href="'+escapeHtml(r.comprovante_url)+'" target="_blank" rel="noopener">'+escapeHtml(r.comprovante_nome||'ver arquivo')+'</a> — escolher outro arquivo substitui.'
      : 'Nenhum comprovante anexado ainda.';
    document.getElementById('edit-lanc-notafiscal').value = '';
    var nfStatus = document.getElementById('edit-lanc-notafiscal-status');
    nfStatus.innerHTML = r.nota_fiscal_url
      ? 'Atual: <a href="'+escapeHtml(r.nota_fiscal_url)+'" target="_blank" rel="noopener">'+escapeHtml(r.nota_fiscal_nome||'ver arquivo')+'</a> — escolher outro arquivo substitui.'
      : 'Nenhuma nota fiscal anexada ainda.';
    var alsoTtsCk = document.getElementById('edit-lanc-also-tts');
    var alsoTtsHint = document.getElementById('edit-lanc-also-tts-hint');
    if(r.tts_id){
      alsoTtsCk.checked = true;
      alsoTtsCk.disabled = true;
      alsoTtsHint.textContent = 'Este lançamento já está sincronizado com um registro na Caixa TTS Inter.';
    } else {
      alsoTtsCk.checked = false;
      alsoTtsCk.disabled = false;
      alsoTtsHint.textContent = 'Marque para criar agora uma saída correspondente na Caixa TTS Inter.';
    }
    modalEditLanc.showModal();
  }

  /* Evita lançar o mesmo custo duas vezes na Caixa TTS Inter: mesma data + mesmo valor já é um forte indício de duplicidade. */
  function findPossibleTtsDuplicate(iso, valor){
    return ttsData.find(function(t){ return t.data === iso && Math.abs((Number(t.valor)||0) - (Number(valor)||0)) < 0.005; });
  }
  function confirmTtsDuplicate(iso, valor){
    var dup = findPossibleTtsDuplicate(iso, valor);
    if(!dup) return true;
    return confirm('Já existe um lançamento parecido na Caixa TTS Inter:\n\n'+fmtDateBR(dup.data)+' — '+(dup.descricao||'(sem descrição)')+' — '+fmtBRL(dup.valor)+'\n\nDeseja lançar mesmo assim? (Cancelar não salva nada.)');
  }
  document.getElementById('close-modal-edit-lanc').addEventListener('click', function(){ modalEditLanc.close(); });
  document.getElementById('cancel-edit-lanc').addEventListener('click', function(){ modalEditLanc.close(); });
  modalEditLanc.addEventListener('click', function(e){ if(e.target===modalEditLanc) modalEditLanc.close(); });

  document.getElementById('btn-save-edit-lanc').addEventListener('click', async function(){
    if(editingLancId==null) return;
    var dateVal = document.getElementById('edit-lanc-date').value.trim();
    var desc = document.getElementById('edit-lanc-desc').value.trim();
    var cat = document.getElementById('edit-lanc-cat').value.trim().toUpperCase();
    var forn = document.getElementById('edit-lanc-forn').value.trim();
    var valor = parseBRL(document.getElementById('edit-lanc-valor').value);
    var obs = document.getElementById('edit-lanc-obs').value.trim();
    var pagoPor = document.getElementById('edit-lanc-pagopor').value.trim() || 'OBRA';
    var reembolsado = pagoPor.toUpperCase()==='OBRA' ? true : document.getElementById('edit-lanc-reembolsado').checked;
    if(!desc || !valor){ document.getElementById('edit-lanc-desc').focus(); return; }
    if(dateVal && !parseDateBR(dateVal)){ alert('Data inválida. Use dd/mm/aaaa (ou só o dia).'); document.getElementById('edit-lanc-date').focus(); return; }
    var iso = parseDateBR(dateVal);
    var alsoTtsCk = document.getElementById('edit-lanc-also-tts');
    var linkingNewTts = alsoTtsCk.checked && !alsoTtsCk.disabled;
    if(linkingNewTts && !confirmTtsDuplicate(iso || editingLancIso, valor)) return;
    var fields = { descricao: desc, categoria: cat, destinatario: forn, valor: valor, observacao: obs, pago_por: pagoPor, reembolsado: reembolsado };
    if(iso) fields.data = iso;
    var fileInput = document.getElementById('edit-lanc-comprovante');
    var file = fileInput.files[0] || null;
    var statusEl = document.getElementById('edit-lanc-comprovante-status');
    var nfInput = document.getElementById('edit-lanc-notafiscal');
    var nfFile = nfInput.files[0] || null;
    var nfStatusEl = document.getElementById('edit-lanc-notafiscal-status');
    var btn = this; btn.disabled = true;
    if(file){
      statusEl.textContent = 'Enviando comprovante…';
      var comprovante = await uploadComprovante(file);
      if(!comprovante){ btn.disabled = false; return; }
      fields.comprovante_url = comprovante.url;
      fields.comprovante_nome = comprovante.nome;
    }
    if(nfFile){
      nfStatusEl.textContent = 'Enviando nota fiscal…';
      var notaFiscal = await uploadComprovante(nfFile);
      if(!notaFiscal){ btn.disabled = false; return; }
      fields.nota_fiscal_url = notaFiscal.url;
      fields.nota_fiscal_nome = notaFiscal.nome;
    }
    var ok = await updateLancamento(editingLancId, fields);
    btn.disabled = false;
    if(!ok) return;
    if(ok.tts_id){
      await updateTts(ok.tts_id, {
        data: fields.data || ok.data, descricao: desc, categoria: cat, destinatario: forn, valor: valor, observacao: obs,
        comprovante_url: ok.comprovante_url, comprovante_nome: ok.comprovante_nome,
        nota_fiscal_url: ok.nota_fiscal_url, nota_fiscal_nome: ok.nota_fiscal_nome
      });
    } else if(linkingNewTts){
      var ttsFields = {
        data: fields.data || ok.data, descricao: desc, tipo: 'saida', categoria: cat, destinatario: forn, valor: valor, observacao: obs
      };
      if(ok.comprovante_url){ ttsFields.comprovante_url = ok.comprovante_url; ttsFields.comprovante_nome = ok.comprovante_nome; }
      if(ok.nota_fiscal_url){ ttsFields.nota_fiscal_url = ok.nota_fiscal_url; ttsFields.nota_fiscal_nome = ok.nota_fiscal_nome; }
      var ttsRow = await addTts(ttsFields);
      if(ttsRow) await updateLancamento(editingLancId, { tts_id: ttsRow.id });
    }
    fileInput.value = '';
    nfInput.value = '';
    renderAll();
    modalEditLanc.close();
    editingLancId = null;
  });
  document.getElementById('btn-delete-edit-lanc').addEventListener('click', async function(){
    if(editingLancId==null) return;
    if(!confirm('Excluir este lançamento?')) return;
    await deleteLancamento(editingLancId);
    modalEditLanc.close();
    editingLancId = null;
  });

  /* ---------------- Add-registro TTS modal ---------------- */
  var modalAddTts = document.getElementById('modal-add-tts');
  document.getElementById('btn-open-add-tts').addEventListener('click', function(){
    document.getElementById('new-tts-date').value = hojeBR();
    modalAddTts.showModal();
    document.getElementById('new-tts-desc').focus();
  });
  document.getElementById('close-modal-tts').addEventListener('click', function(){ modalAddTts.close(); });
  document.getElementById('cancel-add-tts').addEventListener('click', function(){ modalAddTts.close(); });
  modalAddTts.addEventListener('click', function(e){ if(e.target===modalAddTts) modalAddTts.close(); });

  document.getElementById('btn-add-tts').addEventListener('click', async function(){
    var dateVal = document.getElementById('new-tts-date').value.trim();
    var tipo = document.getElementById('new-tts-tipo').value;
    var desc = document.getElementById('new-tts-desc').value.trim();
    var cat = document.getElementById('new-tts-cat').value.trim().toUpperCase();
    var forn = document.getElementById('new-tts-forn').value.trim();
    var valor = parseBRL(document.getElementById('new-tts-valor').value);
    var obs = document.getElementById('new-tts-obs').value.trim();
    if(!desc || !valor){ document.getElementById('new-tts-desc').focus(); return; }
    if(dateVal && !parseDateBR(dateVal)){ alert('Data inválida. Use dd/mm/aaaa (ou só o dia).'); document.getElementById('new-tts-date').focus(); return; }
    var iso = parseDateBR(dateVal) || hojeISO();
    var btn = this; btn.disabled = true;
    var newRow = await addTts({ data: iso, descricao: desc, tipo: tipo, categoria: cat, destinatario: forn, valor: valor, observacao: obs });
    btn.disabled = false;
    if(!newRow) return;
    ['new-tts-date','new-tts-desc','new-tts-cat','new-tts-forn','new-tts-valor','new-tts-obs'].forEach(function(id){ document.getElementById(id).value=''; });
    document.getElementById('new-tts-tipo').value = 'saida';
    renderAll();
    modalAddTts.close();
  });

  /* ---------------- Edit-registro TTS modal ---------------- */
  var modalEditTts = document.getElementById('modal-edit-tts');
  function openEditTts(r){
    editingTtsId = r.id;
    document.getElementById('edit-tts-date').value = fmtDateBR(r.data);
    document.getElementById('edit-tts-tipo').value = r.tipo;
    document.getElementById('edit-tts-desc').value = r.descricao || '';
    var catInput = document.getElementById('edit-tts-cat');
    catInput.value = (r.categoria||'').trim().toUpperCase();
    catInput.dispatchEvent(new Event('input'));
    document.getElementById('edit-tts-forn').value = r.destinatario || '';
    document.getElementById('edit-tts-valor').value = fmtBRL(r.valor);
    document.getElementById('edit-tts-obs').value = r.observacao || '';
    modalEditTts.showModal();
  }
  document.getElementById('close-modal-edit-tts').addEventListener('click', function(){ modalEditTts.close(); });
  document.getElementById('cancel-edit-tts').addEventListener('click', function(){ modalEditTts.close(); });
  modalEditTts.addEventListener('click', function(e){ if(e.target===modalEditTts) modalEditTts.close(); });

  document.getElementById('btn-save-edit-tts').addEventListener('click', async function(){
    if(editingTtsId==null) return;
    var dateVal = document.getElementById('edit-tts-date').value.trim();
    var tipo = document.getElementById('edit-tts-tipo').value;
    var desc = document.getElementById('edit-tts-desc').value.trim();
    var cat = document.getElementById('edit-tts-cat').value.trim().toUpperCase();
    var forn = document.getElementById('edit-tts-forn').value.trim();
    var valor = parseBRL(document.getElementById('edit-tts-valor').value);
    var obs = document.getElementById('edit-tts-obs').value.trim();
    if(!desc || !valor){ document.getElementById('edit-tts-desc').focus(); return; }
    if(dateVal && !parseDateBR(dateVal)){ alert('Data inválida. Use dd/mm/aaaa (ou só o dia).'); document.getElementById('edit-tts-date').focus(); return; }
    var iso = parseDateBR(dateVal);
    var fields = { tipo: tipo, descricao: desc, categoria: cat, destinatario: forn, valor: valor, observacao: obs };
    if(iso) fields.data = iso;
    var btn = this; btn.disabled = true;
    var ok = await updateTts(editingTtsId, fields);
    btn.disabled = false;
    if(!ok) return;
    renderAll();
    modalEditTts.close();
    editingTtsId = null;
  });
  document.getElementById('btn-delete-edit-tts').addEventListener('click', async function(){
    if(editingTtsId==null) return;
    if(!confirm('Excluir este registro?')) return;
    await deleteTts(editingTtsId);
    modalEditTts.close();
    editingTtsId = null;
  });

  /* ---------------- Relatório PDF (compartilhado: TTS + Lançamentos) ---------------- */
  function escapeHtml(s){
    return String(s==null?'':s).replace(/[&<>"']/g, function(c){
      return c==='&'?'&amp;': c==='<'?'&lt;': c==='>'?'&gt;': c==='"'?'&quot;':'&#39;';
    });
  }

  function populatePdfPeriodoSelect(selectId, rows){
    var sel = document.getElementById(selectId);
    var cur = sel.value;
    var isoSeen = {};
    rows.forEach(function(r){ var m=monthLabel(r.data); if(m && !isoSeen[m]) isoSeen[m]=String(r.data).slice(0,7); });
    var meses = Object.keys(isoSeen).sort(function(a,b){ return isoSeen[b].localeCompare(isoSeen[a]); });
    sel.innerHTML = '<option value="">Geral (todos os lançamentos)</option>' + meses.map(function(m){
      return '<option value="'+isoSeen[m]+'">Só '+m+'</option>';
    }).join('');
    sel.value = cur;
  }

  function categoryBreakdown(rows, valueFn){
    var map = {};
    rows.forEach(function(r){
      var cat = (r.categoria||'').trim().toUpperCase() || 'SEM CATEGORIA';
      map[cat] = (map[cat]||0) + valueFn(r);
    });
    return Object.keys(map).map(function(k){ return {categoria:k, valor:map[k]}; }).sort(function(a,b){ return b.valor-a.valor; });
  }

  function pdfKpiHtml(kpis){
    return '<div class="pdf-kpis">' + kpis.map(function(k){
      return '<div class="pdf-kpi'+(k.tone?' tone-'+k.tone:'')+'"><div class="l">'+escapeHtml(k.label)+'</div><div class="v">'+k.value+'</div></div>';
    }).join('') + '</div>';
  }

  function pdfCategoryBarsHtml(categorias){
    if(!categorias.length) return '<div style="font-size:11px;color:#8b897f;">Sem dados de categoria no período.</div>';
    var total = categorias.reduce(function(a,c){ return a+c.valor; }, 0) || 1;
    var max = Math.max.apply(null, categorias.map(function(c){ return c.valor; })) || 1;
    var bars = categorias.map(function(c){
      var color = categoryColor(c.categoria);
      var pct = c.valor/total*100;
      var widthPct = Math.max(3, c.valor/max*100);
      return '<div class="pdf-catbar-row">' +
        '<div class="pdf-catbar-label"><span class="pdf-catbar-dot" style="background:'+color+'"></span>'+escapeHtml(c.categoria)+'</div>' +
        '<div class="pdf-catbar-track"><div class="pdf-catbar-fill" style="width:'+widthPct+'%;background:'+color+'"></div></div>' +
        '<div class="pdf-catbar-value">'+fmtBRL(c.valor)+' <span style="color:#8b897f;font-weight:500;">('+pct.toFixed(1)+'%)</span></div>' +
      '</div>';
    }).join('');
    var rows = categorias.map(function(c){
      var color = categoryColor(c.categoria);
      var pct = c.valor/total*100;
      return '<tr><td><span class="pdf-cat-pill" style="background:'+color+'">'+escapeHtml(c.categoria)+'</span></td><td class="valcell">'+fmtBRL(c.valor)+'</td><td class="valcell" style="font-weight:500;color:#57564f;">'+pct.toFixed(1)+'%</td></tr>';
    }).join('');
    return '<div class="pdf-catbars">'+bars+'</div>' +
      '<table><thead><tr><th>Categoria</th><th style="text-align:right;">Valor</th><th style="text-align:right;">% do total</th></tr></thead><tbody>'+rows+'</tbody></table>';
  }

  function buildPdfHtml(config){
    var html = '';
    html += '<div class="pdf-cover">';
    html += '<div><div class="pdf-cover-brand">🏗️ Obra Creche Chorozinho</div><h1>'+escapeHtml(config.titulo)+'</h1><div class="pdf-sub">Período: '+escapeHtml(config.periodoLabel)+' · '+config.count+' registro(s)</div></div>';
    html += '<div class="pdf-meta">Gerado em<br>'+config.geradoEm.toLocaleDateString('pt-BR')+' às '+config.geradoEm.toLocaleTimeString('pt-BR')+'</div>';
    html += '</div>';

    html += pdfKpiHtml(config.kpis);

    html += '<div class="pdf-section"><div class="pdf-section-title">Gastos por categoria</div>' + pdfCategoryBarsHtml(config.categorias) + '</div>';

    html += '<div class="pdf-section"><div class="pdf-section-title">'+escapeHtml(config.principaisTitulo)+'</div>';
    html += config.principaisRowsHtml
      ? ('<table>'+(config.principaisColgroupHtml||'')+'<thead>'+config.principaisHeadHtml+'</thead><tbody>'+config.principaisRowsHtml+'</tbody></table>')
      : '<div style="font-size:11px;color:#8b897f;">Nenhum registro no período selecionado.</div>';
    html += '</div>';

    html += '<div class="pdf-detail-page"><div class="pdf-section-title">'+escapeHtml(config.ledgerTitulo)+'</div>';
    html += config.ledgerRowsHtml
      ? ('<table>'+(config.ledgerColgroupHtml||'')+'<thead>'+config.ledgerHeadHtml+'</thead><tbody>'+config.ledgerRowsHtml+'</tbody></table>')
      : '<div style="font-size:11px;color:#8b897f;">Nenhum registro no período selecionado.</div>';
    html += '</div>';

    html += '<div class="pdf-footer"><span>Relatório gerado automaticamente pelo sistema de controle de custos.</span><span>Obra Creche Chorozinho · CE — Creche</span></div>';

    document.getElementById('pdf-report').innerHTML = html;
  }

  function buildTtsPdfReport(periodo){
    var sorted = ttsData.slice().sort(function(a,b){ return (a.data||'').localeCompare(b.data||'') || (a.id-b.id); });
    var filtered = periodo ? sorted.filter(function(r){ return String(r.data||'').slice(0,7)===periodo; }) : sorted;
    var accMap = computeAccumulated(ttsData, function(r){ return r.tipo==='entrada' ? (Number(r.valor)||0) : -(Number(r.valor)||0); });

    var totalEntradas = filtered.reduce(function(a,r){ return a + (r.tipo==='entrada'?(Number(r.valor)||0):0); }, 0);
    var totalSaidas = filtered.reduce(function(a,r){ return a + (r.tipo==='saida'?(Number(r.valor)||0):0); }, 0);
    var saldoPeriodo = totalEntradas - totalSaidas;

    var saldoAcumulado = 0;
    sorted.forEach(function(r){
      if(!periodo || String(r.data||'').slice(0,7) <= periodo){
        saldoAcumulado += r.tipo==='entrada' ? (Number(r.valor)||0) : -(Number(r.valor)||0);
      }
    });

    var saidas = filtered.filter(function(r){ return r.tipo==='saida'; });
    var categorias = categoryBreakdown(saidas, function(r){ return Number(r.valor)||0; });
    var principais = saidas.slice().sort(function(a,b){ return (Number(b.valor)||0) - (Number(a.valor)||0); }).slice(0, 10);

    var principaisColgroup = '<colgroup>' +
      '<col style="width:10%"><col style="width:30%"><col style="width:16%">' +
      '<col style="width:29%"><col style="width:15%">' +
      '</colgroup>';
    var principaisHead = '<tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Destinatário</th><th style="text-align:right;">Valor</th></tr>';
    var principaisRows = principais.map(function(r){
      var color = categoryColor(r.categoria);
      return '<tr><td>'+fmtDateBR(r.data)+'</td><td>'+escapeHtml(r.descricao)+'</td><td><span class="pdf-cat-pill" style="background:'+color+'">'+escapeHtml(r.categoria||'Sem categoria')+'</span></td><td>'+escapeHtml(r.destinatario)+'</td><td class="valcell saida-val">'+fmtBRL(r.valor)+'</td></tr>';
    }).join('');

    var ledgerColgroup = '<colgroup>' +
      '<col style="width:8%"><col style="width:21%"><col style="width:8%">' +
      '<col style="width:11%"><col style="width:24%"><col style="width:13%"><col style="width:15%">' +
      '</colgroup>';
    var ledgerHead = '<tr><th>Data</th><th>Descrição</th><th>Tipo</th><th>Categoria</th><th>Destinatário</th><th style="text-align:right;">Valor</th><th style="text-align:right;">Acumulado</th></tr>';
    var ledgerRows = filtered.map(function(r){
      var cls = r.tipo==='entrada' ? 'entrada-val' : 'saida-val';
      var sinal = r.tipo==='entrada' ? '+ ' : '− ';
      var catHtml = r.categoria ? '<span class="pdf-cat-pill" style="background:'+categoryColor(r.categoria)+'">'+escapeHtml(r.categoria)+'</span>' : '<span style="color:#8b897f;">—</span>';
      var acc = accMap[r.id];
      var accCls = acc<0 ? 'valcell saida-val' : 'valcell';
      return '<tr><td>'+fmtDateBR(r.data)+'</td><td>'+escapeHtml(r.descricao)+'</td><td>'+(r.tipo==='entrada'?'Entrada':'Saída')+'</td><td>'+catHtml+'</td><td>'+escapeHtml(r.destinatario)+'</td><td class="valcell '+cls+'">'+sinal+fmtBRL(r.valor)+'</td><td class="'+accCls+'">'+fmtBRL(acc)+'</td></tr>';
    }).join('');

    buildPdfHtml({
      titulo: 'Relatório de Caixa TTS Inter',
      periodoLabel: periodo ? monthLabel(periodo + '-01') : 'Geral (todo o período)',
      count: filtered.length,
      kpis: [
        {label:'Total de entradas', value: fmtBRL(totalEntradas), tone:'good'},
        {label:'Total pago (saídas)', value: fmtBRL(totalSaidas), tone:'crit'},
        {label:'Saldo do período', value: fmtBRL(saldoPeriodo), tone: saldoPeriodo<0?'crit':'accent'},
        {label:'Saldo em caixa (acumulado)', value: fmtBRL(saldoAcumulado), tone: saldoAcumulado<0?'crit':'accent'}
      ],
      categorias: categorias,
      principaisTitulo: 'Principais pagamentos' + (periodo?' no período':''),
      principaisHeadHtml: principaisHead,
      principaisColgroupHtml: principaisColgroup,
      principaisRowsHtml: principaisRows,
      ledgerTitulo: 'Lançamentos detalhados' + (periodo?' do período':''),
      ledgerHeadHtml: ledgerHead,
      ledgerColgroupHtml: ledgerColgroup,
      ledgerRowsHtml: ledgerRows,
      geradoEm: new Date()
    });
  }

  function buildLancPdfReport(periodo){
    var sorted = lancData.slice().sort(function(a,b){ return (a.data||'').localeCompare(b.data||'') || (a.id-b.id); });
    var accMap = computeAccumulated(lancData, function(r){ return Number(r.valor)||0; });
    var filtered = periodo ? sorted.filter(function(r){ return String(r.data||'').slice(0,7)===periodo; }) : sorted;

    var totalInvestido = filtered.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);
    var fornSet = {}; filtered.forEach(function(r){ if(r.destinatario) fornSet[r.destinatario.trim()]=true; });
    var pendentes = filtered.filter(function(r){ return (r.pago_por||'OBRA').trim().toUpperCase()!=='OBRA' && !r.reembolsado; });
    var totalPendente = pendentes.reduce(function(a,r){ return a+(Number(r.valor)||0); }, 0);

    var categorias = categoryBreakdown(filtered, function(r){ return Number(r.valor)||0; });
    var principais = filtered.slice().sort(function(a,b){ return (Number(b.valor)||0) - (Number(a.valor)||0); }).slice(0, 10);

    var principaisColgroup = '<colgroup>' +
      '<col style="width:10%"><col style="width:30%"><col style="width:16%">' +
      '<col style="width:29%"><col style="width:15%">' +
      '</colgroup>';
    var principaisHead = '<tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Fornecedor</th><th style="text-align:right;">Valor</th></tr>';
    var principaisRows = principais.map(function(r){
      var color = categoryColor(r.categoria);
      return '<tr><td>'+fmtDateBR(r.data)+'</td><td>'+escapeHtml(r.descricao)+'</td><td><span class="pdf-cat-pill" style="background:'+color+'">'+escapeHtml(r.categoria||'Sem categoria')+'</span></td><td>'+escapeHtml(r.destinatario)+'</td><td class="valcell saida-val">'+fmtBRL(r.valor)+'</td></tr>';
    }).join('');

    var ledgerColgroup = '<colgroup>' +
      '<col style="width:8%"><col style="width:22%"><col style="width:12%">' +
      '<col style="width:10%"><col style="width:23%"><col style="width:13%"><col style="width:12%">' +
      '</colgroup>';
    var ledgerHead = '<tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pago por</th><th>Fornecedor</th><th style="text-align:right;">Valor</th><th style="text-align:right;">Acumulado</th></tr>';
    var ledgerRows = filtered.map(function(r){
      var catHtml = r.categoria ? '<span class="pdf-cat-pill" style="background:'+categoryColor(r.categoria)+'">'+escapeHtml(r.categoria)+'</span>' : '<span style="color:#8b897f;">—</span>';
      var acc = accMap[r.id];
      var accCls = acc<0 ? 'valcell saida-val' : 'valcell';
      return '<tr><td>'+fmtDateBR(r.data)+'</td><td>'+escapeHtml(r.descricao)+'</td><td>'+catHtml+'</td><td>'+escapeHtml((r.pago_por||'OBRA').trim())+'</td><td>'+escapeHtml(r.destinatario)+'</td><td class="valcell saida-val">'+fmtBRL(r.valor)+'</td><td class="'+accCls+'">'+fmtBRL(acc)+'</td></tr>';
    }).join('');

    buildPdfHtml({
      titulo: 'Relatório de Lançamentos (Custos)',
      periodoLabel: periodo ? monthLabel(periodo + '-01') : 'Geral (todo o período)',
      count: filtered.length,
      kpis: [
        {label:'Total investido', value: fmtBRL(totalInvestido), tone:'accent'},
        {label:'Lançamentos', value: String(filtered.length), tone:''},
        {label:'Fornecedores distintos', value: String(Object.keys(fornSet).length), tone:''},
        {label:'Reembolsos pendentes', value: fmtBRL(totalPendente), tone: totalPendente>0?'crit':'good'}
      ],
      categorias: categorias,
      principaisTitulo: 'Principais gastos' + (periodo?' no período':''),
      principaisHeadHtml: principaisHead,
      principaisColgroupHtml: principaisColgroup,
      principaisRowsHtml: principaisRows,
      ledgerTitulo: 'Lançamentos detalhados' + (periodo?' do período':''),
      ledgerHeadHtml: ledgerHead,
      ledgerColgroupHtml: ledgerColgroup,
      ledgerRowsHtml: ledgerRows,
      geradoEm: new Date()
    });
  }

  var modalPdfTts = document.getElementById('modal-pdf-tts');
  document.getElementById('btn-open-pdf-tts').addEventListener('click', function(){
    populatePdfPeriodoSelect('pdf-tts-periodo', ttsData);
    modalPdfTts.showModal();
  });
  document.getElementById('close-modal-pdf-tts').addEventListener('click', function(){ modalPdfTts.close(); });
  document.getElementById('cancel-pdf-tts').addEventListener('click', function(){ modalPdfTts.close(); });
  modalPdfTts.addEventListener('click', function(e){ if(e.target===modalPdfTts) modalPdfTts.close(); });
  document.getElementById('btn-gerar-pdf-tts').addEventListener('click', function(){
    var periodo = document.getElementById('pdf-tts-periodo').value;
    buildTtsPdfReport(periodo);
    modalPdfTts.close();
    setTimeout(function(){ window.print(); }, 80);
  });

  var modalPdfLanc = document.getElementById('modal-pdf-lanc');
  document.getElementById('btn-open-pdf-lanc').addEventListener('click', function(){
    populatePdfPeriodoSelect('pdf-lanc-periodo', lancData);
    modalPdfLanc.showModal();
  });
  document.getElementById('close-modal-pdf-lanc').addEventListener('click', function(){ modalPdfLanc.close(); });
  document.getElementById('cancel-pdf-lanc').addEventListener('click', function(){ modalPdfLanc.close(); });
  modalPdfLanc.addEventListener('click', function(e){ if(e.target===modalPdfLanc) modalPdfLanc.close(); });
  document.getElementById('btn-gerar-pdf-lanc').addEventListener('click', function(){
    var periodo = document.getElementById('pdf-lanc-periodo').value;
    buildLancPdfReport(periodo);
    modalPdfLanc.close();
    setTimeout(function(){ window.print(); }, 80);
  });

  updateCatPreview('new-lanc-cat','new-lanc-cat-dot','new-lanc-cat-label');
  updateCatPreview('new-tts-cat','new-tts-cat-dot','new-tts-cat-label');
  updateCatPreview('edit-lanc-cat','edit-lanc-cat-dot','edit-lanc-cat-label');
  updateCatPreview('edit-tts-cat','edit-tts-cat-dot','edit-tts-cat-label');

  /* ---------------- Aportes: filtros e modais ---------------- */
  ['filter-aporte-search','filter-aporte-socio','filter-aporte-status','sort-aporte-order'].forEach(function(id){
    var el = document.getElementById(id);
    el.addEventListener(id==='filter-aporte-search' ? 'input' : 'change', renderAportes);
  });

  var modalAddAporte = document.getElementById('modal-add-aporte');
  document.getElementById('btn-open-add-aporte').addEventListener('click', function(){
    document.getElementById('new-aporte-date').value = hojeBR();
    modalAddAporte.showModal();
    document.getElementById('new-aporte-socio').focus();
  });
  document.getElementById('close-modal-add-aporte').addEventListener('click', function(){ modalAddAporte.close(); });
  document.getElementById('cancel-add-aporte').addEventListener('click', function(){ modalAddAporte.close(); });
  modalAddAporte.addEventListener('click', function(e){ if(e.target===modalAddAporte) modalAddAporte.close(); });

  document.getElementById('btn-add-aporte').addEventListener('click', async function(){
    var dateVal = document.getElementById('new-aporte-date').value.trim();
    var socio = document.getElementById('new-aporte-socio').value.trim();
    var valor = parseBRL(document.getElementById('new-aporte-valor').value);
    var obs = document.getElementById('new-aporte-obs').value.trim();
    if(!socio){ document.getElementById('new-aporte-socio').focus(); return; }
    if(!valor || valor <= 0){ document.getElementById('new-aporte-valor').focus(); return; }
    if(dateVal && !parseDateBR(dateVal)){ alert('Data inválida. Use dd/mm/aaaa (ou só o dia).'); document.getElementById('new-aporte-date').focus(); return; }
    var iso = parseDateBR(dateVal) || hojeISO();
    var btn = this; btn.disabled = true;
    var newRow = await addAporte({ data: iso, socio: socio, valor: valor, observacao: obs || null });
    btn.disabled = false;
    if(!newRow) return;
    ['new-aporte-date','new-aporte-socio','new-aporte-valor','new-aporte-obs'].forEach(function(id){ document.getElementById(id).value=''; });
    renderAll();
    modalAddAporte.close();
  });

  var modalEditAporte = document.getElementById('modal-edit-aporte');
  function openEditAporte(r){
    editingAporteId = r.id;
    document.getElementById('edit-aporte-date').value = fmtDateBR(r.data);
    document.getElementById('edit-aporte-valor').value = fmtBRL(r.valor);
    document.getElementById('edit-aporte-socio').value = r.socio || '';
    document.getElementById('edit-aporte-devolvido').value = (Number(r.valor_devolvido)||0) > 0 ? fmtBRL(r.valor_devolvido) : '';
    document.getElementById('edit-aporte-devdate').value = r.data_devolucao ? fmtDateBR(r.data_devolucao) : '';
    document.getElementById('edit-aporte-obs').value = r.observacao || '';
    modalEditAporte.showModal();
  }
  document.getElementById('close-modal-edit-aporte').addEventListener('click', function(){ modalEditAporte.close(); });
  document.getElementById('cancel-edit-aporte').addEventListener('click', function(){ modalEditAporte.close(); });
  modalEditAporte.addEventListener('click', function(e){ if(e.target===modalEditAporte) modalEditAporte.close(); });
  modalEditAporte.addEventListener('close', function(){ editingAporteId = null; });

  document.getElementById('btn-delete-edit-aporte').addEventListener('click', async function(){
    if(editingAporteId == null) return;
    if(!confirm('Excluir este aporte?')) return;
    var id = editingAporteId;
    modalEditAporte.close();
    await deleteAporte(id);
  });

  document.getElementById('btn-save-edit-aporte').addEventListener('click', async function(){
    if(editingAporteId == null) return;
    var dateVal = document.getElementById('edit-aporte-date').value.trim();
    var socio = document.getElementById('edit-aporte-socio').value.trim();
    var valor = parseBRL(document.getElementById('edit-aporte-valor').value);
    var dev = parseBRL(document.getElementById('edit-aporte-devolvido').value);
    var devDateVal = document.getElementById('edit-aporte-devdate').value.trim();
    var obs = document.getElementById('edit-aporte-obs').value.trim();
    if(!socio){ document.getElementById('edit-aporte-socio').focus(); return; }
    if(!valor || valor <= 0){ document.getElementById('edit-aporte-valor').focus(); return; }
    if(dateVal && !parseDateBR(dateVal)){ alert('Data inválida. Use dd/mm/aaaa (ou só o dia).'); document.getElementById('edit-aporte-date').focus(); return; }
    if(devDateVal && !parseDateBR(devDateVal)){ alert('Data da devolução inválida. Use dd/mm/aaaa (ou só o dia).'); document.getElementById('edit-aporte-devdate').focus(); return; }
    if(dev > valor + 0.004){ alert('O valor devolvido não pode ser maior que o valor aportado.'); document.getElementById('edit-aporte-devolvido').focus(); return; }
    var fields = { socio: socio, valor: valor, valor_devolvido: dev, observacao: obs || null };
    var iso = parseDateBR(dateVal);
    if(iso) fields.data = iso;
    fields.data_devolucao = dev > 0 ? (parseDateBR(devDateVal) || hojeISO()) : null;
    var btn = this; btn.disabled = true;
    var ok = await updateAporte(editingAporteId, fields);
    btn.disabled = false;
    if(!ok) return;
    renderAll();
    modalEditAporte.close();
  });

  /* ---------------- Realtime: reload (debounced) when anyone changes data ---------------- */
  var realtimeTimer = null;
  function scheduleReload(){
    clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(loadAll, 500);
  }
  sb.channel('creche:lancamentos').on('postgres_changes', {event:'*', schema:'creche', table:'lancamentos'}, scheduleReload).subscribe();
  sb.channel('creche:tts_inter').on('postgres_changes', {event:'*', schema:'creche', table:'tts_inter'}, scheduleReload).subscribe();
  sb.channel('creche:aportes_socios').on('postgres_changes', {event:'*', schema:'creche', table:'aportes_socios'}, scheduleReload).subscribe();
})();
