'use strict';
/* BM Sistemas — Almoxarifado
 * Itens ficam na mesma tabela dos equipamentos, marcados com categoria 'almox'.
 * Compras e saídas ficam na tabela de registros (tipo 'compra' / 'saida'), com as linhas em `pecas`
 * ({itemId, desc, qtd, unit}). Assim usam a mesma sincronização, as mesmas permissões
 * (só o administrador grava) e os valores ficam protegidos pelo PIN como os custos da OS.
 * Saída com destino num equipamento aparece também no histórico dele. */

const UNIDADES = ['un','pç','par','jg','cx','kit','L','kg','m','rolo','galão','balde'];
const ALMOX_ID = '__almox';
const isAlmox = (m)=> m && m.categoria==='almox';
let almoxBusca = '';

/* ---------- dados ---------- */
const itensAlmox = ()=> maquinas.filter(isAlmox).sort((a,b)=>(a.codigo||'').localeCompare(b.codigo||'','pt-BR',{numeric:true}));
async function movimentosAlmox(){ return (await getAll('revisoes')).filter(r=>r.tipo==='compra'||r.tipo==='saida'); }
function saldos(movs){
  const s={};
  for(const r of movs) for(const l of r.pecas||[]){ if(!l.itemId) continue; const q=Number(l.qtd)||0; s[l.itemId]=(s[l.itemId]||0)+(r.tipo==='compra'?q:-q); }
  return s;
}
function proximoCodigo(){
  const n=itensAlmox().map(i=>/^ALM-(\d+)$/.exec(i.codigo||'')).filter(Boolean).map(x=>+x[1]);
  return 'ALM-'+String((n.length?Math.max(...n):0)+1).padStart(4,'0');
}
const itemPorCodigo = (c)=> itensAlmox().find(i=>(i.codigo||'').toUpperCase()===String(c||'').trim().toUpperCase() || (i.codigoFabricante && i.codigoFabricante===String(c||'').trim()));
const rotuloItem = (i)=> `${i.codigo} — ${i.nome}`;
function achaItemPorTexto(t){
  t=String(t||'').trim(); if(!t) return null;
  const cod=t.split(' — ')[0];
  return itemPorCodigo(cod) || itensAlmox().find(i=>rotuloItem(i).toLowerCase()===t.toLowerCase() || (i.nome||'').toLowerCase()===t.toLowerCase()) || null;
}
const fmtQ = (q)=> (Number(q)||0).toLocaleString('pt-BR',{maximumFractionDigits:3});

/* ---------- tela principal ---------- */
async function renderAlmox(){
  const main=$('#main');
  const movs=(await movimentosAlmox()).map(recVis);
  const sd=saldos(movs), itens=itensAlmox(), adm=podeLancar();
  const baixo=itens.filter(i=>i.minimo!=null && i.minimo!=='' && (sd[i.id]||0) < Number(i.minimo));
  const q=almoxBusca.trim().toLowerCase();
  const vis=itens.filter(i=>!q || [i.codigo,i.nome,i.local,i.codigoFabricante,i.aplicacao].some(x=>(x||'').toLowerCase().includes(q)));
  const recentes=movs.sort((a,b)=>(b.data||'').localeCompare(a.data||'')||(b.criadoEm||0)-(a.criadoEm||0)).slice(0,15);
  const nomeEq=(id)=> id===ALMOX_ID?'Uso geral':(maquinas.find(m=>m.id===id)?.nome||'—');
  main.innerHTML=`<div class="wrap">
    <div class="home-head"><div><h2>📦 Almoxarifado</h2><small>${itens.length} ite${itens.length!==1?'ns':'m'}</small></div>
      <span class="sum ${baixo.length?'venc':'ok'}">${baixo.length?`⚠️ ${baixo.length} abaixo do mínimo`:'✔ Estoque ok'}</span></div>
    ${adm?`<div class="btn-row"><button class="btn pri" id="aCompra">🛒 Lançar compra</button><button class="btn dark" id="aSaida">📤 Registrar saída</button></div>
    <div class="btn-row mt8"><button class="btn ghost" id="aNovo">＋ Novo item</button><button class="btn ghost" id="aEtq">🏷️ Etiquetas</button></div>`:''}
    <input class="in mt8" id="aBusca" type="search" placeholder="🔍 Buscar ou ler código (QR / barras)" value="${esc(almoxBusca)}" autocomplete="off">
    ${baixo.length&&!q?`<h3 class="sec">Abaixo do mínimo (${baixo.length})</h3><div class="list">${baixo.map(i=>linhaItem(i,sd)).join('')}</div>`:''}
    <h3 class="sec">Itens (${vis.length})</h3>
    <div class="list">${vis.map(i=>linhaItem(i,sd)).join('') || `<div class="empty">${itens.length?'Nada encontrado.':'Nenhum item ainda. Lance uma compra ou cadastre um item.'}</div>`}</div>
    ${recentes.length?`<h3 class="sec">Últimas movimentações</h3><div class="list">${recentes.map(r=>`<button class="item mv" data-mv="${esc(r.id)}"><div class="th th-os">${r.tipo==='compra'?'🛒':'📤'}</div>
      <div class="meta"><b>${r.tipo==='compra'?'Compra':'Saída'} · ${dataBR(r.data)}</b><span>${esc(r.tipo==='compra'?(r.fornecedor||'—')+(r.nf?' · NF '+r.nf:''):nomeEq(r.maquinaId)+(r.retiradoPor?' · '+r.retiradoPor:''))}</span>
      <span>${esc((r.pecas||[]).map(l=>`${fmtQ(l.qtd)} ${l.desc}`).join(', '))}</span></div>${r.tipo==='compra'?`<div class="cost">${brlVis(r.custo)}</div>`:''}</button>`).join('')}</div>`:''}
  </div>`;
  const b=$('#aBusca');
  b.oninput=()=>{ almoxBusca=b.value; };
  b.onkeydown=(e)=>{ if(e.key==='Enter'){ const it=itemPorCodigo(b.value); if(it){ almoxBusca=''; detalheItem(it); } else renderAlmox(); } };
  b.onsearch=()=>{ almoxBusca=b.value; renderAlmox(); };
  main.querySelectorAll('[data-item]').forEach(x=>x.onclick=()=>detalheItem(maquinas.find(m=>m.id===x.dataset.item)));
  main.querySelectorAll('[data-mv]').forEach(x=>x.onclick=async()=>detalheMov(await getOne('revisoes',x.dataset.mv)));
  if(adm){ $('#aCompra').onclick=()=>formCompra(); $('#aSaida').onclick=()=>formSaida(); $('#aNovo').onclick=()=>formItem(); $('#aEtq').onclick=()=>formEtiquetas(); }
}
function linhaItem(i,sd){
  const s=sd[i.id]||0, min=(i.minimo!=null&&i.minimo!=='')?Number(i.minimo):null, baixo=min!=null&&s<min;
  return `<button class="item" data-item="${esc(i.id)}">${i.foto?`<img class="th" ${imgAttr(i.foto)} alt="">`:`<div class="th th-os">📦</div>`}
    <div class="meta"><b><span class="tag-os">${esc(i.codigo)}</span> ${esc(i.nome)}</b><span>${esc([i.local, i.aplicacao].filter(Boolean).join(' · ')||'—')}</span>${min!=null?`<span>Mínimo: ${fmtQ(min)} ${esc(i.unidade||'')}</span>`:''}</div>
    <div class="cost ${baixo?'neg':''}">${fmtQ(s)} ${esc(i.unidade||'')}</div></button>`;
}

