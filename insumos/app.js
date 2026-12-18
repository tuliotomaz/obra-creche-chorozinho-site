(function(){
  "use strict";

  var SUPABASE_URL = 'https://ivahlwvrwjrvvbwquykp.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_eZtoqGFCHqwNIFqIUpO0Yg_MmD4Vtur';
  var XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';

  if(!window.supabase){
    setConn('bad', 'Não foi possível carregar a biblioteca do Supabase (verifique sua conexão)');
    return;
  }
  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { db: { schema: 'creche' } });

  /* ---------------- Auth guard ---------------- */
  var appRootEl = document.getElementById('app-root');
  var authReady = false;
  sb.auth.onAuthStateChange(function(event, session){
    if(!session){ window.location.href = '/'; return; }
    if(!authReady){ authReady = true; appRootEl.style.visibility = 'visible'; loadAll(); }
  });
  document.getElementById('btn-logout').addEventListener('click', function(){ sb.auth.signOut(); });

  /* ---------------- Insumos controlados ---------------- */
  var INSUMOS = [
    { k:'cimento',          nome:'Cimento',                  un:'sc 50 kg', dec:0 },
    { k:'cal',              nome:'Cal hidratada',            un:'sc 20 kg', dec:0 },
    { k:'areia',            nome:'Areia média',              un:'m³',       dec:1 },
    { k:'brita',            nome:'Brita',                    un:'m³',       dec:1 },
    { k:'concreto_usinado', nome:'Concreto usinado',         un:'m³',       dec:1 },
    { k:'aco',              nome:'Aço CA-50 / CA-60',        un:'kg',       dec:0 },
    { k:'bloco14',          nome:'Bloco cerâmico 14x19x39',  un:'un',       dec:0 },
    { k:'bloco9',           nome:'Bloco cerâmico 9x19x39',   un:'un',       dec:0 },
    { k:'bloco9h',          nome:'Bloco cerâmico 9x19x19',   un:'un',       dec:0 },
    { k:'arg_colante',      nome:'Argamassa colante',        un:'sc 20 kg', dec:0 },
    { k:'telha',            nome:'Telha termoacústica',      un:'m²',       dec:0 }
  ];
  var INS = {}; INSUMOS.forEach(function(i){ INS[i.k] = i; });

  /* ---------------- Consumos típicos (SINAPI) ----------------
     Traços por m³ de argamassa/concreto: cimento (kg), cal (kg), areia (m³), brita (m³). */
  var T13   = { c:450, a:1.15 };            // argamassa 1:3 (cimento:areia) — chapisco, proteção mecânica
  var T128  = { c:160, cal:145, a:1.16 };   // argamassa 1:2:8 (cimento:cal:areia) — reboco e assentamento
  var T14   = { c:360, a:1.17 };            // argamassa 1:4 (cimento:areia) — contrapiso
  var MAGRO = { c:220, a:0.62, b:0.80 };    // concreto magro
  var C20   = { c:330, a:0.70, b:0.80 };    // concreto fck 20 feito em obra

  function mix(vol, t, extra){
    var o = {};
    if(t.c)   o.cimento = vol * t.c / 50;
    if(t.cal) o.cal     = vol * t.cal / 20;
    if(t.a)   o.areia   = vol * t.a;
    if(t.b)   o.brita   = vol * t.b;
    if(extra) Object.keys(extra).forEach(function(k){ o[k] = extra[k]; });
    return o;
  }
  function num1(re, s, def){ var m = re.exec(s); return m ? parseFloat(m[1].replace(',','.')) : def; }

  function consumosPara(descricao, unidade){
    var D = String(descricao||'').toUpperCase();
    var U = String(unidade||'').toUpperCase().replace('²','2').replace('³','3').trim();
    var ext = /FACHADA|EXTERNA/.test(D);

    if(/ARMA[ÇC][ÃA]O/.test(D) && /CA-?\s?(50|60)/.test(D) && U==='KG') return { aco:1.10 };
    if(/ESTACA ESCAVADA/.test(D) && U==='M'){
      var d = num1(/(\d+(?:[.,]\d+)?)\s*CM DE DI[ÂA]METRO/, D, 0);
      if(d) return { concreto_usinado: Math.PI * Math.pow(d/200, 2) * 1.10 };
    }
    if(/CONCRETAGEM/.test(D) && /FCK/.test(D) && U==='M3') return { concreto_usinado:1.05 };
    if(/LASTRO DE CONCRETO MAGRO/.test(D)){
      if(U==='M2') return mix(num1(/ESPESSURA DE \*?(\d+)\*?\s*CM/, D, 5)/100*1.05, MAGRO);
      if(U==='M3') return mix(1.05, MAGRO);
    }
    if(/LASTRO COM MATERIAL GRANULAR/.test(D) && U==='M3') return { brita:1.15 };
    if(/CHAPISCO/.test(D) && U==='M2') return mix(ext ? 0.0060 : 0.0042, T13);
    if(/(EMBO[ÇC]O|MASSA [ÚU]NICA)/.test(D) && /1:2:8/.test(D) && U==='M2'){
      var e = num1(/ESPESSURA DE (\d+)\s*MM/, D, ext ? 25 : 20);
      return mix(e/1000*1.10, T128);
    }
    if(/CONTRAPISO/.test(D) && /1:4/.test(D) && U==='M2') return mix(num1(/ESPESSURA \*?(\d+)\*?\s*CM/, D, 3)/100*1.10, T14);
    if(/PROTE[ÇC][ÃA]O MEC[ÂA]NICA/.test(D) && /1:3/.test(D) && U==='M2') return mix(num1(/E\s*=\s*(\d+)/, D, 3)/100*1.10, T13);
    if(/ALVENARIA DE VEDA[ÇC][ÃA]O DE BLOCOS CER[ÂA]MICOS/.test(D) && U==='M2'){
      if(/14\s*X\s*19\s*X\s*39/.test(D)) return mix(0.0105, T128, { bloco14:13.35 });
      if(/9\s*X\s*19\s*X\s*39/.test(D))  return mix(0.0071, T128, { bloco9:13.35 });
      if(/9\s*X\s*19\s*X\s*19/.test(D))  return mix(0.0105, T128, { bloco9h:25.6 });
      if(/MACI[ÇC]OS/.test(D))           return mix(0.0240, T128);
    }
    if(/VERGA/.test(D) && /CONCRETO/.test(D) && U==='M') return mix(num1(/ESPESSURA DE \*?(\d+)\*?\s*CM/, D, 10)/100*0.10*1.05, C20);
    if(/(PASSEIO|PISO DE CONCRETO COM CONCRETO MOLDADO IN LOCO)/.test(D) && /FEITO EM OBRA/.test(D) && U==='M2'){
      return mix(num1(/ESPESSURA \*?(\d+)\*?\s*CM/, D, 8)/100*1.05, C20);
    }
    if(/GUIA \(MEIO-FIO\)/.test(D) && /CONCRETO/.test(D) && U==='M') return mix(0.040*1.05, C20);
    if(/COLCH[ÃA]O DRENANTE DE AREIA/.test(D) && U==='M3') return { areia:1.10 };
    if(/INTERTRAVADO/.test(D) && U==='M2') return { areia:0.06 };
    if(/REVESTIMENTO CER[ÂA]MICO PARA PAREDES/.test(D) && U==='M2') return { arg_colante:0.25 };
    if(/REVESTIMENTO CER[ÂA]MICO PARA PISO/.test(D) && U==='M2') return { arg_colante:0.30 };
    if(/TELHA/.test(D) && /TERMO/.test(D) && U==='M2') return { telha:1.05 };
    return null;
  }

  /* ---------------- Helpers ---------------- */
  function escapeHtml(s){
    return String(s==null?'':s).replace(/[&<>"']/g, function(c){
      return c==='&'?'&amp;': c==='<'?'&lt;': c==='>'?'&gt;': c==='"'?'&quot;':'&#39;';
    });
  }
  function fmtDateBR(iso){
    if(!iso) return '';
    var p = String(iso).slice(0,10).split('-');
    return p.length===3 ? p[2]+'/'+p[1]+'/'+p[0] : iso;
  }
  function parseDateBR(s){
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s||'').trim());
    return m ? m[3]+'-'+m[2]+'-'+m[1] : null;
  }
  function parseNum(s){
    s = String(s==null?'':s).trim().replace(/\s|R\$/g,'');
    if(!s) return NaN;
    if(s.indexOf(',')>-1) s = s.replace(/\./g,'').replace(',','.');
    else if(/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g,'');
    return parseFloat(s);
  }
  function fmt(n, dec){
    if(n==null || isNaN(n)) return '—';
    return Number(n).toLocaleString('pt-BR', { minimumFractionDigits:dec, maximumFractionDigits:dec });
  }
  function fmtCoef(n){
    if(!n) return '0';
    var dec = n >= 10 ? 2 : n >= 1 ? 3 : 4;
    return Number(n).toLocaleString('pt-BR', { maximumFractionDigits:dec });
  }
  var BRL = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
  function setConn(kind, text){
    var t = document.getElementById('conn-text'), d = document.getElementById('conn-dot');
    if(t) t.textContent = text;
    if(d){ d.classList.remove('warn','bad'); if(kind==='warn') d.classList.add('warn'); if(kind==='bad') d.classList.add('bad'); }
  }
  function itemKey(item){
    return String(item||'').split('.').map(function(p){ var n = parseInt(p,10); return isNaN(n) ? p : ('0000'+n).slice(-4); }).join('.');
  }

  /* ---------------- State ---------------- */
  var servicos = [], movs = [];
  var selected = null, editingMov = null, editingServ = null;

  async function loadAll(){
    setConn('warn', 'Carregando…');
    var r1 = await sb.from('insumo_servicos').select('*');
    var r2 = await sb.from('insumo_movimentos').select('*').order('data',{ascending:false}).order('id',{ascending:false});
    var err = r1.error || r2.error;
    if(err){ setConn('bad', 'Erro ao carregar dados: ' + err.message); return; }
    servicos = (r1.data||[]).sort(function(a,b){ return itemKey(a.item).localeCompare(itemKey(b.item)); });
    movs = r2.data || [];
    setConn('ok', 'Conectado · gravação automática');
    renderAll();
  }

  /* ---------------- Cálculos ---------------- */
  function calcInsumo(k){
    var orc = 0, teo = 0, linhas = [];
    servicos.forEach(function(s){
      var c = Number((s.consumos||{})[k]) || 0;
      if(!c) return;
      var o = (Number(s.qtd_orcada)||0) * c, t = (Number(s.qtd_medida)||0) * c;
      orc += o; teo += t;
      linhas.push({ s:s, c:c, o:o, t:t });
    });
    var mk = movs.filter(function(m){ return m.insumo===k; });
    var compras = mk.filter(function(m){ return m.tipo==='compra'; });
    var contagens = mk.filter(function(m){ return m.tipo==='estoque'; }).sort(function(a,b){ return (b.data||'').localeCompare(a.data||'') || (b.id-a.id); });
    var ultima = contagens[0] || null;
    var comprado = compras.reduce(function(a,m){ return a + (Number(m.quantidade)||0); }, 0);
    var gasto = compras.reduce(function(a,m){ return a + (Number(m.valor)||0); }, 0);
    var consumido = null, estoque = null;
    if(compras.length || ultima){
      if(ultima){
        estoque = Number(ultima.quantidade)||0;
        var ate = compras.filter(function(m){ return (m.data||'') <= (ultima.data||''); }).reduce(function(a,m){ return a + (Number(m.quantidade)||0); }, 0);
        consumido = Math.max(0, ate - estoque);
      } else {
        consumido = comprado;
      }
    }
    var dif = consumido==null ? null : consumido - teo;
    var pct = (dif!=null && teo>0) ? dif/teo : null;
    return { k:k, orc:orc, teo:teo, linhas:linhas, comprado:comprado, gasto:gasto, estoque:estoque, ultima:ultima, consumido:consumido, dif:dif, pct:pct, temCompra:compras.length>0 };
  }

  function situacao(r){
    if(!r.temCompra && !r.ultima) return { cls:'neutral', txt:'Sem compras lançadas' };
    if(r.teo<=0 && r.consumido>0) return { cls:'warn', txt:'Consumo sem serviço medido' };
    if(r.pct==null) return { cls:'neutral', txt:'—' };
    var p = Math.round(Math.abs(r.pct)*100);
    if(r.pct > 0.15) return { cls:'crit', txt:'Acima ' + p + '%' };
    if(r.pct > 0.05) return { cls:'warn', txt:'Acima ' + p + '%' };
    if(r.pct < -0.15) return { cls:'warn', txt:'Abaixo ' + p + '% — conferir lançamentos' };
    return { cls:'ok', txt:'Dentro do previsto' };
  }

  /* ---------------- Render ---------------- */
  function renderAll(){
    var res = INSUMOS.map(function(i){ return calcInsumo(i.k); });
    renderKpis(res);
    renderPainel(res);
    renderDetail(res);
    renderMovs();
    renderServicos();
    populateInsumoSelects();
    document.getElementById('last-updated-note').textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR');
  }

  function medicaoRef(){
    var cnt = {};
    servicos.forEach(function(s){ if(s.medicao_ref) cnt[s.medicao_ref] = (cnt[s.medicao_ref]||0) + 1; });
    var best = null;
    Object.keys(cnt).forEach(function(k){ if(!best || cnt[k] > cnt[best]) best = k; });
    return best;
  }

  function renderKpis(res){
    var cim = res[0];
    var sit = situacao(cim);
    var ref = medicaoRef();
    var corCons = sit.cls==='crit' ? 'crit' : sit.cls==='warn' ? 'warn' : sit.cls==='ok' ? 'good' : '';
    document.getElementById('kpi-grid').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Medição de referência</div><div class="kpi-value" style="font-size:19px;">'+escapeHtml(ref ? ref.split(' (')[0] : '—')+'</div><div class="kpi-foot">'+escapeHtml(ref && ref.indexOf(' (')>-1 ? ref.slice(ref.indexOf(' (')+2, -1) : (servicos.length + ' serviços acompanhados'))+'</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Cimento orçado (obra toda)</div><div class="kpi-value tabular">'+fmt(cim.orc,0)+' sc</div><div class="kpi-foot">≈ '+fmt(cim.orc*50/1000,1)+' t de cimento</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Cimento até a medição</div><div class="kpi-value tabular">'+fmt(cim.teo,0)+' sc</div><div class="kpi-foot">quanto deveria ter sido gasto pelo que já foi medido</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Cimento consumido</div><div class="kpi-value tabular '+corCons+'">'+(cim.consumido==null ? '—' : fmt(cim.consumido,0)+' sc')+'</div><div class="kpi-foot">'+escapeHtml(cim.consumido==null ? 'lance as compras de cimento' : sit.txt)+'</div></div>';
  }

  function renderPainel(res){
    var tbody = document.getElementById('tbody-painel');
    tbody.innerHTML = '';
    var linhas = res.filter(function(r){ return r.orc>0 || r.temCompra || r.ultima; });
    if(!linhas.length){
      tbody.innerHTML = '<tr><td colspan="8" class="empty-note">Nenhum serviço cadastrado ainda — use “Importar medição (Excel)” no fim da página.</td></tr>';
      return;
    }
    linhas.forEach(function(r){
      var i = INS[r.k], sit = situacao(r);
      var pctObra = r.orc>0 ? Math.min(100, r.teo/r.orc*100) : 0;
      var tr = document.createElement('tr');
      tr.className = 'row-clickable' + (selected===r.k ? ' selected' : '');
      tr.title = 'Ver de quais serviços vem este insumo';
      tr.innerHTML =
        '<td><div class="ins-name">'+escapeHtml(i.nome)+'</div><div class="ins-unit">'+escapeHtml(i.un)+'</div></td>' +
        '<td class="num">'+fmt(r.orc,i.dec)+'</td>' +
        '<td class="num">'+fmt(r.teo,i.dec)+'<div class="bar" title="'+fmt(pctObra,0)+'% do orçado"><span style="width:'+pctObra.toFixed(1)+'%"></span></div></td>' +
        '<td class="num">'+(r.temCompra ? fmt(r.comprado,i.dec) : '—')+(r.gasto ? '<div class="ins-unit">'+BRL.format(r.gasto)+'</div>' : '')+'</td>' +
        '<td class="num">'+(r.ultima ? fmt(r.estoque,i.dec)+'<div class="ins-unit">'+fmtDateBR(r.ultima.data)+'</div>' : '<span class="ins-unit">sem contagem</span>')+'</td>' +
        '<td class="num">'+(r.consumido==null ? '—' : fmt(r.consumido,i.dec))+'</td>' +
        '<td class="num">'+(r.dif==null ? '—' : (r.dif>0?'+':'')+fmt(r.dif,i.dec))+'</td>' +
        '<td><span class="pill '+sit.cls+'">'+escapeHtml(sit.txt)+'</span></td>';
      tr.addEventListener('click', function(){ selected = (selected===r.k ? null : r.k); renderAll(); });
      tbody.appendChild(tr);
    });
  }

  function renderDetail(res){
    var box = document.getElementById('detail-box');
    if(!selected){ box.hidden = true; return; }
    var r = res.filter(function(x){ return x.k===selected; })[0];
    var i = INS[selected];
    box.hidden = false;
    document.getElementById('detail-title').textContent = 'De onde vem o ' + i.nome.toLowerCase() + ' orçado (' + i.un + ')';
    var tb = document.getElementById('tbody-detail');
    var linhas = r.linhas.slice().sort(function(a,b){ return b.o - a.o; });
    if(!linhas.length){ tb.innerHTML = '<tr><td colspan="7" class="empty-note">Nenhum serviço da planilha consome este insumo.</td></tr>'; return; }
    tb.innerHTML = linhas.map(function(l){
      return '<tr><td class="tabular">'+escapeHtml(l.s.item)+'</td><td>'+escapeHtml(l.s.descricao)+'</td>' +
        '<td class="num">'+fmt(l.s.qtd_orcada,2)+' '+escapeHtml(l.s.unidade||'')+'</td><td class="num">'+fmt(l.s.qtd_medida,2)+'</td>' +
        '<td class="num">'+fmtCoef(l.c)+'</td><td class="num">'+fmt(l.o,i.dec)+'</td><td class="num">'+fmt(l.t,i.dec)+'</td></tr>';
    }).join('') +
    '<tr><td></td><td style="font-weight:800;">Total</td><td></td><td></td><td></td><td class="num" style="font-weight:800;">'+fmt(r.orc,i.dec)+'</td><td class="num" style="font-weight:800;">'+fmt(r.teo,i.dec)+'</td></tr>';
  }

  function renderMovs(){
    var fi = document.getElementById('filter-insumo').value;
    var ft = document.getElementById('filter-tipo').value;
    var rows = movs.filter(function(m){ return (!fi || m.insumo===fi) && (!ft || m.tipo===ft); });
    var tb = document.getElementById('tbody-mov');
    tb.innerHTML = '';
    document.getElementById('mov-count').textContent = rows.length + ' registro' + (rows.length===1?'':'s');
    if(!rows.length){ tb.innerHTML = '<tr><td colspan="8" class="empty-note">Nenhuma compra ou contagem lançada ainda.</td></tr>'; return; }
    rows.forEach(function(m){
      var i = INS[m.insumo] || { nome:m.insumo, un:'', dec:2 };
      var tr = document.createElement('tr');
      tr.className = 'row-clickable'; tr.title = 'Toque para editar';
      tr.innerHTML =
        '<td class="col-date tabular">'+fmtDateBR(m.data)+'</td>' +
        '<td><span class="pill '+(m.tipo==='compra'?'tipo-compra':'tipo-estoque')+'">'+(m.tipo==='compra'?'Compra':'Contagem de estoque')+'</span></td>' +
        '<td>'+escapeHtml(i.nome)+'</td>' +
        '<td class="num">'+fmt(m.quantidade,i.dec)+' <span class="ins-unit">'+escapeHtml(i.un)+'</span></td>' +
        '<td class="num">'+(m.valor!=null ? BRL.format(m.valor) : '')+'</td>' +
        '<td>'+escapeHtml(m.fornecedor||'')+'</td>' +
        '<td>'+escapeHtml(m.observacao||'')+'</td>' +
        '<td class="col-actions"><div class="actions-cell"><button class="btn-icon btn-del" title="Excluir">&times;</button></div></td>';
      tr.querySelector('.btn-del').addEventListener('click', function(e){
        e.stopPropagation();
        if(confirm('Excluir este registro?')) deleteMov(m.id);
      });
      tr.addEventListener('click', function(){ openMov(m.tipo, m); });
      tb.appendChild(tr);
    });
  }

  function renderServicos(){
    var q = (document.getElementById('filter-serv').value||'').trim().toLowerCase();
    var rows = servicos.filter(function(s){ return !q || (s.item+' '+s.descricao).toLowerCase().indexOf(q)>-1; });
    var tb = document.getElementById('tbody-serv');
    tb.innerHTML = '';
    document.getElementById('serv-count').textContent = rows.length + ' de ' + servicos.length + ' serviços';
    var ref = medicaoRef();
    document.getElementById('servicos-sub').textContent = 'Serviços que consomem os insumos controlados, com o consumo por unidade (consumos típicos SINAPI — estimativa; ajuste clicando no serviço).' + (ref ? ' Quantidades medidas: ' + ref + '.' : '');
    if(!rows.length){ tb.innerHTML = '<tr><td colspan="7" class="empty-note">'+(servicos.length ? 'Nenhum serviço encontrado.' : 'Nenhum serviço cadastrado — clique em “Importar medição (Excel)” e escolha a planilha de medição.')+'</td></tr>'; return; }
    rows.forEach(function(s){
      var c = s.consumos || {};
      var chips = Object.keys(c).filter(function(k){ return Number(c[k]); }).map(function(k){
        var i = INS[k] || { nome:k, un:'' };
        return '<span class="camada-pill">'+escapeHtml(i.nome)+' '+fmtCoef(Number(c[k]))+' '+escapeHtml(i.un)+'</span>';
      }).join('');
      var pm = Number(s.qtd_orcada) ? Math.min(999, (Number(s.qtd_medida)||0)/Number(s.qtd_orcada)*100) : 0;
      var tr = document.createElement('tr');
      tr.className = 'row-clickable'; tr.title = 'Toque para editar quantidades e consumos';
      tr.innerHTML =
        '<td class="tabular">'+escapeHtml(s.item)+'</td>' +
        '<td style="max-width:420px;">'+escapeHtml(s.descricao)+'</td>' +
        '<td>'+escapeHtml(s.unidade||'')+'</td>' +
        '<td class="num">'+fmt(s.qtd_orcada,2)+'</td>' +
        '<td class="num">'+fmt(s.qtd_medida,2)+'</td>' +
        '<td class="num">'+fmt(pm,0)+'%</td>' +
        '<td>'+(chips || '<span class="ins-unit">—</span>')+'</td>';
      tr.addEventListener('click', function(){ openServ(s); });
      tb.appendChild(tr);
    });
  }

  function populateInsumoSelects(){
    var f = document.getElementById('filter-insumo'), cur = f.value;
    f.innerHTML = '<option value="">Todos os insumos</option>' + INSUMOS.map(function(i){ return '<option value="'+i.k+'">'+escapeHtml(i.nome)+'</option>'; }).join('');
    f.value = cur;
    var m = document.getElementById('mov-insumo'), curM = m.value;
    m.innerHTML = INSUMOS.map(function(i){ return '<option value="'+i.k+'">'+escapeHtml(i.nome)+' ('+escapeHtml(i.un)+')</option>'; }).join('');
    if(curM) m.value = curM;
  }

  ['filter-insumo','filter-tipo'].forEach(function(id){ document.getElementById(id).addEventListener('change', renderMovs); });
  document.getElementById('filter-serv').addEventListener('input', renderServicos);

  /* ---------------- Modal: compra / contagem ---------------- */
  var modalMov = document.getElementById('modal-mov');
  var movTipo = 'compra';
  function updMovUnid(){
    var i = INS[document.getElementById('mov-insumo').value];
    document.getElementById('mov-unid').textContent = i ? '— em ' + i.un : '';
  }
  document.getElementById('mov-insumo').addEventListener('change', updMovUnid);
  function openMov(tipo, m){
    movTipo = tipo; editingMov = m || null;
    document.getElementById('mov-title').textContent = (m ? 'Editar ' : 'Nova ') + (tipo==='compra' ? 'compra' : 'contagem de estoque');
    document.querySelectorAll('#modal-mov .only-compra').forEach(function(el){ el.style.display = tipo==='compra' ? '' : 'none'; });
    document.getElementById('mov-data').value = m ? fmtDateBR(m.data) : fmtDateBR(new Date().toISOString().slice(0,10));
    if(m) document.getElementById('mov-insumo').value = m.insumo;
    document.getElementById('mov-qtd').value = m ? String(m.quantidade).replace('.',',') : '';
    document.getElementById('mov-valor').value = m && m.valor!=null ? Number(m.valor).toLocaleString('pt-BR',{minimumFractionDigits:2}) : '';
    document.getElementById('mov-fornecedor').value = m ? (m.fornecedor||'') : '';
    document.getElementById('mov-obs').value = m ? (m.observacao||'') : '';
    document.getElementById('btn-del-mov').style.display = m ? '' : 'none';
    updMovUnid();
    modalMov.showModal();
  }
  document.getElementById('btn-open-compra').addEventListener('click', function(){ openMov('compra'); });
  document.getElementById('btn-open-estoque').addEventListener('click', function(){ openMov('estoque'); });
  document.getElementById('close-mov').addEventListener('click', function(){ modalMov.close(); });
  document.getElementById('cancel-mov').addEventListener('click', function(){ modalMov.close(); });
  modalMov.addEventListener('click', function(e){ if(e.target===modalMov) modalMov.close(); });
  document.getElementById('save-mov').addEventListener('click', async function(){
    var iso = parseDateBR(document.getElementById('mov-data').value);
    if(!iso){ alert('Informe a data no formato dd/mm/aaaa.'); return; }
    var qtd = parseNum(document.getElementById('mov-qtd').value);
    if(isNaN(qtd) || qtd<0){ alert('Informe a quantidade.'); return; }
    var payload = { data:iso, insumo:document.getElementById('mov-insumo').value, tipo:movTipo, quantidade:qtd,
      observacao:document.getElementById('mov-obs').value.trim() || null };
    if(movTipo==='compra'){
      var v = parseNum(document.getElementById('mov-valor').value);
      payload.valor = isNaN(v) ? null : v;
      payload.fornecedor = document.getElementById('mov-fornecedor').value.trim() || null;
    } else { payload.valor = null; payload.fornecedor = null; }
    var btn = this; btn.disabled = true;
    var res = editingMov
      ? await sb.from('insumo_movimentos').update(payload).eq('id', editingMov.id).select().single()
      : await sb.from('insumo_movimentos').insert(payload).select().single();
    btn.disabled = false;
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return; }
    if(editingMov){ movs = movs.map(function(m){ return m.id===editingMov.id ? res.data : m; }); }
    else { movs.unshift(res.data); }
    movs.sort(function(a,b){ return (b.data||'').localeCompare(a.data||'') || (b.id-a.id); });
    modalMov.close(); editingMov = null;
    renderAll();
  });
  document.getElementById('btn-del-mov').addEventListener('click', async function(){
    if(!editingMov || !confirm('Excluir este registro?')) return;
    await deleteMov(editingMov.id);
    modalMov.close(); editingMov = null;
  });
  async function deleteMov(id){
    var res = await sb.from('insumo_movimentos').delete().eq('id', id);
    if(res.error){ alert('Erro ao excluir: ' + res.error.message); return; }
    movs = movs.filter(function(m){ return m.id!==id; });
    renderAll();
  }

  /* ---------------- Modal: serviço ---------------- */
  var modalServ = document.getElementById('modal-serv');
  function openServ(s){
    editingServ = s;
    document.getElementById('serv-desc').textContent = s.item + ' — ' + s.descricao + ' (' + (s.unidade||'') + ')';
    document.getElementById('serv-orc').value = fmt(s.qtd_orcada, 2);
    document.getElementById('serv-med').value = fmt(s.qtd_medida, 2);
    var c = s.consumos || {};
    document.getElementById('coef-grid').innerHTML = INSUMOS.map(function(i){
      var v = Number(c[i.k]) || 0;
      return '<label>'+escapeHtml(i.nome)+' <span class="field-hint" style="display:inline;margin:0;">('+escapeHtml(i.un)+' por '+escapeHtml(s.unidade||'un')+')</span>' +
        '<input type="text" inputmode="decimal" data-k="'+i.k+'" value="'+(v ? String(+v.toFixed(5)).replace('.',',') : '')+'" placeholder="0"></label>';
    }).join('');
    modalServ.showModal();
  }
  document.getElementById('close-serv').addEventListener('click', function(){ modalServ.close(); });
  document.getElementById('cancel-serv').addEventListener('click', function(){ modalServ.close(); });
  modalServ.addEventListener('click', function(e){ if(e.target===modalServ) modalServ.close(); });
  document.getElementById('save-serv').addEventListener('click', async function(){
    if(!editingServ) return;
    var orc = parseNum(document.getElementById('serv-orc').value);
    var med = parseNum(document.getElementById('serv-med').value);
    if(isNaN(orc) || isNaN(med)){ alert('Confira as quantidades.'); return; }
    var cons = {};
    document.querySelectorAll('#coef-grid input').forEach(function(inp){
      var v = parseNum(inp.value);
      if(!isNaN(v) && v>0) cons[inp.getAttribute('data-k')] = v;
    });
    var btn = this; btn.disabled = true;
    var res = await sb.from('insumo_servicos').update({ qtd_orcada:orc, qtd_medida:med, consumos:cons, updated_at:new Date().toISOString() }).eq('id', editingServ.id).select().single();
    btn.disabled = false;
    if(res.error){ alert('Erro ao salvar: ' + res.error.message); return; }
    servicos = servicos.map(function(s){ return s.id===editingServ.id ? res.data : s; });
    modalServ.close(); editingServ = null;
    renderAll();
  });
  document.getElementById('btn-del-serv').addEventListener('click', async function(){
    if(!editingServ || !confirm('Remover este serviço do controle de insumos?')) return;
    var res = await sb.from('insumo_servicos').delete().eq('id', editingServ.id);
    if(res.error){ alert('Erro ao remover: ' + res.error.message); return; }
    servicos = servicos.filter(function(s){ return s.id!==editingServ.id; });
    modalServ.close(); editingServ = null;
    renderAll();
  });

  /* ---------------- Importar medição (Excel) ---------------- */
  function loadXlsx(){
    if(window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function(resolve, reject){
      var s = document.createElement('script');
      s.src = XLSX_URL;
      s.onload = function(){ resolve(window.XLSX); };
      s.onerror = function(){ reject(new Error('não foi possível carregar o leitor de Excel')); };
      document.head.appendChild(s);
    });
  }
  function norm(v){ return String(v==null?'':v).replace(/\s+/g,' ').trim().toUpperCase(); }

  function lerMedicao(XLSX, buf){
    var wb = XLSX.read(buf, { type:'array' });
    for(var si=0; si<wb.SheetNames.length; si++){
      var rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[si]], { header:1, raw:true, defval:null });
      var h = -1;
      for(var r=0; r<Math.min(rows.length, 60); r++){ if(norm(rows[r][0])==='ITEM'){ h = r; break; } }
      if(h<0) continue;
      var head = rows[h] || [], sub = rows[h+1] || [];
      function findCol(row, test){ for(var c=0; c<row.length; c++){ if(test(norm(row[c]))) return c; } return -1; }
      var cDesc = findCol(head, function(t){ return t.indexOf('DESCRI')===0; });
      var cUn   = findCol(head, function(t){ return t.indexOf('UNID')===0; });
      var cQtd  = findCol(sub,  function(t){ return t.indexOf('QUANT')===0; });
      var cAc   = findCol(sub,  function(t){ return t==='MEDIÇÃO ACUMULADA' || t==='MEDICAO ACUMULADA'; });
      if(cDesc<0 || cUn<0 || cQtd<0 || cAc<0) continue;
      // referência da medição (ex.: "4ª medição (26/09/2026 A 06/11/2026)")
      var numMed = null, periodo = null;
      for(var rr=0; rr<h; rr++){
        var row = rows[rr] || [];
        for(var cc=0; cc<row.length; cc++){
          var t = norm(row[cc]);
          if(/^MEDI[ÇC][ÃA]O N/.test(t) && numMed==null){ for(var k=cc+1; k<row.length; k++){ if(row[k]!=null && row[k]!==''){ numMed = row[k]; break; } } }
          if(/^PER[IÍ]ODO$/.test(t) && periodo==null){
            // o período fica abaixo ou à direita do rótulo — aceita só texto com data
            var cands = [ (rows[rr+1]||[])[cc] ];
            for(var k2=cc+1; k2<Math.min(row.length, cc+4); k2++) cands.push(row[k2]);
            for(var k3=0; k3<cands.length; k3++){ if(/\d{2}\/\d{2}\/\d{4}/.test(String(cands[k3]||''))){ periodo = String(cands[k3]).trim(); break; } }
          }
        }
      }
      var ref = (numMed!=null ? numMed + 'ª medição' : 'Medição importada') + (periodo ? ' (' + periodo + ')' : '');
      var itens = [], vistos = {};
      for(var i=h+2; i<rows.length; i++){
        var L = rows[i] || [];
        var item = L[0]==null ? '' : String(L[0]).trim();
        var desc = L[cDesc]==null ? '' : String(L[cDesc]).replace(/\s+/g,' ').trim();
        var un = L[cUn]==null ? '' : String(L[cUn]).trim();
        var q = Number(L[cQtd]), ac = Number(L[cAc]);
        if(!item || !desc || !un || !(q>0)) continue;
        var cons = consumosPara(desc, un);
        if(!cons) continue;
        var key = item + '|' + desc;
        if(vistos[key]) continue;
        vistos[key] = true;
        itens.push({ item:item, descricao:desc, unidade:un.toUpperCase(), qtd_orcada:q, qtd_medida:isNaN(ac) ? 0 : ac, medicao_ref:ref, consumos:cons });
      }
      return { aba:wb.SheetNames[si], ref:ref, itens:itens };
    }
    return null;
  }

  var fileInput = document.getElementById('file-medicao');
  document.getElementById('btn-import').addEventListener('click', function(){ fileInput.value = ''; fileInput.click(); });
  fileInput.addEventListener('change', async function(){
    var file = fileInput.files[0];
    if(!file) return;
    var st = document.getElementById('import-status');
    var btn = document.getElementById('btn-import');
    btn.disabled = true;
    try{
      st.textContent = 'Lendo a planilha…';
      var XLSX = await loadXlsx();
      var buf = await file.arrayBuffer();
      var out = lerMedicao(XLSX, buf);
      if(!out || !out.itens.length){
        st.textContent = 'Não encontrei a tabela de medição neste arquivo (procuro as colunas ITEM, DESCRIÇÃO, UNID., QUANT. e MEDIÇÃO ACUMULADA).';
        btn.disabled = false; return;
      }
      var existentes = {};
      servicos.forEach(function(s){ existentes[s.item + '|' + s.descricao] = s; });
      var novos = out.itens.filter(function(x){ return !existentes[x.item + '|' + x.descricao]; }).length;
      if(!confirm('Encontrei ' + out.itens.length + ' serviços que consomem insumos na aba "' + out.aba + '" — ' + out.ref + '.\n\n' +
        (novos ? novos + ' serviço(s) novo(s) serão incluídos. ' : '') + 'As quantidades orçadas e medidas serão atualizadas (consumos que você já ajustou são mantidos).\n\nContinuar?')){
        st.textContent = ''; btn.disabled = false; return;
      }
      var agora = new Date().toISOString();
      var payload = out.itens.map(function(x){
        var ex = existentes[x.item + '|' + x.descricao];
        return { item:x.item, descricao:x.descricao, unidade:x.unidade, qtd_orcada:x.qtd_orcada, qtd_medida:x.qtd_medida,
          medicao_ref:x.medicao_ref, consumos: ex ? ex.consumos : x.consumos, updated_at:agora };
      });
      st.textContent = 'Gravando…';
      var res = await sb.from('insumo_servicos').upsert(payload, { onConflict:'item,descricao' });
      if(res.error){ st.textContent = 'Erro ao gravar: ' + res.error.message; btn.disabled = false; return; }
      st.textContent = 'Importado: ' + out.itens.length + ' serviços — ' + out.ref + '.';
      await loadAll();
    } catch(e){
      st.textContent = 'Erro ao ler a planilha: ' + (e && e.message ? e.message : e);
    }
    btn.disabled = false;
  });

  /* ---------------- Realtime ---------------- */
  var realtimeTimer = null;
  function scheduleReload(){ clearTimeout(realtimeTimer); realtimeTimer = setTimeout(loadAll, 600); }
  sb.channel('creche:insumos')
    .on('postgres_changes', { event:'*', schema:'creche', table:'insumo_servicos' }, scheduleReload)
    .on('postgres_changes', { event:'*', schema:'creche', table:'insumo_movimentos' }, scheduleReload)
    .subscribe();

  // exposto só para conferência dos consumos
  window.__consumosPara = consumosPara;
})();