/* ---------- item ---------- */
function formItem(it, pre){
  if(!podeLancar()) return;
  const ed=!!it; it=it||{codigo:proximoCodigo(), unidade:'un', ...(pre||{})};
  const body=abrir(ed?`Editar ${it.codigo}`:'Novo item do almoxarifado', `
    <form id="fIt" autocomplete="off">
      <div class="grid2">
        <label class="f"><span>Código</span><input class="in" name="codigo" required value="${esc(it.codigo||'')}" style="text-transform:uppercase"></label>
        <label class="f"><span>Unidade</span><input class="in" name="unidade" list="dlUn" value="${esc(it.unidade||'un')}"><datalist id="dlUn">${UNIDADES.map(u=>`<option value="${u}">`).join('')}</datalist></label>
      </div>
      <label class="f"><span>Descrição do item</span><input class="in" name="nome" required placeholder="Ex.: Filtro de óleo Atron 2729" value="${esc(it.nome||'')}"></label>
      <div class="grid2">
        <label class="f"><span>Local / prateleira</span><input class="in" name="local" placeholder="Ex.: P2-A3" value="${esc(it.local||'')}"></label>
        <label class="f"><span>Estoque mínimo</span><input class="in" name="minimo" inputmode="decimal" placeholder="opcional" value="${it.minimo!=null&&it.minimo!==''?esc(String(it.minimo).replace('.',',')):''}"></label>
      </div>
      <label class="f"><span>Aplicação</span><input class="in" name="aplicacao" placeholder="Ex.: Atron, Axor, maromba…" value="${esc(it.aplicacao||'')}"></label>
      <label class="f"><span>Código do fabricante / EAN</span><input class="in" name="codigoFabricante" placeholder="opcional (lê com o leitor)" value="${esc(it.codigoFabricante||'')}"></label>
      <h3 class="sec">Foto</h3><div class="photo-pick" id="pIt"></div><br>
      <button class="btn pri" type="submit">💾 Salvar item</button>
      ${ed&&souAdmin()?`<br><button type="button" class="btn danger" id="bDelIt">🗑️ Excluir item</button>`:''}
    </form>`);
  const f=$('#fIt',body);
  const pf=photoPicker($('#pIt',body),{multi:false, initial:it.foto?[it.foto]:[], label:'Câmera'});
  f.onsubmit=async(e)=>{
    e.preventDefault();
    const codigo=f.codigo.value.trim().toUpperCase();
    const dup=itensAlmox().find(x=>x.id!==it.id && (x.codigo||'').toUpperCase()===codigo);
    if(dup){ toast(`Código ${codigo} já usado em ${dup.nome}`); return; }
    const obj={...it, id:it.id||('it-'+uid()), categoria:'almox', medidor:'h', docs:[], codigo, nome:f.nome.value.trim(), unidade:f.unidade.value.trim()||'un',
      local:f.local.value.trim(), minimo:f.minimo.value.trim()?parseBR(f.minimo.value):'', aplicacao:f.aplicacao.value.trim(), codigoFabricante:f.codigoFabricante.value.trim(),
      foto:pf.get()[0]||null, tipo:'Item do almoxarifado', ordem:it.ordem??9000};
    await saveRecord('maquinas',obj); await loadMaquinas(); fechar(); toast('Item salvo ✔');
    if(atual==='__almox') renderAlmox(); else selecionar('__almox');
  };
  if(ed && souAdmin()) $('#bDelIt',body).onclick=async()=>{
    const usado=(await movimentosAlmox()).some(r=>(r.pecas||[]).some(l=>l.itemId===it.id));
    if(!confirm(usado?`${it.codigo} tem compras/saídas lançadas. Excluir o item mesmo assim? (as movimentações ficam, sem o item)`:`Excluir ${it.codigo}?`)) return;
    await deleteRecord('maquinas',it.id); await loadMaquinas(); fechar(); toast('Item excluído'); renderAlmox();
  };
}
async function detalheItem(it){
  if(!it) return;
  const movs=(await movimentosAlmox()).map(recVis).filter(r=>(r.pecas||[]).some(l=>l.itemId===it.id))
    .sort((a,b)=>(b.data||'').localeCompare(a.data||''));
  const sd=saldos(movs), s=sd[it.id]||0;
  const ult=movs.find(r=>r.tipo==='compra');
  const ulL=ult&&(ult.pecas||[]).find(l=>l.itemId===it.id);
  const nomeEq=(id)=> id===ALMOX_ID?'Uso geral':(maquinas.find(m=>m.id===id)?.nome||'—');
  const body=abrir(`${it.codigo} — ${it.nome}`, `
    ${it.foto?`<div class="gallery"><figure><img ${imgAttr(it.foto)} alt=""></figure></div>`:''}
    <div class="rec-valor"><small>Saldo em estoque</small><b>${fmtQ(s)} ${esc(it.unidade||'')}</b><span>${it.minimo!==''&&it.minimo!=null?`Mínimo: ${fmtQ(it.minimo)} ${esc(it.unidade||'')}`:'Sem estoque mínimo definido'}</span></div>
    <dl class="kv">
      <div><dt>Local</dt><dd>${esc(it.local||'—')}</dd></div>
      <div><dt>Aplicação</dt><dd>${esc(it.aplicacao||'—')}</dd></div>
      <div><dt>Cód. fabricante</dt><dd>${esc(it.codigoFabricante||'—')}</dd></div>
      <div><dt>Última compra</dt><dd>${ult?`${dataBR(ult.data)} · ${esc(ult.fornecedor||'—')}${ulL&&ulL.unit!=null?` · ${brlVis(ulL.unit)}/${esc(it.unidade||'un')}`:''}`:'—'}</dd></div>
    </dl>
    <h3 class="sec">Movimentações (${movs.length})</h3>
    <div class="list">${movs.map(r=>{ const l=(r.pecas||[]).filter(x=>x.itemId===it.id).reduce((a,x)=>a+(Number(x.qtd)||0),0);
      return `<button class="item mv" data-mv="${esc(r.id)}"><div class="th th-os">${r.tipo==='compra'?'🛒':'📤'}</div><div class="meta"><b>${r.tipo==='compra'?'+':'−'}${fmtQ(l)} ${esc(it.unidade||'')} · ${dataBR(r.data)}</b>
      <span>${esc(r.tipo==='compra'?(r.fornecedor||'Compra')+(r.nf?' · NF '+r.nf:''):nomeEq(r.maquinaId)+(r.retiradoPor?' · '+r.retiradoPor:''))}</span></div></button>`; }).join('')||'<div class="empty">Sem movimentações.</div>'}</div>
    <div class="stack mt8">
      <button class="btn pri" id="iEtq">🏷️ Imprimir etiqueta</button>
      ${podeLancar()?`<div class="btn-row"><button class="btn dark" id="iCompra">🛒 Compra</button><button class="btn dark" id="iSaida">📤 Saída</button></div>
      <button class="btn ghost" id="iEdit">✎ Editar item</button>`:''}
    </div>`);
  body.querySelectorAll('[data-mv]').forEach(x=>x.onclick=async()=>detalheMov(await getOne('revisoes',x.dataset.mv)));
  $('#iEtq',body).onclick=()=>formEtiquetas([{id:it.id, qtd:1}]);
  if(podeLancar()){ $('#iCompra',body).onclick=()=>formCompra(null,[it]); $('#iSaida',body).onclick=()=>formSaida(null,[it]); $('#iEdit',body).onclick=()=>formItem(it); }
}

/* ---------- linhas (compra / saída) ---------- */
function editorLinhas(container, linhas, {comValor}){
  const dl=`<datalist id="dlItens">${itensAlmox().map(i=>`<option value="${esc(rotuloItem(i))}">`).join('')}</datalist>`;
  function render(){
    container.innerHTML = dl + (linhas.map((l,i)=>`<div class="pc" data-i="${i}">
      <input class="in" data-k="desc" list="dlItens" placeholder="Código ou descrição (novo item é criado)" value="${esc(l.itemId?rotuloItem(maquinas.find(m=>m.id===l.itemId)||{codigo:'?',nome:l.desc}):l.desc||'')}">
      <div class="pc-row"><label><small>Qtd</small><input class="in" data-k="qtd" inputmode="decimal" value="${esc(String(l.qtd??1).replace('.',','))}"></label>
      ${comValor?`<label><small>Valor unit. (R$)</small><input class="in" data-k="unit" inputmode="decimal" placeholder="0,00" value="${l.unit!=null?esc(Number(l.unit).toFixed(2).replace('.',',')):''}"></label>
      <div class="pc-tot"><small>Total</small><b data-tot>${brl((Number(l.qtd)||0)*(Number(l.unit)||0))}</b></div>`:'<div></div><div></div>'}
      <button type="button" class="pc-rm" aria-label="Remover">✕</button></div></div>`).join('') || '<p class="note">Nenhum item.</p>');
    container.querySelectorAll('.pc').forEach(el=>{ const i=+el.dataset.i;
      el.querySelectorAll('[data-k]').forEach(inp=>inp.oninput=inp.onchange=()=>{ const k=inp.dataset.k;
        if(k==='desc'){ const it=achaItemPorTexto(inp.value); linhas[i].itemId=it?it.id:null; linhas[i].desc=it?it.nome:inp.value.trim(); }
        else linhas[i][k]=parseBR(inp.value);
        const t=el.querySelector('[data-tot]'); if(t) t.textContent=brl((Number(linhas[i].qtd)||0)*(Number(linhas[i].unit)||0));
        container.dispatchEvent(new Event('totais')); });
      el.querySelector('.pc-rm').onclick=()=>{ linhas.splice(i,1); render(); container.dispatchEvent(new Event('totais')); }; });
  }
  render();
  return {render, add:(l)=>{ linhas.push(l||{itemId:null, desc:'', qtd:1, unit:null}); render(); const ls=container.querySelectorAll('.pc'); ls[ls.length-1]?.querySelector('input')?.focus(); }};
}
async function resolverLinhas(linhas){
  // Cria itens novos para descrições que não existem no cadastro
  const novos=[];
  for(const l of linhas){
    if(l.itemId || !(l.desc||'').trim()) continue;
    const ex=achaItemPorTexto(l.desc); if(ex){ l.itemId=ex.id; l.desc=ex.nome; continue; }
    const it={id:'it-'+uid(), categoria:'almox', medidor:'h', docs:[], codigo:proximoCodigo(), nome:l.desc.trim(), unidade:'un', local:'', minimo:'', aplicacao:'', codigoFabricante:'', foto:null, tipo:'Item do almoxarifado', ordem:9000};
    await saveRecord('maquinas',it); await loadMaquinas(); l.itemId=it.id; novos.push(it);
  }
  return novos;
}

/* ---------- compra ---------- */
function formCompra(r, itensPre){
  if(!podeLancar()) return;
  const ed=!!r; r=r?{...recVis(r)}:{data:hoje()};
  const linhas=(r.pecas||(itensPre||[]).map(i=>({itemId:i.id, desc:i.nome, qtd:1, unit:null}))).map(l=>({...l}));
  if(!linhas.length) linhas.push({itemId:null, desc:'', qtd:1, unit:null});
  const body=abrir(ed?'Editar compra':'🛒 Lançar compra', `
    <form id="fCp" autocomplete="off" novalidate>
      <div class="grid2">
        <label class="f"><span>Data</span><input class="in" type="date" name="data" value="${esc(r.data||hoje())}"></label>
        <label class="f"><span>Nota fiscal nº</span><input class="in" name="nf" inputmode="numeric" placeholder="opcional" value="${esc(r.nf||'')}"></label>
      </div>
      <label class="f"><span>Fornecedor</span><input class="in" name="fornecedor" list="dlForn" placeholder="Ex.: Norte Equipamentos" value="${esc(r.fornecedor||'')}"><datalist id="dlForn"></datalist></label>
      <h3 class="sec">Itens comprados</h3>
      <div id="cpL"></div>
      <button type="button" class="btn ghost mt8" id="cpAdd">＋ Adicionar item</button>
      <div class="totbox mt8"><small>Total da compra</small><b id="cpTot">R$ 0,00</b></div>
      ${!valoresLiberados() && window.Cloud && Cloud.isEnabled && Cloud.isEnabled()?`<p class="note">🔒 Para gravar os valores, toque em <b>Mostrar valores</b> e digite o PIN antes de salvar.</p>`:''}
      <label class="f"><span>Observações</span><textarea class="in" name="obs" rows="2">${esc(r.observacoes||'')}</textarea></label>
      ${ed?'':`<label class="chk"><input type="checkbox" id="cpEtq" checked> Imprimir etiquetas dos itens depois de salvar</label>`}
      <br><button class="btn pri" type="submit">💾 Salvar compra</button>
      ${ed&&souAdmin()?`<br><button type="button" class="btn danger" id="cpDel">🗑️ Excluir compra</button>`:''}
    </form>`);
  getAll('revisoes').then(all=>{ const fs=[...new Set(all.filter(x=>x.tipo==='compra').map(x=>x.fornecedor).filter(Boolean))]; $('#dlForn',body).innerHTML=fs.map(x=>`<option value="${esc(x)}">`).join(''); });
  const f=$('#fCp',body), cont=$('#cpL',body);
  const tot=()=>{ const t=linhas.reduce((s,l)=>s+(Number(l.qtd)||0)*(Number(l.unit)||0),0); $('#cpTot',body).textContent=brl(t); return t; };
  const ed2=editorLinhas(cont, linhas, {comValor:true}); cont.addEventListener('totais',tot); tot();
  $('#cpAdd',body).onclick=()=>ed2.add();
  f.onsubmit=async(e)=>{
    e.preventDefault();
    const ls=linhas.filter(l=>(l.itemId||(l.desc||'').trim()) && Number(l.qtd)>0);
    if(!ls.length){ toast('Inclua pelo menos um item com quantidade'); return; }
    const novos=await resolverLinhas(ls);
    const obj={...r, id:r.id||uid(), tipo:'compra', maquinaId:ALMOX_ID, data:f.data.value||hoje(), nf:f.nf.value.trim(), fornecedor:f.fornecedor.value.trim(),
      pecas:ls.map(l=>({itemId:l.itemId, desc:(maquinas.find(m=>m.id===l.itemId)||{}).nome||l.desc, qtd:Number(l.qtd)||0, unit:l.unit??null})),
      custo:tot(), observacoes:f.obs.value.trim(), criadoEm:r.criadoEm||Date.now()};
    try{ await saveRecord('revisoes',obj); }catch(err){ alert('Erro ao salvar: '+err); return; }
    const imprimir=!ed && $('#cpEtq',body)?.checked;
    fechar(); toast(`Compra salva ✔${novos.length?` · ${novos.length} item(ns) novo(s)`:''}`); await refresh();
    if(imprimir) formEtiquetas(obj.pecas.map(l=>({id:l.itemId, qtd:1})));
  };
  if(ed && souAdmin()) $('#cpDel',body).onclick=async()=>{ if(!confirm('Excluir esta compra? O estoque volta ao que era antes.')) return; await deleteRecord('revisoes',r.id); fechar(); toast('Compra excluída'); refresh(); };
}

/* ---------- saída ---------- */
async function formSaida(r, itensPre){
  if(!podeLancar()) return;
  const ed=!!r; r=r?{...r}:{data:hoje(), maquinaId:ALMOX_ID};
  const linhas=(r.pecas||(itensPre||[]).map(i=>({itemId:i.id, desc:i.nome, qtd:1}))).map(l=>({...l}));
  if(!linhas.length) linhas.push({itemId:null, desc:'', qtd:1});
  const sd=saldos(await movimentosAlmox());
  const eqs=maquinas.filter(m=>!isAlmox(m) && situacaoDe(m)!=='vendido');
  const body=abrir(ed?'Editar saída':'📤 Registrar saída', `
    <form id="fSd" autocomplete="off" novalidate>
      <div class="grid2">
        <label class="f"><span>Data</span><input class="in" type="date" name="data" value="${esc(r.data||hoje())}"></label>
        <label class="f"><span>Retirado por</span><input class="in" name="retiradoPor" list="dlMecS" placeholder="Nome" value="${esc(r.retiradoPor||'')}"><datalist id="dlMecS"></datalist></label>
      </div>
      <label class="f"><span>Destino (equipamento)</span><select class="in" name="destino"><option value="${ALMOX_ID}">Uso geral / sem equipamento</option>
        ${eqs.map(m=>`<option value="${esc(m.id)}" ${r.maquinaId===m.id?'selected':''}>${esc(m.nome)}${m.placa?' · '+esc(m.placa):''}</option>`).join('')}</select></label>
      <h3 class="sec">Itens retirados</h3>
      <div id="sdL"></div>
      <button type="button" class="btn ghost mt8" id="sdAdd">＋ Adicionar item</button>
      <label class="f mt8"><span>Observações</span><textarea class="in" name="obs" rows="2" placeholder="Ex.: troca na OS 0012">${esc(r.observacoes||'')}</textarea></label>
      <br><button class="btn pri" type="submit">💾 Salvar saída</button>
      ${ed&&souAdmin()?`<br><button type="button" class="btn danger" id="sdDel">🗑️ Excluir saída</button>`:''}
    </form>`);
  fillMecanicos($('#dlMecS',body));
  const f=$('#fSd',body), cont=$('#sdL',body);
  const ed2=editorLinhas(cont, linhas, {comValor:false});
  $('#sdAdd',body).onclick=()=>ed2.add();
  f.onsubmit=async(e)=>{
    e.preventDefault();
    const ls=linhas.filter(l=>Number(l.qtd)>0 && (l.itemId||(l.desc||'').trim()));
    if(!ls.length){ toast('Inclua pelo menos um item com quantidade'); return; }
    const semCad=ls.filter(l=>!l.itemId && !achaItemPorTexto(l.desc));
    if(semCad.length){ toast(`Item não cadastrado: ${semCad[0].desc}`); return; }
    for(const l of ls) if(!l.itemId){ const it=achaItemPorTexto(l.desc); l.itemId=it.id; }
    const antes=ed?saldos((r.pecas||[]).length?[{tipo:'compra',pecas:r.pecas}]:[]):{};
    const falta=ls.filter(l=>(sd[l.itemId]||0)+(antes[l.itemId]||0) < Number(l.qtd));
    if(falta.length && !confirm(`Saldo insuficiente para: ${falta.map(l=>(maquinas.find(m=>m.id===l.itemId)||{}).codigo).join(', ')}. Registrar mesmo assim?`)) return;
    const obj={...r, id:r.id||uid(), tipo:'saida', maquinaId:f.destino.value, data:f.data.value||hoje(), retiradoPor:f.retiradoPor.value.trim(),
      pecas:ls.map(l=>({itemId:l.itemId, desc:(maquinas.find(m=>m.id===l.itemId)||{}).nome||l.desc, qtd:Number(l.qtd)||0})),
      observacoes:f.obs.value.trim(), criadoEm:r.criadoEm||Date.now()};
    try{ await saveRecord('revisoes',obj); }catch(err){ alert('Erro ao salvar: '+err); return; }
    fechar(); toast('Saída registrada ✔'); await refresh();
  };
  if(ed && souAdmin()) $('#sdDel',body).onclick=async()=>{ if(!confirm('Excluir esta saída? O estoque volta ao que era antes.')) return; await deleteRecord('revisoes',r.id); fechar(); toast('Saída excluída'); refresh(); };
}

/* ---------- detalhe da movimentação ---------- */
function detalheMov(r){
  if(!r) return; r=recVis(r);
  const compra=r.tipo==='compra';
  const nomeEq=(id)=> id===ALMOX_ID?'Uso geral':(maquinas.find(m=>m.id===id)?.nome||'—');
  const cod=(l)=> (maquinas.find(m=>m.id===l.itemId)||{}).codigo||'—';
  const body=abrir(`${compra?'Compra':'Saída'} — ${dataBR(r.data)}`, `
    <dl class="kv">
      ${compra?`<div><dt>Fornecedor</dt><dd>${esc(r.fornecedor||'—')}</dd></div><div><dt>Nota fiscal</dt><dd>${esc(r.nf||'—')}</dd></div>`
              :`<div><dt>Destino</dt><dd>${esc(nomeEq(r.maquinaId))}</dd></div><div><dt>Retirado por</dt><dd>${esc(r.retiradoPor||'—')}</dd></div>`}
    </dl>
    <div class="block"><small>Itens</small><table class="tb">${(r.pecas||[]).map(l=>`<tr><td><b>${esc(cod(l))}</b> ${esc(l.desc)}</td><td>${fmtQ(l.qtd)}×</td>${compra?`<td>${brlVis((Number(l.qtd)||0)*(Number(l.unit)||0))}</td>`:''}</tr>`).join('')}</table></div>
    ${compra?`<dl class="kv"><div><dt><b>Total</b></dt><dd>${brlVis(r.custo)}</dd></div></dl>`:''}
    ${r.observacoes?`<div class="block"><small>Observações</small>${esc(r.observacoes)}</div>`:''}
    <div class="stack">
      ${compra?`<button class="btn pri" id="mvEtq">🏷️ Imprimir etiquetas destes itens</button>`:''}
      ${podeLancar()?`<button class="btn ghost" id="mvEdit">✎ Editar</button>`:''}
    </div>`);
  if(compra) $('#mvEtq',body).onclick=()=>formEtiquetas((r.pecas||[]).filter(l=>l.itemId).map(l=>({id:l.itemId, qtd:1})));
  if(podeLancar()) $('#mvEdit',body).onclick=async()=>{ const raw=await getOne('revisoes',r.id); compra?formCompra(raw):formSaida(raw); };
}

/* ---------- etiquetas (Zebra ZD220 · 100 × 150 mm · 203 dpi) ---------- */
const C128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
/* Code 128 conjunto B: devolve a sequência de larguras (barra, espaço, …) em módulos */
function code128(txt){
  txt=String(txt).replace(/[^\x20-\x7E]/g,'');
  const vals=[104, ...[...txt].map(c=>c.charCodeAt(0)-32)];
  let sum=104; for(let i=1;i<vals.length;i++) sum+=vals[i]*i;
  vals.push(sum%103, 106);
  return vals.map(v=>C128[v]).join('').split('').map(Number);
}
function desenhaCode128(doc, txt, x, y, w, h){
  const ws=code128(txt), tot=ws.reduce((a,b)=>a+b,0), mod=w/tot; let cx=x;
  doc.setFillColor(0,0,0);
  ws.forEach((n,i)=>{ if(i%2===0) doc.rect(cx,y,n*mod,h,'F'); cx+=n*mod; });
}
function desenhaQR(doc, txt, x, y, size){
  const m=QRLib.matrix(txt,'M'), n=m.length, q=4, cell=size/(n+2*q);
  doc.setFillColor(0,0,0);
  for(let i=0;i<n;i++) for(let j=0;j<n;j++) if(m[i][j]) doc.rect(x+(j+q)*cell, y+(i+q)*cell, cell+0.02, cell+0.02, 'F');
}
async function pdfEtiquetas(lista){
  const jsPDF=await ensurePDF();
  const doc=new jsPDF({unit:'mm', format:[100,150], orientation:'portrait', compress:true});
  let first=true;
  for(const {it,qtd} of lista){ for(let k=0;k<qtd;k++){
    if(!first) doc.addPage([100,150],'portrait'); first=false;
    const W=100, M=5;
    doc.setTextColor(0,0,0); doc.setFont('helvetica','bold'); doc.setFontSize(30);
    doc.text(pdfTxt(it.codigo),W/2,17,{align:'center'});
    doc.setLineWidth(0.4); doc.line(M,21,W-M,21);
    doc.setFontSize(15); const nl=doc.splitTextToSize(pdfTxt(it.nome),W-2*M).slice(0,3);
    doc.text(nl,W/2,29,{align:'center',lineHeightFactor:1.15});
    desenhaQR(doc, it.codigo, (W-62)/2, 44, 62);
    desenhaCode128(doc, it.codigo, 10, 109, 80, 18);
    doc.setFont('courier','bold'); doc.setFontSize(13); doc.text(pdfTxt(it.codigo),W/2,132,{align:'center'});
    doc.setFont('helvetica','normal'); doc.setFontSize(11);
    const rod=[it.local?'Local: '+it.local:'', 'Unid.: '+(it.unidade||'un')].filter(Boolean).join('   ');
    doc.text(pdfTxt(rod),W/2,140,{align:'center'});
    if(it.aplicacao){ doc.setFontSize(9); doc.text(pdfTxt(doc.splitTextToSize('Aplicação: '+it.aplicacao,W-2*M)[0]),W/2,146,{align:'center'}); }
  } }
  return doc.output('blob');
}
/* ZPL para mandar direto à Zebra (Zebra Setup Utilities, ou no Mac: lp -o raw arquivo.zpl) */
function zplEtiquetas(lista){
  const z=(s)=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[\^~\\]/g,' ').replace(/[^\x20-\x7E]/g,'');
  const out=[];
  for(const {it,qtd} of lista){
    const nome=z(it.nome); const l1=nome.slice(0,32), l2=nome.slice(32,64);
    out.push(`^XA^CI28^PW800^LL1200^LH0,0
^FO0,50^FB800,1,0,C^A0N,90,90^FD${z(it.codigo)}^FS
^FO40,160^GB720,3,3^FS
^FO0,190^FB800,2,10,C^A0N,48,44^FD${l1}${l2?'\\&'+l2:''}^FS
^FO230,320^BQN,2,10^FDMA,${z(it.codigo)}^FS
^FO100,870^BY3,3,150^BCN,150,Y,N,N^FD${z(it.codigo)}^FS
^FO0,1110^FB800,1,0,C^A0N,34,34^FD${z([it.local?'Local: '+it.local:'','Unid.: '+(it.unidade||'un')].filter(Boolean).join('   '))}^FS
^PQ${qtd||1}
^XZ`);
  }
  return out.join('\n');
}
function formEtiquetas(pre){
  const itens=itensAlmox();
  if(!itens.length){ toast('Cadastre itens primeiro'); return; }
  const sel=new Map((pre||[]).map(p=>[p.id,p.qtd||1]));
  const body=abrir('🏷️ Etiquetas — itens do almoxarifado', `
    <p class="note">Marque os itens e a quantidade de etiquetas. Cada etiqueta tem <b>QR code</b>, <b>código de barras (Code 128)</b>, código e descrição.</p>
    <input class="in" id="eBusca" type="search" placeholder="🔍 Filtrar">
    <div class="list mt8" id="eList"></div>
    <div class="stack mt8">
      <button class="btn pri" id="ePdf">🖨️ Gerar PDF para imprimir</button>
      <button class="btn ghost" id="eZpl">⬇️ Baixar ZPL (envio direto à Zebra)</button>
    </div>
    <p class="note">Na hora de imprimir o PDF: escolha a <b>ZDesigner ZD220</b>, papel <b>100 × 150 mm</b> e escala <b>100% / tamanho real</b> (sem "ajustar à página").</p>`);
  const render=()=>{ const q=$('#eBusca',body).value.trim().toLowerCase();
    $('#eList',body).innerHTML=itens.filter(i=>!q||rotuloItem(i).toLowerCase().includes(q)).map(i=>`<div class="item etq"><label class="chk"><input type="checkbox" data-id="${esc(i.id)}" ${sel.has(i.id)?'checked':''}> <b>${esc(i.codigo)}</b> ${esc(i.nome)}</label>
      <input class="in sm" data-q="${esc(i.id)}" inputmode="numeric" value="${sel.get(i.id)||1}" style="width:64px;margin:0"></div>`).join('');
    $('#eList',body).querySelectorAll('[data-id]').forEach(c=>c.onchange=()=>{ if(c.checked) sel.set(c.dataset.id, Number($(`[data-q="${c.dataset.id}"]`,body).value)||1); else sel.delete(c.dataset.id); });
    $('#eList',body).querySelectorAll('[data-q]').forEach(c=>c.oninput=()=>{ if(sel.has(c.dataset.q)) sel.set(c.dataset.q, Math.max(1,parseInt(c.value,10)||1)); });
  };
  $('#eBusca',body).oninput=render; render();
  const lista=()=>[...sel.entries()].map(([id,qtd])=>({it:maquinas.find(m=>m.id===id), qtd})).filter(x=>x.it);
  $('#ePdf',body).onclick=async()=>{
    const l=lista(); if(!l.length){ toast('Marque pelo menos um item'); return; }
    toast('Gerando etiquetas…',4000);
    let blob; try{ blob=await pdfEtiquetas(l); }catch(e){ alert('Não foi possível gerar: '+(e.message||e)); return; }
    const n=l.reduce((a,x)=>a+x.qtd,0), nome=`etiquetas-${hoje()}.pdf`, url=URL.createObjectURL(blob), file=new File([blob],nome,{type:'application/pdf'});
    const b2=abrir('Etiquetas prontas', `<div class="block pdf-ok"><b>🏷️ ${n} etiqueta${n>1?'s':''}</b><br><small>100 × 150 mm · uma por página</small></div>
      <div class="stack"><a class="btn pri" href="${url}" target="_blank" rel="noopener">🖨️ Abrir para imprimir</a>
      <a class="btn dark" href="${url}" download="${nome}">⬇️ Baixar PDF</a><button class="btn ghost" id="eSh">📤 Compartilhar</button></div>
      <p class="note">Impressora: <b>ZDesigner ZD220</b> · papel <b>100 × 150 mm</b> · escala <b>100%</b>.</p>`);
    if(!(navigator.canShare&&navigator.canShare({files:[file]}))) $('#eSh',b2).hidden=true;
    $('#eSh',b2).onclick=async()=>{ try{ await navigator.share({files:[file], title:'Etiquetas'}); }catch(_){} };
  };
  $('#eZpl',body).onclick=()=>{
    const l=lista(); if(!l.length){ toast('Marque pelo menos um item'); return; }
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([zplEtiquetas(l)],{type:'text/plain'})); a.download=`etiquetas-${hoje()}.zpl`;
    document.body.appendChild(a); a.click(); a.remove(); toast('Arquivo ZPL baixado');
  };
}

/* ---------- central de etiquetas: equipamento (próxima revisão) e identificação livre ----------
 * Padrão único: rolo de 100 × 150 mm na Zebra (203 dpi). Um rótulo é { titulo, sub, chamada, destaque:[…], linhas:[…], qr, barras, rodape }.
 * A identificação também sai em 2, 4 ou 8 por etiqueta, com linha de corte, para peças e caixas pequenas. */
const ETQ_DIV = { '1':{c:1,l:1,nome:'Etiqueta inteira'}, '2':{c:1,l:2,nome:'2 por etiqueta (recortar)'}, '4':{c:2,l:2,nome:'4 por etiqueta (recortar)'}, '8':{c:2,l:4,nome:'8 por etiqueta (recortar)'} };
const etqDiv = ()=>{ try{ const t=localStorage.getItem('bm.etq.div'); return ETQ_DIV[t]?t:'1'; }catch(_){ return '1'; } };
const etqSetDiv = (t)=>{ try{ localStorage.setItem('bm.etq.div',t); }catch(_){} };
const linkEquip = (id)=> location.origin+location.pathname+'#eq='+encodeURIComponent(id);
const zTxt = (s)=>String(s||'').replace(/[·•–—]/g,'-').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[\^~\\]/g,' ').replace(/[^\x20-\x7E]/g,'');
const quebra = (txt, max)=>{ const out=[]; let l=''; for(const p of String(txt||'').split(/\s+/).filter(Boolean)){ if(!l) l=p; else if((l+' '+p).length<=max) l+=' '+p; else { out.push(l); l=p; } while(l.length>max){ out.push(l.slice(0,max)); l=l.slice(max); } } if(l) out.push(l); return out; };
const expande = (lista)=>{ const c=[]; for(const {r,qtd} of lista) for(let k=0;k<(qtd||1);k++) c.push(r); return c; };

/* etiqueta inteira, 100 × 150 mm */
function rotuloInteiroPDF(doc, r){
  const W=100, M=5; let y=15; doc.setTextColor(0,0,0);
  const linhasDe=(txt,larg,tamF,estilo,max)=>{ doc.setFont('helvetica',estilo); doc.setFontSize(tamF); return doc.splitTextToSize(pdfTxt(txt),larg).slice(0,max); };
  const centro=(txt,tamF,estilo,max,passo)=>{ for(const l of linhasDe(txt,W-2*M,tamF,estilo,max)){ doc.setFont('helvetica',estilo); doc.setFontSize(tamF); doc.text(l,W/2,y,{align:'center'}); y+=passo; } };
  const grande = pdfTxt(r.titulo||'').length<=14;
  centro(r.titulo, grande?30:22, 'bold', grande?1:3, grande?12:9);
  if(r.sub){ y-=2; centro(r.sub, 12, 'normal', 1, 6); }
  doc.setLineWidth(0.4); doc.line(M,y-2,W-M,y-2); y+=6;
  if(r.chamada) centro(r.chamada, 17, 'bold', 2, 8);
  if((r.destaque||[]).length){ const h=(r.destaque.length*11)+5; doc.setLineWidth(0.7); doc.roundedRect(M,y-6,W-2*M,h,2,2); y+=3; r.destaque.forEach(d=>centro(d, 23, 'bold', 1, 11)); y+=3; }
  (r.linhas||[]).filter(Boolean).forEach(l=>centro(l, 13, 'normal', 2, 6));
  const resto = 150-y-(r.rodape?9:4)-(r.barras?28:0);
  if(r.qr && resto>=24){ const lado=Math.min(56,resto); desenhaQR(doc, r.qr, (W-lado)/2, y, lado); y+=lado+1; }
  if(r.barras && 150-y>=26){ desenhaCode128(doc, r.barras, 10, y+1, 80, 15); doc.setFont('courier','bold'); doc.setFontSize(12); doc.text(pdfTxt(r.barras),W/2,y+21,{align:'center'}); }
  if(r.rodape){ doc.setFont('helvetica','normal'); doc.setFontSize(8.5); doc.text(pdfTxt(r.rodape),W/2,146,{align:'center'}); }
}
/* uma identificação dentro de um pedaço da etiqueta (x, y, w, h em mm): o texto encolhe até caber */
function rotuloCelulaPDF(doc, r, x, y, w, h){
  const larga=w>60, alta=h>50, pad=larga?4:2.5, larg=w-2*pad;
  const B = larga ? {t:26,tMin:14,l:13,lMin:9,q:28,c:13,rp:8} : alta ? {t:17,tMin:10,l:11,lMin:7.5,q:24,c:11,rp:6.5} : {t:13,tMin:8.5,l:8.5,lMin:6.5,q:14,c:9,rp:5.5};
  const linhas=(r.linhas||[]).filter(Boolean), lado=r.qr?B.q:0;
  const topo=y+pad, fim=y+h-pad-(r.qr ? lado+1.5 : (r.rodape ? B.rp*0.4+1 : 0));
  doc.setTextColor(0,0,0);
  let plano;
  // usa a maior letra que couber, sem partir palavra: o título pode ocupar 2 linhas; as demais linhas ficam todas do mesmo tamanho
  for(const k of [1.6,1.4,1.2,1,0.9,0.8,0.7,0.62]){
    const itens=[]; let alt=0;
    const cabe=(txts,t,estilo,alvo)=>{ doc.setFont('helvetica',estilo); doc.setFontSize(t);
      return txts.every(x=>{ const p=pdfTxt(x); return doc.splitTextToSize(p,larg).length<=alvo && p.split(/\s+/).every(w=>doc.getTextWidth(w)<=larg); }); };
    const mede=(txts,max,min,estilo,alvo)=>{ if(!txts.length) return; let t=max*k; const piso=Math.min(min,t);
      while(t>piso && !cabe(txts,t,estilo,alvo)) t-=0.5;
      doc.setFont('helvetica',estilo); doc.setFontSize(t); const passo=t*0.4+0.3;
      for(const x of txts){ const ls=doc.splitTextToSize(pdfTxt(x),larg).slice(0,2); itens.push({ls,t,estilo,passo}); alt+=ls.length*passo+0.5; } };
    mede([r.titulo], B.t, B.tMin, 'bold', 2);
    mede(linhas, B.l, B.lMin, 'normal', 1);
    plano=itens; if(alt<=fim-topo) break;
  }
  let yy=topo;
  for(const it of plano){ doc.setFont('helvetica',it.estilo); doc.setFontSize(it.t);
    for(const l of it.ls){ if(yy+it.passo>fim+0.6) break; yy+=it.passo; doc.text(l, x+pad, yy-it.passo*0.24); } yy+=0.5; }
  if(r.qr){ const qy=y+h-pad-lado; desenhaQR(doc, r.qr, x+pad, qy, lado);
    const lc=larg-lado-2.5; doc.setFont('courier','bold'); let t=B.c; for(; t>6; t-=0.5){ doc.setFontSize(t); if(doc.getTextWidth(pdfTxt(r.qr))<=lc) break; }
    doc.setFontSize(t); doc.text(pdfTxt(r.qr), x+pad+lado+2.5, qy+(r.barras&&larga?5:lado/2));
    if(r.barras && larga) desenhaCode128(doc, r.barras, x+pad+lado+4, qy+8, lc-4, 11);
  }
  if(r.rodape){ doc.setFont('helvetica','normal'); doc.setFontSize(B.rp); doc.text(pdfTxt(r.rodape), x+w-pad, y+h-pad, {align:'right'}); }
}
function cortePDF(doc, D){   // linha pontilhada de corte
  doc.setDrawColor(0); doc.setLineWidth(0.2);
  for(let c=1;c<D.c;c++){ const x=c*100/D.c; for(let y=1;y<149;y+=2.6) doc.line(x,y,x,y+1.3); }
  for(let l=1;l<D.l;l++){ const y=l*150/D.l; for(let x=1;x<99;x+=2.6) doc.line(x,y,x+1.3,y); }
}
async function pdfRotulos(lista, div){
  const jsPDF=await ensurePDF(), D=ETQ_DIV[div]||ETQ_DIV['1'], por=D.c*D.l, cels=expande(lista);
  const doc=new jsPDF({unit:'mm', format:[100,150], orientation:'portrait', compress:true});
  cels.forEach((r,i)=>{ const pos=i%por;
    if(pos===0 && i>0) doc.addPage([100,150],'portrait');
    if(por===1){ rotuloInteiroPDF(doc,r); return; }
    if(pos===0) cortePDF(doc,D);
    const w=100/D.c, h=150/D.l; rotuloCelulaPDF(doc, r, (pos%D.c)*w, Math.floor(pos/D.c)*h, w, h); });
  return doc.output('blob');
}
function zplInteiro(r, qtd){
  const L=['^XA^CI28^PW800^LL1200^LH0,0']; let y=40;
  const centro=(txt,h,maxc,max,gap)=>{ quebra(zTxt(txt),maxc).slice(0,max).forEach(l=>{ L.push(`^FO0,${y}^FB800,1,0,C^A0N,${h},${h}^FD${l}^FS`); y+=h+gap; }); };
  const grande = zTxt(r.titulo).length<=14;
  centro(r.titulo, grande?90:64, grande?16:22, grande?1:3, 10);
  if(r.sub) centro(r.sub, 38, 38, 1, 8);
  L.push(`^FO40,${y+4}^GB720,3,3^FS`); y+=26;
  if(r.chamada) centro(r.chamada, 52, 28, 2, 10);
  if((r.destaque||[]).length){ const h=r.destaque.length*84+20; L.push(`^FO40,${y}^GB720,${h},4,B,2^FS`); y+=16; r.destaque.forEach(d=>centro(d, 70, 20, 1, 14)); y+=14; }
  (r.linhas||[]).filter(Boolean).forEach(l=>centro(l, 40, 36, 2, 8));
  if(r.qr){ const longo=String(r.qr).length>24, mag=longo?8:10, lado=(longo?37:25)*mag; if(1200-y-(r.barras?230:60)>=lado){ L.push(`^FO${Math.round((800-lado)/2)},${y+6}^BQN,2,${mag}^FDMA,${zTxt(r.qr)}^FS`); y+=lado+30; } }
  if(r.barras && 1200-y>=220) L.push(`^FO100,${y+10}^BY3,3,130^BCN,130,Y,N,N^FD${zTxt(r.barras)}^FS`);
  if(r.rodape) L.push(`^FO0,1150^FB800,1,0,C^A0N,28,28^FD${zTxt(r.rodape)}^FS`);
  L.push(`^PQ${qtd||1}`,'^XZ'); return L.join('\n');
}
function zplCelula(L, r, x, y, w, h){   // medidas em pontos (8 por mm)
  const larga=w>480, alta=h>400, pad=larga?32:20, larg=w-2*pad;
  const B = larga ? {t:72,tMin:40,l:36,lMin:26,mag:7,c:36,rp:22} : alta ? {t:48,tMin:28,l:30,lMin:22,mag:6,c:30,rp:18} : {t:36,tMin:24,l:24,lMin:18,mag:4,c:24,rp:16};
  const linhas=(r.linhas||[]).filter(Boolean), cod=zTxt(r.qr||''), n=cod.length;
  const lado = cod ? (n<=14?21:n<=26?25:29)*B.mag : 0;
  const topo=y+pad, fim=y+h-pad-(cod ? lado+14 : (r.rodape ? B.rp+8 : 0));
  let plano;
  for(const k of [1.6,1.4,1.2,1,0.9,0.8,0.7,0.6]){
    const itens=[]; let alt=0;
    const col=(a,fat)=>Math.max(4,Math.floor(larg/(a*fat)));
    const cabe=(txts,a,fat,alvo)=>txts.every(t=>quebra(t,col(a,fat)).length<=alvo && t.split(/\s+/).every(w=>w.length<=col(a,fat)));
    const mede=(txts,max,min,fat,alvo)=>{ txts=txts.map(zTxt).filter(Boolean); if(!txts.length) return; let a=Math.round(max*k); const piso=Math.min(min,a);
      while(a>piso && !cabe(txts,a,fat,alvo)) a-=2;
      for(const t of txts){ const ls=quebra(t,col(a,fat)).slice(0,2); itens.push({ls,a}); alt+=ls.length*(a+4)+4; } };
    mede([r.titulo], B.t, B.tMin, 0.56, 2); mede(linhas, B.l, B.lMin, 0.5, 1);
    plano=itens; if(alt<=fim-topo) break;
  }
  let yy=topo;
  for(const it of plano){ for(const l of it.ls){ if(yy+it.a>fim+4) break; L.push(`^FO${x+pad},${yy}^A0N,${it.a},${it.a}^FD${l}^FS`); yy+=it.a+4; } yy+=4; }
  if(cod){ const qy=y+h-pad-lado; L.push(`^FO${x+pad},${qy-10}^BQN,2,${B.mag}^FDMA,${cod}^FS`);
    let a=B.c; while(a>16 && n*a*0.56>larg-lado-16) a-=2;
    L.push(`^FO${x+pad+lado+16},${r.barras&&larga?qy:Math.round(qy+lado/2-a/2)}^A0N,${a},${a}^FD${cod}^FS`);
    if(r.barras && larga) L.push(`^FO${x+pad+lado+24},${qy+50}^BY2,3,80^BCN,80,N,N,N^FD${zTxt(r.barras)}^FS`);
  }
  if(r.rodape) L.push(`^FO${x},${y+h-pad-B.rp}^FB${w-pad},1,0,R^A0N,${B.rp},${B.rp}^FD${zTxt(r.rodape)}^FS`);
}
function zplRotulos(lista, div){
  const D=ETQ_DIV[div]||ETQ_DIV['1'], por=D.c*D.l;
  if(por===1) return lista.map(({r,qtd})=>zplInteiro(r,qtd)).join('\n');
  const cels=expande(lista), out=[], w=800/D.c, h=1200/D.l;
  for(let i=0;i<cels.length;i+=por){
    const L=['^XA^CI28^PW800^LL1200^LH0,0'];
    for(let c=1;c<D.c;c++) L.push(`^FO${c*w},0^GB1,1200,1^FS`);
    for(let l=1;l<D.l;l++) L.push(`^FO0,${l*h}^GB800,1,1^FS`);
    cels.slice(i,i+por).forEach((r,pos)=>zplCelula(L, r, (pos%D.c)*w, Math.floor(pos/D.c)*h, w, h));
    L.push('^PQ1','^XZ'); out.push(L.join('\n'));
  }
  return out.join('\n');
}
/* Tela final comum: PDF pronto para imprimir ou arquivo ZPL */
async function entregaRotulos(lista, div, saida){
  const D=ETQ_DIV[div]||ETQ_DIV['1'], por=D.c*D.l, n=lista.reduce((a,x)=>a+(x.qtd||1),0), fol=Math.ceil(n/por);
  if(saida==='zpl'){
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([zplRotulos(lista,div)],{type:'text/plain'})); a.download=`etiquetas-${hoje()}.zpl`;
    document.body.appendChild(a); a.click(); a.remove(); toast('Arquivo ZPL baixado'); return;
  }
  toast('Gerando etiquetas…',4000);
  let blob; try{ blob=await pdfRotulos(lista,div); }catch(e){ toast('Não foi possível gerar: '+(e.message||e),5000); return; }
  const nome=`etiquetas-${hoje()}.pdf`, url=URL.createObjectURL(blob), file=new File([blob],nome,{type:'application/pdf'});
  const resumo = por===1 ? `<b>🏷️ ${n} etiqueta${n>1?'s':''}</b><br><small>100 × 150 mm · uma por página</small>`
    : `<b>🏷️ ${n} identificaç${n>1?'ões':'ão'}</b><br><small>${fol} etiqueta${fol>1?'s':''} de 100 × 150 mm · ${por} em cada, para recortar</small>`;
  const b2=abrir('Etiquetas prontas', `<div class="block pdf-ok">${resumo}</div>
    <div class="stack"><a class="btn pri" href="${url}" target="_blank" rel="noopener">🖨️ Abrir para imprimir</a>
    <a class="btn dark" href="${url}" download="${nome}">⬇️ Baixar PDF</a><button class="btn ghost" id="eSh">📤 Compartilhar</button></div>
    <p class="note">Impressora: <b>ZDesigner ZD220</b> · papel <b>100 × 150 mm</b> · escala <b>100%</b> (sem "ajustar à página").</p>`);
  if(!(navigator.canShare&&navigator.canShare({files:[file]}))) $('#eSh',b2).hidden=true;
  $('#eSh',b2).onclick=async()=>{ try{ await navigator.share({files:[file], title:'Etiquetas'}); }catch(_){} };
}
const etqBotoes = `<button class="btn pri" type="submit">🖨️ Gerar PDF para imprimir</button>
  <button class="btn ghost" type="button" data-zpl>⬇️ Baixar ZPL (envio direto à Zebra)</button>`;

function formCentralEtiquetas(){
  const eqs=maquinas.filter(m=>!isAlmox(m)).sort((a,b)=>(a.nome||'').localeCompare(b.nome||'','pt-BR'));
  const body=abrir('🏷️ Etiquetas', `<div class="stack">
    <label class="f"><span>Equipamento</span><select class="in" id="ceEq">${eqs.map(m=>`<option value="${esc(m.id)}" ${m.id===atual?'selected':''}>${esc(m.nome)}${m.placa?' · '+esc(m.placa):''}</option>`).join('')}</select></label>
    <button class="btn pri" id="ceEquip">🔧 Etiqueta de próxima revisão</button>
    <button class="btn dark" id="ceLivre">🔖 Etiqueta de identificação (texto livre)</button>
    ${itensAlmox().length?`<button class="btn ghost" id="ceAlmox">📦 Etiquetas de itens do almoxarifado</button>`:''}
    <p class="note">Padrão único: rolo de <b>100 × 150 mm</b>. A identificação também sai em 2, 4 ou 8 por etiqueta, para recortar.</p></div>`);
  $('#ceEquip',body).onclick=()=>{ const m=maquinas.find(x=>x.id===$('#ceEq',body).value); if(m) formEtiquetaEquip(m); };
  $('#ceLivre',body).onclick=()=>formEtiquetaLivre();
  if($('#ceAlmox',body)) $('#ceAlmox',body).onclick=()=>formEtiquetas();
}
async function formEtiquetaEquip(m){
  const u=unidade(m), leit=leituraAtual(m, await revsOf(m.id));
  const itens=(m.docs||[]).filter(d=>d && d.nome);
  const manut=itens.find(d=>/óleo|oleo|revis|preventiv|lubrif|filtro/i.test(d.nome)) || null;
  const body=abrir('🏷️ Próxima revisão — '+m.nome, `<form id="fEtqE" class="stack" autocomplete="off">
    <label class="f"><span>Serviço</span><input class="in" name="serv" list="dlServ" required value="${esc(manut?manut.nome:'Revisão preventiva')}"><datalist id="dlServ">${[...new Set([...itens.map(d=>d.nome),'Troca de óleo','Revisão preventiva','Lubrificação'])].map(n=>`<option value="${esc(n)}">`).join('')}</datalist></label>
    <div class="grid2">
      <label class="f"><span>Feito em</span><input class="in" type="date" name="feito" value="${hoje()}"></label>
      <label class="f"><span>Leitura (${u})</span><input class="in" name="leit" inputmode="decimal" value="${esc(fmtNum(leit))}"></label>
    </div>
    <div class="grid2">
      <label class="f"><span>Próxima em (data)</span><input class="in" type="date" name="pd" value="${esc(manut&&manut.vence||'')}"></label>
      <label class="f"><span>Próxima com (${u})</span><input class="in" name="pl" inputmode="decimal" value="${esc(fmtNum(manut&&manut.prox))}"></label>
    </div>
    <label class="f"><span>Observação (opcional)</span><input class="in" name="obs" placeholder="Ex.: óleo 15W40, filtros trocados"></label>
    <label class="f"><span>Quantidade de etiquetas</span><input class="in" name="qtd" inputmode="numeric" value="1"></label>
    ${souAdmin()?`<label class="chk"><input type="checkbox" name="guardar" checked> Guardar a próxima revisão no cadastro (entra nos alertas)</label>`:''}
    ${etqBotoes}
    <p class="note">Etiqueta de <b>100 × 150 mm</b>, com um <b>QR code</b> que abre este equipamento no sistema.</p></form>`);
  const f=$('#fEtqE',body);
  f.serv.onchange=()=>{ const d=itens.find(x=>x.nome.trim().toLowerCase()===f.serv.value.trim().toLowerCase()); if(d){ f.pd.value=d.vence||''; f.pl.value=fmtNum(d.prox); } };
  const gera=async(saida)=>{
    const serv=f.serv.value.trim(), pd=f.pd.value, pl=parseBR(f.pl.value), lt=parseBR(f.leit.value);
    if(!serv){ toast('Informe o serviço'); return; }
    if(!pd && pl==null){ toast('Informe a data ou a leitura da próxima revisão'); return; }
    const destaque=[]; if(pd) destaque.push('PRÓXIMA: '+dataBR(pd)); if(pl!=null) destaque.push((pd?'ou com ':'PRÓXIMA: ')+num(pl)+' '+u);
    const r={ titulo:m.nome, sub:[m.placa, (m.tipo||'').split('•')[0].trim()].filter(Boolean).join(' · '), chamada:serv.toUpperCase(), destaque,
      linhas:[f.feito.value?('Feito em '+dataBR(f.feito.value)+(lt!=null?' · '+num(lt)+' '+u:'')):'', f.obs.value.trim()], qr:linkEquip(m.id), rodape:'Aponte a câmera no QR para abrir no sistema' };
    const qtd=Math.max(1,parseInt(f.qtd.value,10)||1);
    if(souAdmin() && f.guardar && f.guardar.checked){
      const atualM=await getOne('maquinas',m.id)||m; const docs=(atualM.docs||[]).map(d=>({...d}));
      const i=docs.findIndex(d=>(d.nome||'').trim().toLowerCase()===serv.toLowerCase());
      const novo={vence:pd||'', prox:pl, override:''};
      if(i>=0) docs[i]={...docs[i], ...novo}; else docs.push({id:uid(), nome:serv, obs:'', ...novo});
      await saveRecord('maquinas',{...atualM, docs}); await loadMaquinas(); await calcAlertas(); renderTabs(); renderMain();
    }
    await entregaRotulos([{r, qtd}], '1', saida);
  };
  f.onsubmit=e=>{ e.preventDefault(); gera('pdf'); };
  $('[data-zpl]',body).onclick=()=>gera('zpl');
}
function formEtiquetaLivre(){
  const fila=[];   // identificações já adicionadas a esta impressão
  const body=abrir('🔖 Etiqueta de identificação', `<form id="fEtqL" class="stack" autocomplete="off">
    <div id="lFila"></div>
    <label class="f"><span>Título (letra grande)</span><input class="in" name="titulo" placeholder="Ex.: ROLAMENTO 6205"></label>
    <label class="f"><span>Linha 1</span><input class="in" name="l1" placeholder="Ex.: Serve na maromba de telha"></label>
    <label class="f"><span>Linha 2</span><input class="in" name="l2" placeholder="Ex.: Prateleira B2"></label>
    <label class="f"><span>Linha 3</span><input class="in" name="l3"></label>
    <label class="f"><span>Código (opcional — vira QR code)</span><input class="in" name="cod" maxlength="20" placeholder="Ex.: ID-0001" style="text-transform:uppercase"></label>
    <div class="grid2">
      <label class="f"><span>Quantidade</span><input class="in" name="qtd" inputmode="numeric" value="1"></label>
      <label class="f"><span>Formato</span><select class="in" name="div">${Object.entries(ETQ_DIV).map(([k,v])=>`<option value="${k}" ${etqDiv()===k?'selected':''}>${v.nome}</option>`).join('')}</select></label>
    </div>
    <label class="chk"><input type="checkbox" name="data" checked> Colocar a data de hoje no rodapé</label>
    <button class="btn dark" type="button" id="lMais">➕ Adicionar outra identificação nesta impressão</button>
    ${etqBotoes}
    <p class="note" id="lNota"></p></form>`);
  const f=$('#fEtqL',body);
  const le=()=>{ const titulo=f.titulo.value.trim(); if(!titulo) return null;
    return { titulo, linhas:[f.l1.value.trim(), f.l2.value.trim(), f.l3.value.trim()], cod:f.cod.value.trim().toUpperCase().replace(/[^\x20-\x7E]/g,''), qtd:Math.max(1,parseInt(f.qtd.value,10)||1) }; };
  const pinta=()=>{ const D=ETQ_DIV[f.div.value], por=D.c*D.l;
    $('#lFila',body).innerHTML = fila.length ? `<h3 class="sec">Nesta impressão (${fila.reduce((a,x)=>a+x.qtd,0)})</h3><div class="list">${fila.map((x,i)=>`<div class="item etq"><div style="min-width:0"><b>${esc(x.titulo)}</b>${x.qtd>1?' × '+x.qtd:''}<br><small>${esc([...x.linhas, x.cod].filter(Boolean).join(' · '))}</small></div><button type="button" class="btn ghost" data-rm="${i}" style="width:auto;min-height:36px;padding:4px 12px" aria-label="Tirar da impressão">✕</button></div>`).join('')}</div>` : '';
    $('#lFila',body).querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ fila.splice(Number(b.dataset.rm),1); pinta(); });
    $('#lNota',body).innerHTML = por>1 ? `Cabem <b>${por}</b> identificações em cada etiqueta de 100 × 150 mm. Depois de imprimir, recorte na linha pontilhada.` : 'Não precisa cadastrar nada: digite e imprima. Para peças pequenas, escolha o formato de 4 ou 8 por etiqueta.'; };
  $('#lMais',body).onclick=()=>{ const x=le(); if(!x){ toast('Informe o título'); f.titulo.focus(); return; } fila.push(x); f.titulo.value=f.l1.value=f.l2.value=f.l3.value=f.cod.value=''; f.qtd.value='1'; pinta(); f.titulo.focus(); };
  f.div.onchange=()=>{ etqSetDiv(f.div.value); pinta(); };
  pinta();
  const gera=async(saida)=>{
    const x=le(), todos=[...fila, ...(x?[x]:[])]; if(!todos.length){ toast('Informe o título'); f.titulo.focus(); return; }
    const div=f.div.value; etqSetDiv(div); const rodape=f.data.checked?('Identificado em '+dataBR(hoje())):'';
    await entregaRotulos(todos.map(t=>({ r:{ titulo:t.titulo, linhas:t.linhas, qr:t.cod||null, barras:(t.cod && (div==='1'||div==='2'))?t.cod:null, rodape }, qtd:t.qtd })), div, saida);
  };
  f.onsubmit=e=>{ e.preventDefault(); gera('pdf'); };
  $('[data-zpl]',body).onclick=()=>gera('zpl');
}
