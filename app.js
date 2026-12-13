'use strict';
/* BM Sistemas — Controle de Frota — PWA offline. Dados ficam no aparelho (IndexedDB). */
const APP_VERSION = '3.20.0';
const MAX_PX = 1280, JPEG_Q = 0.8;

/* Categorias: definem campos (série x chassi/placa), itens de vencimento e checklist da OS */
const CATS = {
  carregadeira:{nome:'Pá carregadeira', grupo:'maquina'},
  escavadeira:{nome:'Escavadeira', grupo:'maquina'},
  esteira:{nome:'Trator de esteira', grupo:'maquina'},
  empilhadeira:{nome:'Empilhadeira', grupo:'maquina'},
  trator:{nome:'Trator agrícola', grupo:'maquina'},
  pickup:{nome:'Picape / utilitário', grupo:'veiculo'},
  caminhao:{nome:'Caminhão', grupo:'veiculo'},
  semireboque:{nome:'Semi-reboque / prancha', grupo:'veiculo'},
  outro:{nome:'Outro equipamento', grupo:'maquina'},
  /* Ala de manutenção da fábrica */
  gerador:{nome:'Gerador', grupo:'fabrica'},
  bomba:{nome:'Bomba de vácuo', grupo:'fabrica'},
  compressor:{nome:'Compressor', grupo:'fabrica'},
  preparacao:{nome:'Preparação de massa (misturador / laminador)', grupo:'fabrica'},
  maromba:{nome:'Maromba / extrusora', grupo:'fabrica'},
  prensa:{nome:'Prensas / automação', grupo:'fabrica'},
  transportador:{nome:'Correias / alimentadores / redutores', grupo:'fabrica'},
  secador:{nome:'Secador', grupo:'fabrica'},
  forno:{nome:'Forno', grupo:'fabrica'},
  fabrica:{nome:'Outro equipamento da fábrica', grupo:'fabrica'},
  almox:{nome:'Item do almoxarifado', grupo:'almox'},
};
const isFab = (m)=> (CATS[m.categoria]||{}).grupo==='fabrica';
/* Permissões: sem nuvem (uso local) = administrador. Com nuvem, só o admin altera; membros só criam OS. */
const souAdmin = ()=> !(window.Cloud && Cloud.isEnabled && Cloud.isEnabled()) || !!(Cloud.isAdmin && Cloud.isAdmin());
/* Assistente: lança e corrige tudo, mas não vê custos, não finaliza OS, não altera OS finalizada e não exclui. */
const podeLancar = ()=> souAdmin() || !!(window.Cloud && Cloud.papel && Cloud.papel()==='assistente');
/* Lançamento privado: marcado pelo administrador, só ele vê. O banco não entrega o registro, os valores nem os arquivos aos
   outros logins (regras em supabase/lancamento-privado.sql). Só existe com a nuvem ligada; sem nuvem o aparelho já é de uma pessoa só. */
const ehPrivado = (r)=> !!(r && r.privado);
const podePrivar = ()=> !!(window.Cloud && Cloud.isEnabled && Cloud.isEnabled() && Cloud.isAdmin && Cloud.isAdmin());
const seloPrivado = (r)=> ehPrivado(r) ? '<span class="tag-os priv" title="Só o administrador vê">🔒 Privado</span> ' : '';
const avisoPrivadoHTML = (r)=> ehPrivado(r) ? '<div class="os-status priv">🔒 Privado: só o administrador vê</div>' : '';
function privadoCampoHTML(r){
  return podePrivar() ? `<label class="chk" style="white-space:normal;align-items:flex-start"><input type="checkbox" name="privado"${ehPrivado(r)?' checked':''}><span>🔒 <b>Lançamento privado</b><br><small>Só você (administrador) vê este lançamento, o valor e os arquivos dele.</small></span></label>` : '';
}
function privadoLer(f, obj){ if(!f.privado) return; if(f.privado.checked) obj.privado=true; else delete obj.privado; }
const statusOS = (r)=> r.aprovadoEm ? 'Finalizada' : 'Aguardando aprovação';
const isVeic = (m)=> (CATS[m.categoria]||{}).grupo==='veiculo';
/* Proprietários (custo e resultado separados por dono) e situação do equipamento.
 * Nenhum nome fica no código: a lista vem só dos equipamentos cadastrados. */
const DONOS = [];
const donosCadastrados = ()=> [...new Set(maquinas.map(donoDe).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
const SITUACOES = {ativo:'Ativo', parado:'Parado', vendido:'Vendido'};
/* Ficha técnica: o que consta no documento do equipamento (CRLV, AET, certificados). Só aparece o que estiver preenchido. */
const FICHA = [['marcaModelo','Marca / modelo no documento'],['especie','Espécie / tipo'],['carroceria','Carroceria'],['tracao','Tração'],['cor','Cor'],['combustivel','Combustível'],
  ['potencia','Potência / cilindrada'],['motor','Nº do motor'],['eixos','Eixos'],['pneus','Pneus'],['lotacao','Lotação'],['capacidade','Capacidade de carga'],['pbt','PBT'],['cmt','CMT'],['tara','Tara'],
  ['uso','Categoria (uso)'],['municipio','Município / UF'],['placaAnterior','Placa anterior'],['obsDoc','Observações do documento']];
const fichaDe = (m)=> FICHA.filter(([k])=> m && m.ficha && String(m.ficha[k]??'').trim()).map(([k,r])=>[r, String(m.ficha[k]).trim()]);
const donoDe = (m)=> (m.dono||'').trim();
const situacaoDe = (m)=> SITUACOES[m.situacao] ? m.situacao : 'ativo';
let filtroDono = localStorage.getItem('frota.filtroDono') || '';
const passaFiltro = (m)=> !filtroDono || (filtroDono==='__sem' ? !donoDe(m) : donoDe(m)===filtroDono);

const wm = (autor,licenca,arquivo,obs,aprox)=>({autor, licenca, url:'https://commons.wikimedia.org/wiki/File:'+arquivo, obs, aprox:!!aprox});
const DEFAULT_MACHINES = [
  {id:'volvo-l90', nome:'Volvo L90', tipo:'Pá carregadeira', categoria:'carregadeira', medidor:'h', foto:'img/volvo-l90.jpg',
   descricao:'Pá carregadeira de rodas Volvo L90. Controle por horímetro.',
   credito:{autor:'Alf van Beem', licenca:'CC0 (domínio público)', url:'https://commons.wikimedia.org/wiki/File:Volvo_L90F_p1.JPG', obs:'Foto de uma Volvo L90F.'}},
  {id:'case-w20e', nome:'W20E', tipo:'Pá carregadeira', categoria:'carregadeira', medidor:'h', foto:'img/case-w20e-bm.jpg',
   descricao:'Pá carregadeira articulada Case W20E. Controle por horímetro.', credito:null},
  {id:'saveiro', nome:'Saveiro quadrada', tipo:'Picape • Verde', categoria:'pickup', medidor:'km', foto:'img/saveiro-bm.jpg',
   descricao:'VW Saveiro quadrada (1ª geração), cor verde. Controle por hodômetro.', credito:null},
  {id:'hilux-std', nome:'Hilux STD', tipo:'Picape • Branca • Cabine simples', categoria:'pickup', medidor:'km', foto:'img/hilux-std-bm.jpg',
   descricao:'Toyota Hilux STD, branca, cabine simples. Controle por hodômetro.', credito:null},
  {id:'f250', nome:'F-250 XL 2010', tipo:'Picape • Branca • 4x4', categoria:'pickup', ano:'2010', medidor:'km', foto:'img/f250-bm.jpg',
   descricao:'Ford F-250 XL ano 2010, branca, 4x4. Controle por hodômetro.', credito:null},
  {id:'jcb-426ex', nome:'JCB 426ZX', tipo:'Pá carregadeira', categoria:'carregadeira', medidor:'h', foto:'img/jcb-426ex-bm.jpg',
   descricao:'Pá carregadeira de rodas JCB 426ZX. Controle por horímetro.', credito:null},
  {id:'axor-2644', nome:'Axor 2644', tipo:'Cavalo mecânico', categoria:'caminhao', medidor:'km', foto:'img/axor-2644-bm.jpg',
   descricao:'Caminhão trator (cavalo mecânico) Mercedes-Benz Axor 2644. Controle por hodômetro.', credito:null},
  {id:'prancha-pastri', nome:'Prancha Pastre', tipo:'SR/PASTRE SRCT P2E • Semirreboque prancha • 2 eixos', categoria:'semireboque', medidor:'km', foto:'img/semi-reboque-prancha.jpg',
   descricao:'Semirreboque prancha Pastre para transporte de máquinas, amarela, 2 eixos. Controle por hodômetro (opcional).',
   credito:wm('Overbilt','CC BY-SA 4.0','25_Ton_Lowboy.jpg','Foto aproximada: prancha rebaixada amarela de 2 eixos de outro fabricante (não é Pastre).',true)},
  {id:'empilhadeira-longking', nome:'Empilhadeira Longking', tipo:'Empilhadeira 2,5 t • Laranja', categoria:'empilhadeira', medidor:'h', foto:'img/empilhadeira-longking.jpg',
   descricao:'Empilhadeira Longking (Lonking) de 2,5 toneladas, laranja. Controle por horímetro.',
   credito:wm('PATCHANAT2701','CC BY-SA 4.0','Forklift_1.jpg','Foto aproximada: empilhadeira laranja de 2,5 t de outra marca (não é Longking).',true)},
  {id:'case-w20d', nome:'W20D', tipo:'Pá carregadeira • Amarela', categoria:'carregadeira', medidor:'h', foto:'img/case-w20d.jpg',
   descricao:'Pá carregadeira articulada Case W20D, amarela. Controle por horímetro.',
   credito:wm('BuckSkinRider','CC BY-SA 4.0','2025-03-18_134123_S90_0002_I_w248.jpg','Foto aproximada: Case W20C, da mesma linha W20 (não é a W20D).',true)},
  {id:'cat-320d2', nome:'CAT 320D2', tipo:'Escavadeira hidráulica', categoria:'escavadeira', medidor:'h', foto:'img/cat-320d2.jpg',
   descricao:'Escavadeira hidráulica Caterpillar 320D2. Controle por horímetro.',
   credito:wm('SwarmCheng','CC BY-SA 4.0','Caterpillar_320D2_04.jpg','Foto de uma Caterpillar 320D2.')},
  {id:'komatsu-pc210', nome:'Komatsu PC210', tipo:'Escavadeira hidráulica', categoria:'escavadeira', medidor:'h', foto:'img/komatsu-pc210.jpg',
   descricao:'Escavadeira hidráulica Komatsu PC210. Controle por horímetro.',
   credito:wm('Tiia Monto','CC BY-SA 3.0','Komatsu_PC210.jpg','Foto de uma Komatsu PC210 (a geração pode ser diferente).')},
  {id:'komatsu-d50a', nome:'Komatsu D50A', tipo:'Trator de esteira', categoria:'esteira', medidor:'h', foto:'img/komatsu-d50a.jpg',
   descricao:'Trator de esteira Komatsu D50A. Controle por horímetro.',
   credito:wm('CEphoto, Uwe Aranas','CC BY-SA 3.0','Da-Nang_Vietnam_KOMATSU-D60A-bulldozer-01.jpg','Foto aproximada: Komatsu D60A, da mesma geração e um pouco maior que o D50A.',true)},
  {id:'komatsu-d51ex', nome:'Komatsu D51EX-22', tipo:'Trator de esteira', categoria:'esteira', medidor:'h', foto:'img/komatsu-d51ex.jpg',
   descricao:'Trator de esteira Komatsu D51EX-22. Controle por horímetro.',
   credito:wm('Ermell','CC BY-SA 4.0','Komatsu_D51px-20180420-RM-161126.jpg','Foto aproximada: Komatsu D51PX (mesma série D51, versão de esteira larga).',true)},
  {id:'mb-1620-munck', nome:'MB 1620 Munck', tipo:'Caminhão truck • Munck Hyva HB163 E4+2', categoria:'caminhao', medidor:'km', foto:null,
   descricao:'Mercedes-Benz 1620 truck com guindauto (munck) Hyva HB163 E4+2, 5 estágios de lança. Capacidade real: conferir pela plaqueta e tabela de carga.', credito:null},
];
const IDS_V1 = ['volvo-l90','case-w20e','saveiro','hilux-std','f250','jcb-426ex','axor-2644'];

const PECAS = ['Óleo do motor','Filtro de óleo','Filtro de ar','Filtro de combustível','Filtro separador de água','Filtro hidráulico','Óleo hidráulico','Óleo da transmissão','Óleo do diferencial','Lubrificação / graxa','Pneus','Pastilhas / lonas de freio','Correia','Bateria','Líquido de arrefecimento','Mangueira','Pino / bucha'];

/* Itens de documentos / manutenção com vencimento */
function docsPadrao(cat){
  const veic = (CATS[cat]||{}).grupo==='veiculo';
  let n;
  if(cat==='semireboque') n=['Licenciamento / CRLV','Seguro','IPVA','ANTT / RNTRC','AET (Autorização Especial de Trânsito)','Revisão preventiva (freios e rolamentos)'];
  else if(cat==='caminhao') n=['Licenciamento / CRLV','Seguro','IPVA','Tacógrafo (aferição)','ANTT / RNTRC','AET (Autorização Especial de Trânsito)','Troca de óleo','Revisão preventiva'];
  else if(veic) n=['Licenciamento / CRLV','Seguro','IPVA','Troca de óleo','Revisão preventiva'];
  else if(cat==='forno') n=['Limpeza dos canais de exaustão','Aferição dos termopares e indicadores','Revisão de portas, abóbada e paredes'];
  else if(cat==='secador') n=['Revisão de ventiladores e exaustores','Lubrificação (rolamentos e correias)','Revisão preventiva'];
  else if((CATS[cat]||{}).grupo==='fabrica') n= ['gerador','compressor','bomba'].includes(cat) ? ['Troca de óleo','Troca de filtros','Revisão preventiva'] : ['Troca de óleo / lubrificação','Revisão preventiva','NR-12 / proteções'];
  else n=['Revisão preventiva','Troca de óleo','NR-12 / inspeção de segurança'];
  return n.map(nome=>({id:uid(), nome, vence:'', prox:null, override:'', obs:''}));
}
/* Itens padrão extras por equipamento (ex.: munck) */
function docsExtras(m){ return /munck|guindauto/i.test((m.nome||'')+' '+(m.tipo||'')) ? ['Munck: inspeção NR-11 / NR-12'] : []; }
const nomesPadrao = (m)=> [...docsPadrao(m.categoria).map(d=>d.nome), ...docsExtras(m)];

/* Checklists de OS (estilo concessionária) */
const CK_LINHA_AMARELA = ['Motor: nível de óleo e vazamentos','Filtros (ar, óleo, combustível, hidráulico)','Arrefecimento / radiador','Sistema hidráulico: nível e vazamentos','Mangueiras e conexões','Correias'];
const CK_SEG_MAQ = ['Sistema elétrico e bateria','Painel e instrumentos','Ar-condicionado','Freios / freio de estacionamento','Luzes e faróis','Alarme de ré','Buzina','Extintor de incêndio','Cinto de segurança','Cabine, vidros e retrovisores','Estrutura / soldas (trincas)'];
const CK_VEIC = ['Óleo do motor','Filtros (óleo, ar, combustível, cabine)','Líquido de arrefecimento','Fluido de freio','Freios (pastilhas, discos, lonas)','Suspensão e amortecedores','Direção','Pneus e estepe','Luzes, setas e lanternas','Bateria e sistema elétrico','Correias','Embreagem / câmbio','Limpador e para-brisa','Ar-condicionado','Cintos de segurança','Extintor, triângulo e macaco','Documentos (CRLV)'];
const CHECKLISTS = {
  carregadeira:[...CK_LINHA_AMARELA,'Pneus (pressão e desgaste)','Caçamba, dentes e lâmina de corte','Pinos e buchas / lubrificação','Articulação central','Transmissão e diferenciais',...CK_SEG_MAQ],
  escavadeira:[...CK_LINHA_AMARELA,'Esteiras e material rodante','Roletes, rodas-guia e roda motriz','Caçamba e dentes','Lança, braço e cilindros','Pinos e buchas / lubrificação','Giro (rolamento e redutor)',...CK_SEG_MAQ],
  esteira:[...CK_LINHA_AMARELA,'Esteiras e material rodante','Roletes, rodas-guia e roda motriz','Lâmina e cantos','Ripper / escarificador','Pinos e buchas / lubrificação','Comando final / transmissão',...CK_SEG_MAQ],
  empilhadeira:['Garfos (trincas, desgaste e travas)','Corrente de elevação','Mastro e roletes','Cilindros de elevação e inclinação','GLP (cilindro, mangueira, válvula) / bateria','Motor: nível de óleo e vazamentos','Óleo hidráulico','Freio de serviço e de estacionamento','Direção','Pneus / rodas','Buzina','Luzes / giroflex','Alarme de ré','Cinto de segurança','Extintor de incêndio','Protetor de teto','Placa de capacidade'],
  pickup:CK_VEIC,
  caminhao:[...CK_VEIC,'Tacógrafo','Quinta roda','Sistema de ar (compressor, drenos)','Engates de ar e elétrica do reboque','Faixas refletivas'],
  semireboque:['Pneus (pressão, desgaste) e estepe','Freios (lonas, tambores, cuícas)','Sistema de ar (mangueiras e válvulas)','Suspensão (molas e balancins)','Rolamentos / cubos de roda','Rampas','Pino rei / quinta roda','Luzes, lanternas e chicote','Faixas refletivas e para-choque','Pontos de amarração, correntes e catracas','Assoalho / madeiramento','Pé de apoio (patola)','Documentos (CRLV)'],
};
CHECKLISTS.outro = [...CK_LINHA_AMARELA,...CK_SEG_MAQ];
const CK_FAB = ['Nível e vazamentos de óleo','Filtros','Correias e polias','Rolamentos (ruído, vibração, temperatura)','Lubrificação / graxeiros','Motor elétrico e painel','Fixações e parafusos','Proteções e segurança (NR-12)','Limpeza do equipamento'];
for(const k of Object.keys(CATS)) if(CATS[k].grupo==='fabrica') CHECKLISTS[k]=CK_FAB;
CHECKLISTS.forno=['Canais de exaustão limpos','Termopares e indicadores funcionando','Portas e vedação','Abóbada e paredes (trincas)','Fornalhas / alimentação de serragem','Limpeza da área'];
CHECKLISTS.secador=['Ventiladores e exaustores','Correias e rolamentos','Portas e vedação','Trilhos e vagonetas','Motor elétrico e painel','Limpeza'];

/* ---------- IndexedDB ---------- */
let dbp;
function db(){
  if(!dbp) dbp = new Promise((res,rej)=>{
    const r = indexedDB.open('controle-frota',2);
    r.onupgradeneeded = ()=>{
      const d = r.result;
      if(!d.objectStoreNames.contains('maquinas')) d.createObjectStore('maquinas',{keyPath:'id'});
      if(!d.objectStoreNames.contains('revisoes')){ const s=d.createObjectStore('revisoes',{keyPath:'id'}); s.createIndex('maquina','maquinaId'); }
      if(!d.objectStoreNames.contains('meta')) d.createObjectStore('meta',{keyPath:'k'});
      if(!d.objectStoreNames.contains('media')) d.createObjectStore('media',{keyPath:'path'});
      if(!d.objectStoreNames.contains('pending')) d.createObjectStore('pending',{keyPath:'key'});
    };
    r.onsuccess = ()=>res(r.result); r.onerror = ()=>rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn){
  const d = await db();
  return new Promise((res,rej)=>{
    const t = d.transaction(store, mode); const s = t.objectStore(store);
    let out; const r = fn(s); if(r && 'onsuccess' in r) r.onsuccess = ()=>{ out = r.result; };
    t.oncomplete = ()=>res(out); t.onerror = ()=>rej(t.error); t.onabort = ()=>rej(t.error);
  });
}
const getAll = (st)=>tx(st,'readonly',s=>s.getAll());
const getOne = (st,id)=>tx(st,'readonly',s=>s.get(id));
const put = (st,obj)=>tx(st,'readwrite',s=>s.put(obj));
const del = (st,id)=>tx(st,'readwrite',s=>s.delete(id));
const revsOf = (mid)=>tx('revisoes','readonly',s=>s.index('maquina').getAll(mid));

/* ---------- utils ---------- */
const $ = (s,el=document)=>el.querySelector(s);
const esc = (s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = ()=> Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const brl = (n)=> (Number(n)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function valoresLiberados(){ return !!(window.Cloud && Cloud.isAdmin && Cloud.isAdmin() && Cloud.valoresLiberados && Cloud.valoresLiberados()); }
function valoresVisiveis(){ return valoresLiberados() || !!(window.Cloud && Cloud.valoresEquipe && Cloud.valoresEquipe()); }
function brlVis(n){ return valoresVisiveis() ? brl(n) : 'R$ ****'; }
function recVis(r){ return (window.Cloud && Cloud.comValores) ? Cloud.comValores(r) : r; }
function semFinanceiro(rec){
  if(!rec) return rec;
  const o={...rec};
  delete o.custo; delete o.maoObra; delete o.totalPecas; delete o.notasFiscais; delete o.notas;
  if(Array.isArray(o.pecas)) o.pecas=o.pecas.map(p=>p&&typeof p==='object'?((x=>{const y={...x}; delete y.unit; delete y.valor; delete y.preco; delete y.total; delete y.custo; return y;})(p)):p);
  return o;
}
const num = (n)=> (Number(n)||0).toLocaleString('pt-BR',{maximumFractionDigits:1});
function hoje(){ const d=new Date(); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,10); }
function dataBR(iso){ if(!iso) return '—'; const [y,m,d]=iso.split('-'); return `${d}/${m}/${y}`; }
function parseBR(v){ v=String(v||'').trim().replace(/[R$\s]/g,''); if(!v) return null;
  if(v.includes(',')) v=v.replace(/\./g,'').replace(',','.');
  else if(/^\d{1,3}(\.\d{3})+$/.test(v)) v=v.replace(/\./g,'');
  const n=parseFloat(v); return isNaN(n)?null:n; }
const parseValor = (v)=> parseBR(v)||0;
const parseLeitura = (v)=> parseBR(v);
const unidade = (m)=> m.medidor==='km' ? 'km' : 'h';
const medidorNome = (m)=> m.medidor==='km' ? 'Hodômetro' : 'Horímetro';
const urls = new Map();
function blobUrl(b){ if(!b) return ''; if(typeof b==='string'){ if(b.startsWith('storage:') && window.Cloud) return Cloud.mediaUrl(b); return b; } if(!urls.has(b)) urls.set(b, URL.createObjectURL(b)); return urls.get(b); }
function imgAttr(b){ return `src="${esc(blobUrl(b))}"${typeof b==='string'&&b.startsWith('storage:')?` data-media="${esc(b)}"`:''}`; }
async function resolveBlob(b){ if(!b) return null; if(typeof b!=='string') return b; if(b.startsWith('storage:') && window.Cloud) return await Cloud.ensureMediaBlob(b); if(b.startsWith('data:')) return await dataURLToBlob(b); return b; }
function financePayload(obj){
  if(!obj) return null;
  const pecas=Array.isArray(obj.pecas)?obj.pecas:null;
  const has=obj.custo!=null||obj.maoObra!=null||obj.totalPecas!=null||(Array.isArray(obj.notasFiscais)&&obj.notasFiscais.length)||(pecas&&pecas.some(p=>p&&(p.unit!=null||p.valor!=null||p.preco!=null)));
  if(!has) return null;
  return {custo:obj.custo,maoObra:obj.maoObra,totalPecas:obj.totalPecas,pecas:obj.pecas,notasFiscais:obj.notasFiscais};
}
/* Cadeado: administrador logado na nuvem, mas sem o PIN digitado nesta sessão. Nessa situação o app não envia valores. */
function cadeadoFechado(){ return !!(window.Cloud && Cloud.isEnabled && Cloud.isEnabled() && Cloud.isAdmin && Cloud.isAdmin() && !valoresLiberados()); }
function valorDigitado(obj){
  if(!obj) return 0;
  const n=v=>{ v=Number(v); return isFinite(v)&&v>0?v:0; };
  let t=Math.max(n(obj.custo), n(obj.maoObra)+n(obj.totalPecas));
  if(!t && Array.isArray(obj.pecas)) t=obj.pecas.reduce((a,p)=>a+(p&&typeof p==='object'? n(p.unit??p.valor??p.preco)*(n(p.qtd)||1) : 0),0);
  return t;
}
function avisoCadeadoHTML(id){ return `<div class="err-box" style="font-weight:500">🔒 <b>Cadeado fechado.</b> Valor digitado agora não é gravado. Abra o cadeado antes de preencher. <button type="button" class="lnk" id="${id}">Abrir cadeado</button></div>`; }
function avisoValorNaoGravado(v){
  const body=abrir('Valor não gravado', `
    <div class="err-box">O lançamento foi salvo, mas o valor de <b>${brl(v)}</b> <b>não foi gravado</b>, porque o cadeado estava fechado.</div>
    <p class="note">Para incluir o valor: abra o cadeado com o PIN, abra o lançamento no histórico, toque em editar e digite o valor de novo.</p>
    <button class="btn pri" id="bCadAv">🔓 Abrir cadeado agora</button>`);
  $('#bCadAv',body).onclick=()=>formDesbloquearValores();
}
async function saveRecord(store, obj){
  obj.atualizadoEm=Date.now();
  if(store==='revisoes'){
    const fin=valoresLiberados()?financePayload(obj):null;
    const perdido=(!fin && cadeadoFechado())?valorDigitado(obj):0;
    const stripped=semFinanceiro({...obj});
    await put(store,stripped);
    if(window.Cloud) await Cloud.enqueue(store,stripped.id,'put',stripped.atualizadoEm, fin?{finance:fin}:undefined);
    if(perdido>0) setTimeout(()=>avisoValorNaoGravado(perdido),700);
  }else{
    await put(store,obj);
    if(window.Cloud) await Cloud.enqueue(store,obj.id,'put',obj.atualizadoEm);
  }
}
async function deleteRecord(store, id){ await del(store,id); if(window.Cloud) await Cloud.enqueue(store,id,'del',Date.now()); }
function toast(msg,ms=2500){ const t=$('#toast'); t.textContent=msg; t.hidden=false; clearTimeout(toast._t); toast._t=setTimeout(()=>t.hidden=true,ms); }

async function compress(file){
  const url = URL.createObjectURL(file);
  try{
    const img = await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
    let w=img.naturalWidth, h=img.naturalHeight; const k=Math.min(1, MAX_PX/Math.max(w,h));
    w=Math.round(w*k); h=Math.round(h*k);
    const c=document.createElement('canvas'); c.width=w; c.height=h; c.getContext('2d').drawImage(img,0,0,w,h);
    return await new Promise(res=>c.toBlob(b=>res(b||file),'image/jpeg',JPEG_Q));
  }catch(e){ return file; } finally{ URL.revokeObjectURL(url); }
}
/* Arquivo escolhido pela pessoa (PDF ou foto), pronto para guardar no aparelho.
 * No iPhone, guardar direto o arquivo escolhido pode deixar no aparelho uma cópia vazia, que depois não sobe para a nuvem.
 * Por isso o conteúdo é lido na hora e guardado como dado em memória. Aqui também se conferem tamanho e tipo:
 * o servidor só aceita PDF, JPG, PNG e WebP; outras imagens (HEIC, por exemplo) viram JPG. */
const TIPOS_ARQ=['application/pdf','image/jpeg','image/png','image/webp'];
/* O que os campos de arquivo aceitam. Alguns sites do governo (o certificado do cronotacógrafo, por exemplo) entregam
 * o PDF com final ".html": o campo aceita esse arquivo, o tipo é conferido pelo conteúdo e o nome volta para ".pdf". */
const ACEITA_ARQ='application/pdf,image/*,.pdf,.html,.htm,text/html';
const EXT_TIPO={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
function nomeComExtensao(nome, tipo){
  const ext=EXT_TIPO[tipo]; nome=String(nome||'arquivo').trim()||'arquivo'; if(!ext) return nome;
  if(new RegExp('\\.'+(ext==='jpg'?'jpe?g':ext)+'$','i').test(nome)) return nome;
  return nome.replace(/\.(html?|php|aspx?|jsp|bin|download|txt|pdf|jpe?g|png|webp|gif|heic|heif|tiff?)$/i,'')+'.'+ext;
}
function pdfPeloConteudo(buf){
  const b=new Uint8Array(buf,0,Math.min(buf.byteLength,1024));
  for(let i=0;i+5<=b.length;i++) if(b[i]===0x25&&b[i+1]===0x50&&b[i+2]===0x44&&b[i+3]===0x46&&b[i+4]===0x2D) return 'application/pdf';
  return null;
}
function lerArquivo(fl, ms=20000){
  return new Promise(res=>{ const t=setTimeout(()=>res(null),ms), fim=v=>{ clearTimeout(t); res(v); };
    try{ (fl.arrayBuffer ? fl.arrayBuffer() : new Promise((ok,er)=>{ const fr=new FileReader(); fr.onload=()=>ok(fr.result); fr.onerror=()=>er(fr.error); fr.readAsArrayBuffer(fl); })).then(fim, ()=>fim(null)); }catch(_){ fim(null); } });
}
async function imagemParaJpeg(blob, maxPx=2400, q=0.88){
  const url=URL.createObjectURL(blob);
  try{
    const img=await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
    let w=img.naturalWidth, h=img.naturalHeight; if(!w||!h) return null;
    const k=Math.min(1,maxPx/Math.max(w,h)); w=Math.round(w*k); h=Math.round(h*k);
    const c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,w,h); x.drawImage(img,0,0,w,h);
    return await new Promise(res=>c.toBlob(b=>res(b||null),'image/jpeg',q));
  }catch(_){ return null; } finally{ URL.revokeObjectURL(url); }
}
async function prepararArquivo(fl){
  let nome=fl.name||'arquivo';
  if(fl.size>10*1024*1024) throw new Error(`"${nome}" passa de 10 MB.`);
  const buf=await lerArquivo(fl);
  if(!buf || !buf.byteLength || buf.byteLength!==fl.size) throw new Error(`Não consegui ler "${nome}" neste aparelho. Abra o arquivo no app Arquivos (se estiver no iCloud, espere baixar) e escolha de novo.`);
  let tipo=(window.Cloud && Cloud.tipoPeloConteudo && Cloud.tipoPeloConteudo(buf)) || pdfPeloConteudo(buf) || (TIPOS_ARQ.includes(fl.type)?fl.type:'');
  let blob=new Blob([buf],{type:tipo||fl.type||''});
  if(!tipo && /^image\//.test(fl.type||'')){ const j=await imagemParaJpeg(blob); if(j && j.size){ blob=j; tipo='image/jpeg'; nome=nome.replace(/\.[a-z0-9]+$/i,'')+'.jpg'; } }
  if(!tipo && /\.html?$/i.test(nome)) throw new Error(`"${nome}" é uma página da internet, não um PDF. Abra o site de novo e baixe o documento em PDF.`);
  if(!tipo) throw new Error(`"${nome}" não é PDF nem foto. Use PDF, JPG ou PNG.`);
  return {blob, tipo, nome:nomeComExtensao(nome, tipo)};
}
/* Vários de uma vez: devolve os que deram certo e mostra, em um aviso só, os que não deram. */
async function prepararArquivos(fls){
  const prontos=[], erros=[];
  for(const fl of fls){ try{ prontos.push(await prepararArquivo(fl)); }catch(e){ erros.push(e.message||String(e)); } }
  if(erros.length) alert(erros.join('\n\n'));
  return prontos;
}
/* Com internet, o documento anexado já sobe na hora (direto do que acabou de ser lido). Sem internet, com erro ou se
 * demorar demais, o registro é gravado com o arquivo no aparelho e ele sobe na próxima sincronização, como antes. */
async function comDocumentosEnviados(obj){
  const temArquivo=(obj.docs||[]).some(d=>d&&d.anexo&&typeof d.anexo!=='string') || (obj.arquivos||[]).some(a=>a&&a.ref&&typeof a.ref!=='string');
  if(!temArquivo || !(window.Cloud && Cloud.enviarDocumentosJa && Cloud.isEnabled && Cloud.isEnabled() && Cloud.getUser && Cloud.getUser() && navigator.onLine)) return obj;
  // enquanto envia, a janela fica travada: um segundo toque em "Salvar" criaria o lançamento ou o anexo em dobro
  const mb=$('#modalBody'), trava=e=>{ e.preventDefault(); e.stopPropagation(); };
  if(mb){ mb.style.pointerEvents='none'; mb.style.opacity='.6'; mb.addEventListener('submit',trava,true); }
  toast('Enviando arquivo…',30000);
  try{ return await new Promise(res=>{ const t=setTimeout(()=>res(obj),25000); Cloud.enviarDocumentosJa(obj).then(v=>{ clearTimeout(t); res(v||obj); }, ()=>{ clearTimeout(t); res(obj); }); }); }
  finally{ if(mb){ mb.style.pointerEvents=''; mb.style.opacity=''; mb.removeEventListener('submit',trava,true); } $('#toast').hidden=true; }
}
function blobToDataURL(b){ return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(b); }); }
async function dataURLToBlob(d){ return (await fetch(d)).blob(); }
function agoraLocal(){ const d=new Date(); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,16); }
function dtBR(s){ if(!s) return '—'; const [d,t]=s.split('T'); return dataBR(d)+(t?' '+t.slice(0,5):''); }
const pad4 = (n)=> String(n||0).padStart(4,'0');
const fmtNum = (v)=> v==null||v==='' ? '' : String(v).replace('.',',');

/* ---------- estado ---------- */
let maquinas = [], atual = null;
/* Link de assinatura (#assinar=token): abre só a tela pública de assinatura, sem login e sem o resto do app. */
const ASSINAR = (location.hash.match(/[#&]assinar=([A-Za-z0-9_-]{32,64})/)||[])[1] || null;
if(ASSINAR) document.body.classList.add('modo-assinar');
let alertas = [], alertMap = {}, semData = 0;

async function seed(){
  const m = await getOne('meta','seeded');
  if(m) return;
  let i=0; for(const x of DEFAULT_MACHINES){ await put('maquinas',{...x, padrao:true, ordem:i++, docs:[...docsPadrao(x.categoria), ...docsExtras(x).map(nome=>({id:uid(), nome, vence:'', prox:null, override:'', obs:''}))], atualizadoEm:0}); }
  await put('meta',{k:'seeded',v:true});
  await put('meta',{k:'seededIds',v:DEFAULT_MACHINES.map(x=>x.id)});
}
// Atualiza fotos/créditos das máquinas padrão (sem mexer em fotos trocadas pelo usuário),
// adiciona equipamentos novos da versão e completa campos novos (categoria, documentos).
async function migrar(){
  for(const d of DEFAULT_MACHINES){
    const m=await getOne('maquinas',d.id);
    if(m && m.padrao && typeof m.foto==='string' && m.foto.startsWith('img/') && (m.foto!==d.foto || JSON.stringify(m.credito)!==JSON.stringify(d.credito))){
      const desc = (d.id==='case-w20e' && m.descricao==='Pá carregadeira Case W20E. Controle por horímetro.') ? d.descricao : m.descricao;
      await put('maquinas',{...m, foto:d.foto, credito:d.credito, descricao:desc});
    }
  }
  const known = (await getOne('meta','seededIds'))?.v || IDS_V1;
  const todas = await getAll('maquinas');
  let ordem = Math.max(-1,...todas.map(x=>x.ordem??0))+1;
  for(const d of DEFAULT_MACHINES){
    if(known.includes(d.id) || todas.some(x=>x.id===d.id)) continue;
    await put('maquinas',{...d, padrao:true, ordem:ordem++, docs:[...docsPadrao(d.categoria), ...docsExtras(d).map(nome=>({id:uid(), nome, vence:'', prox:null, override:'', obs:''}))], atualizadoEm:0});
  }
  await put('meta',{k:'seededIds',v:[...new Set([...known,...DEFAULT_MACHINES.map(x=>x.id)])]});
  for(const m of await getAll('maquinas')){
    if(m.categoria && Array.isArray(m.docs)) continue;
    const d = DEFAULT_MACHINES.find(x=>x.id===m.id);
    const categoria = m.categoria || d?.categoria || (m.medidor==='km'?'pickup':'carregadeira');
    await put('maquinas',{...m, categoria, ano: m.ano ?? d?.ano ?? '', docs: Array.isArray(m.docs)?m.docs:docsPadrao(categoria)});
  }
}
async function loadMaquinas(){ maquinas = (await getAll('maquinas')).sort((a,b)=>(a.ordem??0)-(b.ordem??0)); }

/* ---------- vencimentos / alertas ---------- */
const RANK={sem:0,ok:1,prox:2,venc:3};
const pior=(a,b)=> !a?b : (RANK[b]>RANK[a]?b:a);
function leituraAtual(m, regs){
  let v = (m.leituraAtual!=null && m.leituraAtual!=='') ? Number(m.leituraAtual) : null;
  for(const r of regs||[]) if(r.leitura!=null && (v==null || r.leitura>v)) v=r.leitura;
  return v;
}
/* Observação do item: quando há data, o status mostra só o prazo; a observação (nº, limites, restrições) aparece logo abaixo. */
const AVISO_DIAS = 30;   // "Vence em breve": quantos dias antes do vencimento o item entra nos alertas
function obsDoc(d, s){
  const o=(d.obs||'').trim(); if(!o || (s.det||'').includes(o)) return '';
  return o.length<=120 ? `<small>${esc(o)}</small>` : `<details class="mt8"><summary style="cursor:pointer;font-size:12.5px;color:var(--mut)">ver detalhes</summary><small style="white-space:pre-wrap">${esc(o)}</small></details>`;
}
function statusDoc(d, m, leit){
  if(d.override==='ok') return {st:'ok', txt:'Em dia', det:d.obs||'definido manualmente'};
  if(d.override==='vencido') return {st:'venc', txt:'Vencido', det:d.obs||'definido manualmente'};
  if(d.override==='na') return {st:'na', txt:'Não possui', det:d.obs||'não se aplica a este equipamento'};
  let st=null; const det=[];
  if(d.vence){
    const dias=Math.round((new Date(d.vence+'T00:00')-new Date(hoje()+'T00:00'))/864e5);
    st=pior(st, dias<0?'venc':dias<=AVISO_DIAS?'prox':'ok');
    det.push(dias<0?`venceu em ${dataBR(d.vence)} (há ${-dias} dia${-dias>1?'s':''})` : dias===0?'vence hoje' : `vence em ${dataBR(d.vence)} (${dias} dia${dias>1?'s':''})`);
  }
  if(d.prox!=null && d.prox!==''){
    const u=unidade(m);
    if(leit==null){ st=pior(st,'ok'); det.push(`próx. com ${num(d.prox)} ${u} (sem leitura atual)`); }
    else{ const rest=d.prox-leit, lim=u==='h'?50:1000;
      st=pior(st, rest<=0?'venc':rest<=lim?'prox':'ok');
      det.push(rest<=0?`passou ${num(-rest)} ${u} (era com ${num(d.prox)} ${u})`:`faltam ${num(rest)} ${u} (com ${num(d.prox)} ${u})`); }
  }
  if(!st) return {st:'sem', txt:'Sem data', det:d.obs?d.obs+' · preencha o vencimento em ✎':'preencha o vencimento em ✎'};
  return {st, txt: st==='venc'?'Vencido':st==='prox'?'Vence em breve':'Em dia', det:det.join(' · ')};
}
async function calcAlertas(){
  const regs = await getAll('revisoes');
  alertas=[]; alertMap={}; semData=0;
  for(const m of maquinas){
    const leit = leituraAtual(m, regs.filter(r=>r.maquinaId===m.id));
    const a = alertMap[m.id] = {venc:0, prox:0, ok:0, sem:0, leit};
    if(situacaoDe(m)==='vendido') continue;
    for(const d of m.docs||[]){
      const s=statusDoc(d,m,leit);
      if(s.st==='venc'||s.st==='prox'){ a[s.st]++; alertas.push({m,d,s}); }
      else if(s.st==='ok') a.ok++; else if(s.st==='sem'){ a.sem++; semData++; }
    }
  }
  alertas.sort((x,y)=>RANK[y.s.st]-RANK[x.s.st]);
}
const pill = (s)=> `<span class="pill ${s.st}">${esc(s.txt)}</span>`;
function badgeHTML(id, big){
  const a=alertMap[id]; if(!a) return '';
  if(a.venc) return `<span class="bdg venc">${big?`${a.venc} vencido${a.venc>1?'s':''}`:a.venc}</span>`;
  if(a.prox) return `<span class="bdg prox">${big?`${a.prox} vence${a.prox>1?'m':''} em breve`:a.prox}</span>`;
  if(big && a.ok) return `<span class="bdg ok">✔ em dia</span>`;
  return '';
}
function mostrarBanner(){
  if(ASSINAR){ $('#banner').hidden=true; return; }
  const b=$('#banner'); const nv=alertas.filter(x=>x.s.st==='venc').length, np=alertas.length-nv;
  if(!alertas.length || sessionStorage.getItem('frota.bannerOff')){ b.hidden=true; return; }
  b.innerHTML=`<span>⚠️ <b>${nv} vencido${nv!==1?'s':''}</b> · ${np} vence${np!==1?'m':''} em breve</span><button class="bn-ver" id="bnVer">Ver alertas</button><button class="bn-x" id="bnX" aria-label="Fechar">✕</button>`;
  b.hidden=false;
  $('#bnVer').onclick=()=>selecionar('__alertas');
  $('#bnX').onclick=()=>{ sessionStorage.setItem('frota.bannerOff','1'); b.hidden=true; };
}
async function notificar(){
  if(!alertas.length || !('Notification' in window) || Notification.permission!=='granted') return;
  const key='frota.notif.'+hoje(); if(localStorage.getItem(key)) return; localStorage.setItem(key,'1');
  const nv=alertas.filter(x=>x.s.st==='venc').length;
  const body=alertas.slice(0,4).map(x=>`${x.m.nome}: ${x.d.nome} — ${x.s.txt}`).join('\n')+(alertas.length>4?`\n+${alertas.length-4} itens`:'');
  const title=`BM Sistemas — ${nv} vencido${nv!==1?'s':''}, ${alertas.length-nv} em breve`;
  try{ const reg=navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if(reg && reg.showNotification) await reg.showNotification(title,{body, icon:'icons/icon-192.png', badge:'icons/favicon-32.png', tag:'frota-alertas'});
    else new Notification(title,{body, icon:'icons/icon-192.png'});
  }catch(e){}
}
async function refresh(){ if(window.Cloud && Cloud.carregarValoresEquipe){ try{ await Cloud.carregarValoresEquipe(); }catch(_){} } await loadMaquinas(); await calcAlertas(); renderTabs(); await renderMain(); renderValoresBtn(); }

/* ---------- abas / telas ---------- */
function renderTabs(){
  const el=$('#tabs');
  if(ASSINAR){ el.innerHTML=''; return; }
  el.innerHTML = `<button class="tab nav" data-id="__home" aria-selected="${atual==='__home'}">🏠 Início</button>`
    + `<button class="tab nav" data-id="__alertas" aria-selected="${atual==='__alertas'}">⚠️ Alertas${alertas.length?`<span class="bdg ${alertas.some(x=>x.s.st==='venc')?'venc':'prox'}">${alertas.length}</span>`:''}</button>`
    + `<button class="tab nav" data-id="__docs" aria-selected="${atual==='__docs'}">📄 Documentos</button>`
    + `<button class="tab nav" data-id="__fab" aria-selected="${atual==='__fab'}">🏭 Fábrica</button>`
    + `<button class="tab nav" data-id="__almox" aria-selected="${atual==='__almox'}">📦 Almoxarifado</button>`
    + (souAdmin()?`<button class="tab nav" data-id="__vendas" aria-selected="${atual==='__vendas'}">💰 Vendas</button>`:'')
    + maquinas.filter(m=>!isAlmox(m) && situacaoDe(m)!=='vendido' && (!isFab(m) || m.id===atual)).map(m=>`<button class="tab" role="tab" data-id="${esc(m.id)}" aria-selected="${m.id===atual}">${m.foto?`<img ${imgAttr(m.foto)} alt="">`:''}${esc(m.nome)}${badgeHTML(m.id)}</button>`).join('')
    + (podeLancar()?`<button class="tab add" id="tabAdd">＋ Novo</button>`:'');
  el.querySelectorAll('.tab[data-id]').forEach(b=>b.onclick=()=>selecionar(b.dataset.id));
  if($('#tabAdd')) $('#tabAdd').onclick=()=>formMaquina();
  const sel=el.querySelector('[aria-selected=true]'); if(sel) sel.scrollIntoView({inline:'center',block:'nearest'});
}
async function selecionar(id){
  atual=id||'__home'; localStorage.setItem('frota.atual',atual);
  renderTabs(); await renderMain(); window.scrollTo({top:0});
  if(atual==='__alertas') $('#banner').hidden=true; else mostrarBanner();
}
async function renderMain(){
  if(ASSINAR){ if(!$('#fAss') && !$('#assFim')) telaAssinatura(ASSINAR); return; }
  if(atual==='__home') return renderHome();
  if(atual==='__alertas') return renderAlertas();
  if(atual==='__docs') return renderDocumentos();
  if(atual==='__fab') return renderFabrica();
  if(atual==='__almox') return renderAlmox();
  if(atual==='__vendas') return renderVendas();
  const m = maquinas.find(x=>x.id===atual);
  if(!m) return renderHome();
  return renderMaquina(m);
}
/* Filtro por proprietário (chips) */
function chipsDono(){
  const lista=donosCadastrados();
  const semDono=maquinas.some(m=>!donoDe(m));
  const chip=(v,t)=>`<button class="chip" data-dono="${esc(v)}" aria-pressed="${filtroDono===v}">${esc(t)}</button>`;
  return `<div class="chips">${chip('','Todos')}${lista.map(d=>chip(d,d)).join('')}${semDono?chip('__sem','Sem dono'):''}</div>`;
}
function ligarChips(root, rerender){
  root.querySelectorAll('.chip[data-dono]').forEach(b=>b.onclick=()=>{ filtroDono=b.dataset.dono; localStorage.setItem('frota.filtroDono',filtroDono); rerender(); });
}
const ICONE_CAT={forno:'🔥', secador:'🌬️', preparacao:'⚙️', gerador:'⚡', bomba:'🌀', compressor:'💨', maromba:'⚙️', prensa:'🧱', transportador:'🔄', fabrica:'🏭'};
const iconeSemFoto=(m)=> ICONE_CAT[m.categoria] || (m.nome||'?').slice(0,2).toUpperCase();
function cardHTML(m){
  const sit=situacaoDe(m), dono=donoDe(m);
  const sub=[m.placa, dono].filter(Boolean).join(' · ') || m.tipo || CATS[m.categoria]?.nome || '';
  return `<button class="card ${sit}" data-id="${esc(m.id)}"><div class="cimg">${m.foto?`<img ${imgAttr(m.foto)} alt="" loading="lazy">`:`<span class="noimg">${esc(iconeSemFoto(m))}</span>`}${sit==='vendido'?'<span class="bdg sit">Vendido</span>':badgeHTML(m.id,true)}${sit==='parado'?'<span class="bdg sit parado">Parado</span>':''}</div>
      <div class="cb"><b>${esc(m.nome)}</b><small>${esc(sub)}</small></div></button>`;
}
function renderHome(){
  const main=$('#main');
  const nv=alertas.filter(x=>x.s.st==='venc').length, np=alertas.length-nv;
  const vis=maquinas.filter(m=>!isFab(m) && !isAlmox(m) && passaFiltro(m));
  const ativos=vis.filter(m=>situacaoDe(m)!=='vendido'), vendidos=vis.filter(m=>situacaoDe(m)==='vendido');
  main.innerHTML=`<div class="wrap">
    <div class="home-head"><div><h2>Frota</h2><small>${ativos.length} em uso${vendidos.length?` · ${vendidos.length} vendido${vendidos.length>1?'s':''}`:''}</small></div>
      <button class="sum ${nv?'venc':np?'prox':'ok'}" id="hAl">${alertas.length?`⚠️ ${nv} vencido${nv!==1?'s':''} · ${np} em breve`:'✔ Tudo em dia'}</button></div>
    ${chipsDono()}
    <div class="grid">${ativos.map(cardHTML).join('')}
      ${podeLancar()?`<button class="card add" id="hAdd"><b>＋</b><span>Novo equipamento</span></button>`:''}</div>
    ${vendidos.length?`<h3 class="sec">Vendidos (${vendidos.length})</h3><div class="grid">${vendidos.map(cardHTML).join('')}</div>`:''}
  </div>`;
  main.querySelectorAll('.card[data-id]').forEach(b=>b.onclick=()=>selecionar(b.dataset.id));
  if($('#hAdd')) $('#hAdd').onclick=()=>formMaquina();
  $('#hAl').onclick=()=>selecionar('__alertas');
  ligarChips(main, renderHome);
}
/* Ala de manutenção da fábrica */
function renderFabrica(){
  const main=$('#main');
  const fab=maquinas.filter(isFab);
  const al=alertas.filter(x=>isFab(x.m)); const nv=al.filter(x=>x.s.st==='venc').length, np=al.length-nv;
  const grupos={}; for(const m of fab){ const g=CATS[m.categoria]?.nome||'Outros'; (grupos[g]=grupos[g]||[]).push(m); }
  main.innerHTML=`<div class="wrap">
    <div class="home-head"><div><h2>🏭 Fábrica</h2><small>${fab.length} equipamento${fab.length!==1?'s':''} · manutenção</small></div>
      <button class="sum ${nv?'venc':np?'prox':'ok'}" id="fAl">${al.length?`⚠️ ${nv} vencido${nv!==1?'s':''} · ${np} em breve`:'✔ Tudo em dia'}</button></div>
    ${Object.keys(grupos).sort().map(g=>`<h3 class="sec">${esc(g)} (${grupos[g].length})</h3><div class="grid">${grupos[g].map(cardHTML).join('')}</div>`).join('') || '<div class="empty">Nenhum equipamento da fábrica cadastrado.</div>'}
    ${podeLancar()?`<div class="grid mt8"><button class="card add" id="fAdd"><b>＋</b><span>Novo equipamento da fábrica</span></button></div>`:''}
  </div>`;
  main.querySelectorAll('.card[data-id]').forEach(b=>b.onclick=()=>selecionar(b.dataset.id));
  if($('#fAdd')) $('#fAdd').onclick=()=>formMaquina(null,{categoria:'fabrica', medidor:'h'});
  $('#fAl').onclick=()=>selecionar('__alertas');
}
/* Quadro de documentos por proprietário (substitui a planilha de cores) */
const SIGLA = (nome)=>{ const n=nome.toLowerCase();
  if(n.includes('crlv')||n.includes('licenc')) return 'CRLV'; if(n.includes('ipva')) return 'IPVA'; if(n.includes('seguro')) return 'Seguro';
  if(n.includes('tacóg')||n.includes('tacog')) return 'Tacógrafo'; if(n.includes('antt')) return 'ANTT'; if(n.includes('aet')) return 'AET';
  if(n.includes('munck')) return 'Munck'; if(n.includes('nr-12')) return 'NR-12'; if(n.includes('óleo')) return 'Óleo'; if(n.includes('revis')) return 'Revisão';
  return nome.length>14?nome.slice(0,13)+'…':nome; };
async function renderDocumentos(){
  const main=$('#main');
  const regs=await getAll('revisoes');
  const vis=maquinas.filter(m=>!isFab(m) && !isAlmox(m) && passaFiltro(m) && situacaoDe(m)!=='vendido');
  const grupos={}; for(const m of vis){ const g=donoDe(m)||'Sem dono definido'; (grupos[g]=grupos[g]||[]).push(m); }
  const ordemG=[...DONOS, ...Object.keys(grupos).filter(g=>!DONOS.includes(g)&&g!=='Sem dono definido'), 'Sem dono definido'].filter(g=>grupos[g]);
  const linha=(m)=>{ const leit=leituraAtual(m, regs.filter(r=>r.maquinaId===m.id));
    const its=(m.docs||[]).map(d=>({d,s:statusDoc(d,m,leit)}));
    return `<button class="item dq" data-id="${esc(m.id)}"><div class="meta"><b>${esc(m.nome)}${situacaoDe(m)==='parado'?' <span class="pill sem">Parado</span>':''}</b><span>${esc([m.placa, CATS[m.categoria]?.nome].filter(Boolean).join(' · '))}</span>
      <div class="dq-p">${its.length?its.map(({d,s})=>`<span class="pill ${s.st}" title="${esc(d.nome+' — '+s.txt)}">${esc(SIGLA(d.nome))}</span>`).join(''):'<span class="pill sem">sem itens</span>'}</div></div></button>`; };
  main.innerHTML=`<div class="wrap">
    <h2 class="ttl">📄 Documentos por proprietário</h2>
    <p class="note"><span class="pill ok">em dia</span> <span class="pill prox">vence em breve</span> <span class="pill venc">vencido</span> <span class="pill na">não possui</span> <span class="pill sem">sem data</span> — toque no equipamento para ver detalhes; ✎ para preencher.</p>
    ${chipsDono()}
    ${ordemG.map(g=>`<h3 class="sec">${esc(g)} (${grupos[g].length})</h3><div class="list">${grupos[g].map(linha).join('')}</div>`).join('') || '<div class="empty">Nenhum equipamento neste filtro.</div>'}
    <button class="btn ghost mt8" id="bCsv">⬇️ Exportar planilha (CSV)</button>
  </div>`;
  main.querySelectorAll('.item.dq').forEach(b=>b.onclick=()=>selecionar(b.dataset.id));
  ligarChips(main, renderDocumentos);
  $('#bCsv').onclick=()=>exportarCSV(regs);
}
async function abrirAnexo(m, d){ return abrirArquivo(d.anexo, d.anexoNome, d.anexoTipo, d.nome+' — '+m.nome, `${d.nome}-${m.nome}`); }
async function abrirArquivo(ref, nomeArq, tipoArq, titulo, base, onRemover){
  toast('Abrindo arquivo…');
  const blob=await resolveBlob(ref);
  if(!blob || typeof blob==='string'){ toast('Não foi possível abrir o arquivo (sem internet ou sem permissão)'); return; }
  const tipo=tipoArq||blob.type||'application/pdf';
  const ext=tipo.includes('pdf')?'pdf':tipo.includes('png')?'png':'jpg';
  const nome=(nomeArq&&/\.[a-z0-9]{2,4}$/i.test(nomeArq))?nomeComExtensao(nomeArq,tipo):String(base||titulo||'arquivo').replace(/[^\w-]+/g,'-')+'.'+ext;
  const file=new File([blob],nome,{type:tipo}); const url=URL.createObjectURL(file);
  const body=abrir(titulo, `
    ${tipo.includes('pdf')?`<p class="note">📄 ${esc(nome)}</p>`:`<img src="${url}" alt="" style="width:100%;border-radius:8px">`}
    <div class="stack">
      <a class="btn pri" href="${url}" target="_blank" rel="noopener">👁️ Abrir / imprimir</a>
      <button class="btn ghost" id="bAnxShare">📤 Compartilhar / exportar</button>
      <a class="btn ghost" href="${url}" download="${esc(nome)}">⬇️ Baixar arquivo</a>
      ${onRemover?`<button class="btn danger" id="bAnxRm">🗑️ Remover este arquivo</button>`:''}
    </div>`);
  $('#bAnxShare',body).onclick=async()=>{
    try{ if(navigator.canShare && navigator.canShare({files:[file]})){ await navigator.share({files:[file], title:titulo}); return; } }catch(e){ if(e.name==='AbortError') return; }
    const a=document.createElement('a'); a.href=url; a.download=nome; document.body.appendChild(a); a.click(); a.remove();
  };
  if(onRemover) $('#bAnxRm',body).onclick=async()=>{ if(!confirm('Remover este arquivo do equipamento?')) return; await onRemover(); };
}
/* CRLV-e: links oficiais do Portal de Serviços da Senatran (gov.br), válidos para veículo de qualquer estado.
   O botão aparece no item de licenciamento do veículo: abre o portal, deixa placa e Renavam à mão e grava o documento novo no item. */
const CRLV_LINKS={meus:'https://portalservicos.senatran.serpro.gov.br/#/veiculos/meus-veiculos', baixar:'https://portalservicos.senatran.serpro.gov.br/#/veiculos/baixar-crlv'};
const ehCrlv=(d)=>/crlv|licenciamento/i.test((d&&d.nome)||'');
async function copiarTexto(txt, ok){
  let foi=false;
  try{ await navigator.clipboard.writeText(txt); foi=true; }
  catch(e){ const t=document.createElement('textarea'); t.value=txt; t.setAttribute('readonly',''); t.style.position='fixed'; t.style.opacity='0'; document.body.appendChild(t); t.select(); try{ foi=document.execCommand('copy'); }catch(_){ } t.remove(); }
  toast(foi?ok:'Não deu para copiar');
}
/* Janela "buscar no site oficial e atualizar no sistema", usada pelo CRLV e pelo certificado do tacógrafo.
   cfg: titulo, passo1 (título da etapa 1), links [{href, txt, pri}], nota, rotArq, rotVence, rotObs, botao, ok, nomeArq(vence, arq) */
function formDocOficial(m, d, cfg){
  const copia={placa:String(m.placa||'').trim(), renavam:String(m.renavam||'').trim()};
  const linha=(rot,k)=>copia[k]?`<div><dt>${rot}</dt><dd>${esc(copia[k])} <button type="button" class="lnk" data-cp="${k}">copiar</button></dd></div>`:'';
  const body=abrir(cfg.titulo+' — '+m.nome, `
    <h3 class="sec">1. ${cfg.passo1}</h3>
    <dl class="kv">${linha('Placa','placa')}${linha('Renavam','renavam')}<div><dt>Proprietário</dt><dd>${esc(donoDe(m)||'—')}</dd></div></dl>
    <div class="stack">${cfg.links.map(l=>`<a class="btn ${l.pri?'pri':'ghost'}" href="${l.href}" target="_blank" rel="noopener">${l.txt}</a>`).join('')}</div>
    <p class="note">${cfg.nota}</p>
    <h3 class="sec">2. Atualizar no sistema</h3>
    <form id="fDocOf">
      ${d.anexo?`<p class="note">Anexo atual: 📎 ${esc(d.anexoNome||'anexo')} <button type="button" class="lnk" id="docOfVer">abrir</button></p>`:''}
      <label class="f"><span>${cfg.rotArq} <em>(PDF ou foto, até 10 MB)</em></span><input class="in" type="file" name="arq" accept="${ACEITA_ARQ}" required></label>
      <label class="f"><span>Vence em <em>(${cfg.rotVence})</em></span><input class="in" type="date" name="vence" value="${esc(d.vence||'')}"></label>
      <label class="f"><span>Observação <em>(${cfg.rotObs})</em></span><input class="in" name="obs" value="${esc(d.obs||'')}"></label>
      <button class="btn pri" type="submit">${cfg.botao}</button>
      <p class="note">O arquivo novo passa a ser o anexo deste item. Com a data preenchida, o status volta a ser automático.</p>
    </form>`);
  body.querySelectorAll('[data-cp]').forEach(b=>b.onclick=()=>copiarTexto(copia[b.dataset.cp], b.dataset.cp==='placa'?'Placa copiada ✔':'Renavam copiado ✔'));
  const ver=$('#docOfVer',body); if(ver) ver.onclick=()=>abrirAnexo(m,d);
  $('#fDocOf',body).onsubmit=async e=>{
    e.preventDefault(); const f=e.target; const fl=f.arq.files&&f.arq.files[0]; if(!fl) return;
    if(fl.size>10*1024*1024){ toast('Arquivo maior que 10 MB'); return; }
    let arq; try{ arq=await prepararArquivo(fl); }catch(err){ alert(err.message||String(err)); return; }
    const vence=f.vence.value, obs=f.obs.value.trim();
    if(cfg.nomeArq){ const n=cfg.nomeArq(vence, arq); if(n) arq.nome=nomeComExtensao(n, arq.tipo); }
    if(!((await getOne('maquinas',m.id)||m).docs||[]).some(x=>x.id===d.id)){ toast('Item não encontrado. Feche e abra o equipamento de novo.'); return; }
    const env=(await comDocumentosEnviados({id:m.id, docs:[{id:d.id, anexo:arq.blob, anexoTipo:arq.tipo}]})).docs[0];   // com internet, já volta a referência do arquivo
    const atual=await getOne('maquinas',m.id)||m;
    const docs=(atual.docs||[]).map(x=>x.id===d.id ? {...x, anexo:env.anexo, anexoNome:arq.nome, anexoTipo:env.anexoTipo||arq.tipo, obs, ...(vence?{vence, override:''}:{})} : x);
    await saveRecord('maquinas',{...atual, docs}); fechar(); toast(cfg.ok); await loadMaquinas(); await calcAlertas(); selecionar(m.id);
  };
}
function formCrlv(m, d){
  formDocOficial(m, d, {
    titulo:'Gerar / atualizar CRLV', passo1:'Gerar o CRLV-e no portal da Senatran',
    links:[{href:CRLV_LINKS.meus, txt:'🌐 Abrir Meus Veículos (Senatran)', pri:true},{href:CRLV_LINKS.baixar, txt:'⬇️ Baixar CRLV (Senatran)'}],
    nota:'Entre com o <b>gov.br do proprietário</b>. No portal: <b>Veículos → Consultar Meus Veículos → o veículo → CRLV Digital (.pdf)</b>. O documento do ano só sai com licenciamento, IPVA e multas quitados. Veículo de empresa pede o certificado digital da empresa.',
    rotArq:'CRLV novo', rotVence:'próximo licenciamento', rotObs:'exercício, nº, situação', botao:'💾 Salvar CRLV novo', ok:'CRLV atualizado ✔'});
}
/* Certificado de verificação do cronotacógrafo (Inmetro / RBMLQ): consulta pública só pela placa, sem login.
   O site entrega o PDF com final ".html"; o campo aceita assim mesmo e o app salva como PDF. */
const TACO_LINK='https://cronotacografo.rbmlq.gov.br/certificados/consultar';
const ehTacografo=(d)=>/tac[oó]grafo/i.test((d&&d.nome)||'');
function formTacografo(m, d){
  formDocOficial(m, d, {
    titulo:'Certificado do tacógrafo', passo1:'Baixar o certificado no site do Inmetro',
    links:[{href:TACO_LINK, txt:'🔎 Consultar no Inmetro', pri:true}],
    nota:'No site: escolha <b>Veículo emplacado</b>, digite a placa e toque em <b>Exibir</b>. Não precisa de login. O arquivo costuma baixar com final <b>.html</b>, mas é o PDF: escolha ele aqui mesmo que o app salva como PDF. A validade está no fim do certificado (<b>com validade até</b>).',
    rotArq:'Certificado novo', rotVence:'validade do certificado', rotObs:'nº do certificado, posto, lacres', botao:'💾 Salvar certificado novo', ok:'Certificado do tacógrafo atualizado ✔',
    nomeArq:(vence)=>vence?`Tacógrafo INMETRO até ${vence.split('-').reverse().join('-')} - ${[m.nome, m.placa].filter(Boolean).join(' ')}`:''});
}
const CAT_VENDA='Venda (proposta / contrato)';
const CAT_ARQ=['Comprovante de pagamento','Nota fiscal / cupom','Recibo','Orçamento / laudo',CAT_VENDA,'Garantia / certificado','Documento do veículo','Outro'];
const CAT_FIN=['Comprovante de pagamento','Nota fiscal / cupom','Recibo','Orçamento / laudo',CAT_VENDA];
function arquivosDe(m, regs){
  const out=[];
  (m.arquivos||[]).forEach(a=>out.push({src:'arq', id:a.id, titulo:a.desc||a.categoria||'Arquivo', cat:a.categoria||'Outro', data:a.data||'', ref:a.ref, nome:a.nome, tipo:a.tipo, revisaoId:a.revisaoId}));
  (m.docs||[]).filter(d=>d.anexo).forEach(d=>out.push({src:'doc', id:d.id, titulo:d.nome, cat:'Documento do veículo', data:'', ref:d.anexo, nome:d.anexoNome, tipo:d.anexoTipo}));
  // arquivos de lançamento privado ficam no próprio lançamento (ver guardarNoRegistro)
  (regs||[]).forEach(r=>(Array.isArray(r.arquivos)?r.arquivos:[]).forEach(x=>{ if(x) out.push({src:'reg', id:x.id, titulo:x.desc||x.categoria||'Arquivo', cat:x.categoria||'Outro', data:x.data||'', ref:x.ref, nome:x.nome, tipo:x.tipo, revisaoId:r.id, priv:true}); }));
  if(valoresLiberados()) (regs||[]).forEach(r=>(r.notasFiscais||[]).forEach((nf,i)=>out.push({src:'nf', id:r.id+'#'+i, titulo:`Nota fiscal ${i+1} — ${r.tipo==='os'?'OS '+pad4(r.numero):dataBR(r.data)}`, cat:'Nota fiscal / cupom', data:r.data||'', ref:nf, tipo:'image/jpeg', revisaoId:r.id})));
  return out.sort((a,b)=>(b.data||'').localeCompare(a.data||''));
}
async function listaArquivos(m, osRef){
  const regs=(await revsOf(m.id)).map(recVis);
  let arqs=arquivosDe(m, regs).filter(a=>souAdmin() || !CAT_FIN.includes(a.cat));
  let titulo='Documentos — '+m.nome;
  if(osRef){
    const daOS=arqs.filter(a=>a.revisaoId===osRef.id);
    titulo = osRef.tipo==='os' ? `Documentos da OS ${pad4(osRef.numero)}` : osRef.tipo==='recibo' ? `Documentos do recibo ${pad4(osRef.numero)}` : osRef.tipo==='venda' ? `Documentos da venda de ${dataBR(osRef.data)}` : `Documentos da revisão de ${dataBR(osRef.data)}`;
    const resto=arqs.filter(a=>a.revisaoId!==osRef.id);
    arqs=[...daOS, ...resto.map(a=>({...a, outro:true}))];
  }
  const linha=(a,i)=>`<button class="item" data-la="${i}"><div class="th th-os">${/pdf/.test(a.tipo||'')?'📄':'🖼️'}</div>
    <div class="meta"><b>${esc(a.titulo)}</b><span>${esc(a.cat)}${a.data?' · '+dataBR(a.data):''}${a.outro?' · do veículo':''}${a.priv?' · 🔒 privado':''}</span></div></button>`;
  const body=abrir(titulo, `
    <div class="list">${arqs.length?arqs.map(linha).join(''):`<div class="empty">Nenhum documento anexado${souAdmin()?' ainda.':'.'}</div>`}</div>
    ${souAdmin()?`<button class="btn ghost mt8" id="laAdd">＋ Anexar documento${osRef?(osRef.tipo==='os'?' a esta OS':osRef.tipo==='recibo'?' a este recibo':osRef.tipo==='venda'?' a esta venda':' a esta revisão'):''}</button>`:''}
    <p class="note">Garantias, documentos do veículo e certificados aparecem para a equipe. Comprovantes de pagamento, notas, recibos, orçamentos e documentos de venda aparecem só para o administrador.</p>`);
  body.querySelectorAll('[data-la]').forEach(b=>b.onclick=()=>{ const a=arqs[+b.dataset.la]; if(a) abrirArquivo(a.ref, a.nome, a.tipo, a.titulo+' — '+m.nome, `${a.cat}-${m.nome}-${a.data||''}`); });
  const add=$('#laAdd',body); if(add) add.onclick=()=>formArquivo(m, regs, osRef&&osRef.id);
}
/* Campo "Documentos (PDF ou foto)" dentro da OS e da revisão. Só o administrador anexa, como no restante do app. */
function docsCampoHTML(catPadrao){
  if(!souAdmin()) return '';
  const catSel=catPadrao||'Nota fiscal / cupom';
  return `<div class="f"><label class="f" style="margin-bottom:6px"><span>Documentos <em>(PDF ou foto: nota, cupom, comprovante, garantia)</em></span></label>
    <div class="grid2"><select class="in" name="arqCat" aria-label="Tipo do documento">${CAT_ARQ.map(c=>`<option${c===catSel?' selected':''}>${esc(c)}</option>`).join('')}</select>
    <input class="in" type="file" name="arqNovo" accept="${ACEITA_ARQ}" multiple></div>
    <p class="note">Até 10 MB cada. Fica guardado junto deste lançamento, em Documentos.</p></div>`;
}
function docsCampoOk(f){ const fls=(f&&f.arqNovo)?[...f.arqNovo.files]:[]; if(fls.some(x=>x.size>10*1024*1024)){ toast('Algum arquivo passa de 10 MB'); return false; } return true; }
function rotuloReg(r){ return r.tipo==='os' ? 'OS '+pad4(r.numero) : r.tipo==='recibo' ? 'Recibo '+pad4(r.numero) : r.tipo==='venda' ? 'Venda de '+dataBR(r.data) : 'Revisão de '+dataBR(r.data); }
async function anexarAoRegistro(m, reg, f){
  const fls=(f&&f.arqNovo)?[...f.arqNovo.files]:[]; if(!fls.length || !souAdmin()) return 0;
  const prontos=await prepararArquivos(fls); if(!prontos.length) return 0;
  let novos=prontos.map(a=>({id:'a'+uid(), categoria:f.arqCat.value||'Outro', desc:`${rotuloReg(reg)} — ${a.nome.replace(/\.[a-z0-9]+$/i,'')}`, data:reg.data||hoje(), revisaoId:reg.id, nome:a.nome, tipo:a.tipo, ref:a.blob, criadoEm:Date.now()}));
  if(ehPrivado(reg)) return guardarNoRegistro(m, reg, novos);
  novos=(await comDocumentosEnviados({id:m.id, arquivos:novos})).arquivos;   // com internet, já voltam com a referência
  const atual=await getOne('maquinas',m.id)||m;
  await saveRecord('maquinas',{...atual, arquivos:[...(atual.arquivos||[]), ...novos]});
  await loadMaquinas();
  return novos.length;
}
/* Arquivos de lançamento privado: ficam guardados no próprio lançamento (r.arquivos), e não no cadastro do equipamento, que a equipe
   toda lê. Sobem para a pasta que só o administrador abre (marca priv). */
async function guardarNoRegistro(m, reg, novos){
  novos=(await comDocumentosEnviados({id:m.id, arquivos:novos.map(a=>({...a, priv:true}))})).arquivos;   // com internet, já voltam com a referência
  const base=await getOne('revisoes',reg.id)||semFinanceiro({...reg});
  await saveRecord('revisoes',{...base, arquivos:[...(Array.isArray(base.arquivos)?base.arquivos:[]), ...novos]});
  return novos.length;
}
/* Ao marcar ou desmarcar "privado" num lançamento que já tem arquivos, eles mudam de lugar junto: privado = no próprio lançamento;
   não privado = no equipamento, como sempre foi. Primeiro grava no destino, depois tira da origem (nunca fica sem o arquivo).
   Devolve o que ainda falta fazer depois de salvar o lançamento, ou null.
   Ao desmarcar, o arquivo continua na pasta do administrador: a equipe vê a linha, mas só o administrador abre. */
async function trocaPrivado(m, obj, eraPrivado){
  const agora=ehPrivado(obj); if(agora===!!eraPrivado) return null;
  const maq=await getOne('maquinas',m.id)||m;
  if(agora){
    const meus=(maq.arquivos||[]).filter(a=>a && a.revisaoId===obj.id); if(!meus.length) return null;
    obj.arquivos=[...(Array.isArray(obj.arquivos)?obj.arquivos:[]), ...meus.map(a=>({...a, priv:true}))];
    return async()=>{ const at=await getOne('maquinas',m.id)||maq; await saveRecord('maquinas',{...at, arquivos:(at.arquivos||[]).filter(a=>!(a && a.revisaoId===obj.id))}); await loadMaquinas(); };
  }
  const meus=Array.isArray(obj.arquivos)?obj.arquivos:[]; delete obj.arquivos;
  if(meus.length){ await saveRecord('maquinas',{...maq, arquivos:[...(maq.arquivos||[]), ...meus.map(a=>{ const y={...a, revisaoId:obj.id}; delete y.priv; return y; })]}); await loadMaquinas(); }
  return null;
}
function nDocsDe(m, r){ return (m.arquivos||[]).filter(a=>a.revisaoId===r.id && (souAdmin() || !CAT_FIN.includes(a.categoria))).length + (Array.isArray(r.arquivos)?r.arquivos.length:0); }
function formArquivo(m, regs, preRev){
  const oss=(regs||[]).filter(r=>r.tipo==='os'||r.tipo==='recibo'||r.tipo==='venda'||r.tipo==='revisao'||!r.tipo);
  const preVenda=oss.some(r=>r.id===preRev && r.tipo==='venda');
  const body=abrir('Adicionar arquivo — '+m.nome, `
    <form id="fArq" class="stack">
      <label class="f"><span>Tipo</span><select class="in" name="cat">${CAT_ARQ.map(c=>`<option${preVenda&&c===CAT_VENDA?' selected':''}>${esc(c)}</option>`).join('')}</select></label>
      <label class="f"><span>Descrição</span><input class="in" name="desc" placeholder="Ex.: PIX para-brisa — Globo Parabrisas"></label>
      <label class="f"><span>Data</span><input class="in" type="date" name="data" value="${hoje()}"></label>
      <label class="f"><span>Vincular a (opcional)</span><select class="in" name="rev"><option value="">— nenhum —</option>${oss.map(r=>`<option value="${esc(r.id)}"${preRev===r.id?' selected':''}>${ehPrivado(r)?'🔒 ':''}${r.tipo==='os'?'OS '+pad4(r.numero):r.tipo==='recibo'?'Recibo '+pad4(r.numero):r.tipo==='venda'?'Venda':'Revisão'} · ${dataBR(r.data)}</option>`).join('')}</select></label>
      <label class="f"><span>Arquivo(s) — PDF ou foto, até 10 MB cada</span><input class="in" type="file" name="arq" accept="${ACEITA_ARQ}" multiple required></label>
      <button class="btn pri" type="submit">💾 Salvar arquivo</button>
      <p class="note">Fica guardado no equipamento para consulta e reimpressão. Comprovantes, notas, recibos, orçamentos e documentos de venda: só o administrador vê. Garantias, documentos e outros: o assistente também vê (sem alterar).</p>
    </form>`);
  $('#fArq',body).onsubmit=async e=>{
    e.preventDefault(); const f=e.target; const fls=[...f.arq.files]; if(!fls.length) return;
    if(fls.some(x=>x.size>10*1024*1024)){ toast('Algum arquivo passa de 10 MB'); return; }
    const prontos=await prepararArquivos(fls); if(prontos.length!==fls.length) return;   // algum não pôde ser lido: o aviso já apareceu e o formulário continua aberto
    let novos=prontos.map(a=>({id:'a'+uid(), categoria:f.cat.value, desc:f.desc.value.trim()||a.nome, data:f.data.value, revisaoId:f.rev.value||'', nome:a.nome, tipo:a.tipo, ref:a.blob, criadoEm:Date.now()}));
    const alvo=f.rev.value?await getOne('revisoes',f.rev.value):null;
    if(ehPrivado(alvo)){ const n=await guardarNoRegistro(m, alvo, novos); fechar(); toast(n>1?n+' arquivos salvos ✔':'Arquivo salvo ✔'); await loadMaquinas(); selecionar(m.id); return; }
    novos=(await comDocumentosEnviados({id:m.id, arquivos:novos})).arquivos;   // com internet, já voltam com a referência
    const atual=await getOne('maquinas',m.id)||m;
    const obj={...atual, arquivos:[...(atual.arquivos||[]), ...novos]};
    await saveRecord('maquinas',obj); fechar(); toast(novos.length>1?novos.length+' arquivos salvos ✔':'Arquivo salvo ✔'); await loadMaquinas(); selecionar(obj.id);
  };
}
function exportarCSV(regs){
  const q=(v)=>`"${String(v??'').replace(/"/g,'""')}"`;
  const rows=[['Proprietário','Equipamento','Situação','Categoria','Placa','Renavam','Chassi/Série','Item','Vencimento','Próx. leitura','Status','Detalhe']];
  for(const m of maquinas.filter(m=>!isAlmox(m) && passaFiltro(m))){ const leit=leituraAtual(m, regs.filter(r=>r.maquinaId===m.id));
    const base=[donoDe(m)||'Sem dono', m.nome, SITUACOES[situacaoDe(m)], CATS[m.categoria]?.nome||'', m.placa||'', m.renavam||'', m.chassi||m.serie||''];
    const docs=m.docs||[]; if(!docs.length) rows.push([...base,'','','','','']);
    for(const d of docs){ const s=statusDoc(d,m,leit); rows.push([...base, d.nome, d.vence?dataBR(d.vence):'', d.prox??'', s.txt, s.det]); } }

  const csv='\ufeff'+rows.map(r=>r.map(q).join(';')).join('\r\n');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.download=`documentos-frota-${hoje()}.csv`; document.body.appendChild(a); a.click(); a.remove(); toast('Planilha exportada ✔');
}
function renderAlertas(){
  const main=$('#main');
  const venc=alertas.filter(x=>x.s.st==='venc'), prox=alertas.filter(x=>x.s.st==='prox');
  const row=(x)=>`<button class="item al" data-id="${esc(x.m.id)}">${x.m.foto?`<img class="th" ${imgAttr(x.m.foto)} alt="">`:`<span class="th noimg">${esc((x.m.nome||'?').slice(0,2).toUpperCase())}</span>`}
    <div class="meta"><b>${esc(x.d.nome)}</b><span>${esc(x.m.nome)}${donoDe(x.m)?' · '+esc(donoDe(x.m)):''}</span><span>${esc(x.s.det)}</span></div>${pill(x.s)}</button>`;
  const podeNotif = ('Notification' in window) && Notification.permission==='default';
  main.innerHTML=`<div class="wrap">
    <h2 class="ttl">⚠️ Alertas de vencimento</h2>
    <p class="note">Avisa o que está vencido e o que vence em até <b>${AVISO_DIAS} dias</b>, <b>50 h</b> ou <b>1.000 km</b>. Os prazos de cada equipamento são preenchidos no <b>✎</b> dele.</p>
    ${podeNotif?`<button class="btn ghost" id="bNotif">🔔 Ativar notificação ao abrir o app</button>`:''}
    ${('Notification' in window) && Notification.permission==='denied'?`<p class="note">Notificações bloqueadas neste navegador — os alertas aparecem numa faixa ao abrir o app.</p>`:''}
    <h3 class="sec">Vencidos (${venc.length})</h3>
    <div class="list">${venc.length?venc.map(row).join(''):`<div class="empty">Nada vencido ✔</div>`}</div>
    <h3 class="sec">Vencem em breve (${prox.length})</h3>
    <div class="list">${prox.length?prox.map(row).join(''):`<div class="empty">Nada para os próximos dias ✔</div>`}</div>
    ${semData?`<p class="note">${semData} ite${semData>1?'ns':'m'} ainda sem data/leitura preenchida.</p>`:''}
  </div>`;
  main.querySelectorAll('.item.al').forEach(b=>b.onclick=()=>selecionar(b.dataset.id));
  const bn=$('#bNotif'); if(bn) bn.onclick=async()=>{ try{ const p=await Notification.requestPermission(); if(p==='granted'){ toast('Notificações ativadas ✔'); localStorage.removeItem('frota.notif.'+hoje()); notificar(); } }catch(e){} renderAlertas(); };
}

async function renderMaquina(m){
  const main=$('#main');
  const regs = (await revsOf(m.id)).map(recVis).filter(r=>souAdmin()||!isVenda(r)).sort((a,b)=> (b.data||'').localeCompare(a.data||'') || (b.criadoEm||0)-(a.criadoEm||0));
  const total = regs.reduce((s,r)=>s+(Number(r.custo)||0),0);
  const leit = leituraAtual(m, regs);
  const veic = isVeic(m);
  const docs = (m.docs||[]).map(d=>({d, s:statusDoc(d,m,leit)}));
  const nOS = regs.filter(r=>r.tipo==='os').length, nRec = regs.filter(r=>r.tipo==='recibo').length, nVen = regs.filter(isVenda).length;
  const verArq = souAdmin() || podeLancar();
  const arqs = verArq ? arquivosDe(m, regs).filter(a=>souAdmin() || !CAT_FIN.includes(a.cat)) : [];
  let totalAcum=null;
  if(!valoresLiberados() && podeLancar() && window.Cloud && Cloud.isEnabled && Cloud.isEnabled() && Cloud.totaisPorMaquina){ try{ const t=await Cloud.totaisPorMaquina(); totalAcum = t[m.id] ?? 0; }catch(_){} }
  main.innerHTML = `<div class="eq"><div class="eq-a">
    <section class="hero">${m.foto?`<img ${imgAttr(m.foto)} alt="${esc(m.nome)}">`:''}
      ${podeLancar()?`<button class="icon-btn edit" id="bEditM" aria-label="Editar equipamento">✎</button>`:''}
      ${m.credito&&m.credito.aprox?`<span class="aprox">📷 foto aproximada</span>`:''}
      <div class="ov"><span class="badge">${esc(m.tipo||CATS[m.categoria]?.nome||'Máquina')}</span><h1>${esc(m.nome)}</h1></div></section>
    <div class="wrap">
      <p class="desc">${esc(m.descricao||'')}</p>
      <div class="stats">
        <div class="stat"><small>Total gasto</small><b>${valoresVisiveis()?brl(total):(totalAcum!=null?brl(totalAcum):'R$ ****')}</b></div>
        <div class="stat"><small>OS / revisões</small><b>${regs.length-nVen}</b></div>
        <div class="stat"><small>${medidorNome(m)} atual</small><b>${leit!=null?num(leit)+' '+unidade(m):'—'}</b></div>
      </div>
      <button class="btn pri" id="bOS">📋 Nova Ordem de Serviço</button>
      ${podeLancar()?`<button class="btn dark mt8" id="bRecibo">🧾 Novo recibo de pagamento</button>
      ${souAdmin()?`<button class="btn ghost mt8" id="bVenda">💰 Nova venda (produto ou máquina)</button>`:''}
      <button class="btn ghost mt8" id="bDocsArq">📁 Documentos anexados (garantias e comprovantes)</button>
      <button class="btn ghost mt8" id="bEtqM">🏷️ Etiqueta de próxima revisão</button>
      <button class="btn ghost mt8" id="bNova">＋ Registro rápido de revisão</button>`:`<p class="note">Você pode abrir Ordens de Serviço. Depois de lançada, a OS só pode ser alterada e finalizada pelo administrador.</p>`}
      <h3 class="sec">Dados do equipamento ${podeLancar()?`<button class="lnk" id="bEdD">✎ editar</button>`:''}</h3>
      <dl class="kv">
        <div><dt>Proprietário</dt><dd>${esc(donoDe(m)||'—')}</dd></div>
        <div><dt>Situação</dt><dd>${esc(SITUACOES[situacaoDe(m)])}</dd></div>
        <div><dt>Categoria</dt><dd>${esc(CATS[m.categoria]?.nome||'—')}</dd></div>
        <div><dt>Ano</dt><dd>${esc(m.ano||'—')}</dd></div>
        ${veic?`<div><dt>Placa</dt><dd>${esc(m.placa||'—')}</dd></div><div><dt>Renavam</dt><dd>${esc(m.renavam||'—')}</dd></div><div><dt>Chassi</dt><dd>${esc(m.chassi||'—')}</dd></div>`
              :`<div><dt>Nº de série</dt><dd>${esc(m.serie||'—')}</dd></div>`}
        ${fichaDe(m).map(([r,v])=>`<div><dt>${esc(r)}</dt><dd>${esc(v)}</dd></div>`).join('')}
      </dl>
      </div></div><div class="eq-b"><div class="wrap">
      <h3 class="sec">${isFab(m)?'Manutenções programadas':'Documentos e vencimentos'}</h3>
      <div class="docs">${docs.length?docs.map(({d,s})=>`<div class="doc ${s.st}"><div><b>${esc(d.nome)}</b><small>${esc(s.det)}</small>${obsDoc(d,s)}${d.anexo?`<button type="button" class="chip mt8" data-anexo="${esc(d.id)}">📎 ${esc(d.anexoNome||'Ver anexo')}</button> `:''}${veic&&podeLancar()&&ehCrlv(d)?`<button type="button" class="chip mt8" data-crlv="${esc(d.id)}">🔄 Gerar / atualizar CRLV</button>`:''}${veic&&podeLancar()&&ehTacografo(d)?`<button type="button" class="chip mt8" data-taco="${esc(d.id)}">🔎 Consultar no Inmetro</button>`:''}</div>${pill(s)}</div>`).join(''):`<div class="empty">Nenhum item. Toque em ✎ para adicionar.</div>`}</div>
      ${verArq?`<h3 class="sec">📁 Arquivos${souAdmin()?' e comprovantes <button class="lnk" id="bArqAdd">＋ adicionar</button>':''}</h3>
      <div class="list" id="arqs">${arqs.length?arqs.map((a,i)=>`<button class="item" data-arq="${i}"><div class="th th-os">${/pdf/.test(a.tipo||'')?'📄':'🖼️'}</div>
        <div class="meta"><b>${esc(a.titulo)}</b><span>${esc(a.cat)}${a.data?' · '+dataBR(a.data):''}${a.revisaoId&&a.src==='arq'?' · vinculado':''}${a.priv?' · 🔒 privado':''}</span></div></button>`).join(''):`<div class="empty">${souAdmin()?'Nenhum arquivo. Toque em <b>＋ adicionar</b> para guardar comprovantes, notas e recibos.':'Nenhum arquivo.'}</div>`}</div>`:''}
      <h3 class="sec">Histórico ${nOS?`· ${nOS} OS`:''}${nRec?` · ${nRec} recibo${nRec>1?'s':''}`:''}${nVen?` · ${nVen} venda${nVen>1?'s':''}`:''}</h3>
      <div class="list" id="hist">${regs.length?regs.map(r=>itemRev(m,r)).join(''):`<div class="empty">Nenhum registro ainda.<br>Toque em <b>Nova Ordem de Serviço</b> para começar.</div>`}</div>
      ${m.credito?`<p class="credit-line">Foto: ${esc(m.credito.autor)} — ${esc(m.credito.licenca)}${m.credito.obs?' · '+esc(m.credito.obs):''}</p>`:''}
    </div></div></div>`;
  main.querySelectorAll('[data-anexo]').forEach(b=>b.onclick=()=>{ const d=(m.docs||[]).find(x=>x.id===b.dataset.anexo); if(d) abrirAnexo(m,d); });
  main.querySelectorAll('[data-crlv]').forEach(b=>b.onclick=()=>{ const d=(m.docs||[]).find(x=>x.id===b.dataset.crlv); if(d) formCrlv(m,d); });
  main.querySelectorAll('[data-taco]').forEach(b=>b.onclick=()=>{ const d=(m.docs||[]).find(x=>x.id===b.dataset.taco); if(d) formTacografo(m,d); });
  if(verArq){
    if(souAdmin()) $('#bArqAdd').onclick=()=>formArquivo(m, regs);
    main.querySelectorAll('[data-arq]').forEach(b=>b.onclick=()=>{ const a=arqs[+b.dataset.arq]; if(!a) return;
      abrirArquivo(a.ref, a.nome, a.tipo, a.titulo+' — '+m.nome, `${a.cat}-${m.nome}-${a.data||''}`,
        a.src==='arq' && souAdmin() ? async()=>{ const atual=await getOne('maquinas',m.id)||m; await saveRecord('maquinas',{...atual, arquivos:(atual.arquivos||[]).filter(x=>x.id!==a.id)}); fechar(); toast('Arquivo removido'); await loadMaquinas(); selecionar(m.id); }
        : a.src==='reg' && souAdmin() ? async()=>{ const rr=await getOne('revisoes',a.revisaoId); if(rr) await saveRecord('revisoes',{...rr, arquivos:(Array.isArray(rr.arquivos)?rr.arquivos:[]).filter(x=>x && x.id!==a.id)}); fechar(); toast('Arquivo removido'); await refresh(); } : null); });
  }
  $('#bOS').onclick=()=>formOS(m);
  if(podeLancar()){ $('#bNova').onclick=()=>formRevisao(m); $('#bRecibo').onclick=()=>formRecibo(m); if($('#bVenda')) $('#bVenda').onclick=()=>formVenda(m); $('#bDocsArq').onclick=()=>listaArquivos(m); $('#bEtqM').onclick=()=>formEtiquetaEquip(m); $('#bEditM').onclick=()=>formMaquina(m); $('#bEdD').onclick=()=>formMaquina(m); }
  main.querySelectorAll('#hist .item').forEach(b=>b.onclick=async()=>{ const r=await getOne('revisoes',b.dataset.id); if(r && r.tipo==='os') detalheOS(m,r); else if(r && r.tipo==='recibo') detalheRecibo(m,r); else if(r && r.tipo==='venda') detalheVenda(m,r); else if(r && r.tipo==='saida') detalheMov(r); else detalhe(m,r); });
}
function itemRev(m,r){
  if(r.tipo==='venda') return itemVenda(m,r);
  if(r.tipo==='saida') return `<button class="item" data-id="${esc(r.id)}"><div class="th th-os">📦</div>
    <div class="meta"><b><span class="tag-os rec">Almoxarifado</span> ${dataBR(r.data)}</b><span>${esc(r.retiradoPor||'—')}</span><span>${esc((r.pecas||[]).map(l=>`${fmtQ(l.qtd)} ${l.desc}`).join(', '))}</span></div></button>`;
  if(r.tipo==='recibo') return `<button class="item" data-id="${esc(r.id)}">${(r.fotosMaquina&&r.fotosMaquina[0])?`<img class="th" ${imgAttr(r.fotosMaquina[0])} alt="">`:`<div class="th th-os">🧾</div>`}
    <div class="meta"><b>${seloPrivado(r)}<span class="tag-os rec">Recibo ${pad4(r.numero)}</span> ${dataBR(r.data)}</b><span>${esc(r.recebedor||'—')} · ${esc(r.forma||'')}</span><span>${esc(r.referente||'—')}</span></div>
    <div class="cost">${brl(r.valor)}</div></button>`;
  const th = (r.fotosMaquina&&r.fotosMaquina[0]) || r.fotoMedidor;
  const os = r.tipo==='os';
  const nok = os ? (r.checklist||[]).filter(c=>c.st==='nok').length : 0;
  const compra = !os && r.natureza==='compra';
  const linha2 = os ? `${esc(r.mecanico||'—')} · ${statusOS(r)}${nok?` · ${nok} não OK`:''}` : compra ? esc(r.fornecedor||r.mecanico||'—') : esc(r.mecanico||'Sem mecânico');
  const linha3 = os ? esc(r.servicoSolicitado||(r.pecas||[]).map(p=>p.desc).filter(Boolean).join(', ')||'—') : esc((r.trocado||'').split('\n').filter(Boolean).join(', ')||'—');
  return `<button class="item" data-id="${esc(r.id)}">${th?`<img class="th" ${imgAttr(th)} alt="">`:`<div class="th ${os?'th-os':''}">${os?'OS':''}</div>`}
    <div class="meta"><b>${seloPrivado(r)}${os?`<span class="tag-os">OS ${pad4(r.numero)}</span> `:compra?`<span class="tag-os rec">Compra</span> `:''}${dataBR(r.data)}${compra&&r.leitura==null?'':' · '+(r.leitura!=null?num(r.leitura)+' '+unidade(m):'—')}</b>
    <span>${linha2}</span><span>${linha3}</span></div>
    <div class="cost">${brlVis(r.custo)}</div></button>`;
}
/* ---------- Vendas de produtos e máquinas ----------
 * Lançamento próprio (tipo 'venda'), ligado ao equipamento de onde saiu o produto ou ao próprio equipamento vendido.
 * O valor fica em r.valor, como no recibo: é receita e não entra no "Total gasto".
 * Só o administrador lança, altera e vê. Os documentos da venda (proposta, contrato) ficam no equipamento, vinculados a ela. */
const SIT_VENDA = {proposta:'Proposta (aguardando aceite)', fechada:'Venda fechada', entregue:'Entregue, a receber', recebida:'Recebida', cancelada:'Cancelada'};
const SIT_VENDA_CURTO = {proposta:'Proposta', fechada:'Fechada', entregue:'A receber', recebida:'Recebida', cancelada:'Cancelada'};
const SIT_VENDA_ST = {proposta:'sem', fechada:'prox', entregue:'prox', recebida:'ok', cancelada:'na'};
const OBJ_VENDA = {produto:'Produto ou peça', equipamento:'O próprio equipamento'};
const isVenda = (r)=> !!r && r.tipo==='venda';
const sitVenda = (r)=> (r && SIT_VENDA[r.situacao]) ? r.situacao : 'proposta';
const pillVenda = (r)=> `<span class="pill ${SIT_VENDA_ST[sitVenda(r)]}" style="margin-top:4px">${esc(SIT_VENDA_CURTO[sitVenda(r)])}</span>`;
const itensVenda = (r)=> String((r&&r.vendido)||'').split('\n').map(x=>x.trim()).filter(Boolean);
function itemVenda(m, r, comEquip){
  const quem=[comEquip?(m?m.nome:'Equipamento removido'):'', r.comprador||'Sem comprador', r.aceite?'✍️ assinado':''].filter(Boolean).join(' · ');
  return `<button class="item" data-id="${esc(r.id)}"><div class="th th-os">💰</div>
    <div class="meta"><b><span class="tag-os rec">Venda</span> ${dataBR(r.data)}</b><span>${esc(quem)}</span><span>${esc(itensVenda(r).join(', ')||'—')}</span></div>
    <div class="cost" style="text-align:right">${brl(r.valor)}<br>${pillVenda(r)}</div></button>`;
}
async function formVenda(m, r){
  if(!souAdmin()) return;
  const ed=!!r; r=r||{};
  const compradores=[...new Set((await getAll('revisoes')).filter(isVenda).map(x=>x.comprador).filter(Boolean))];
  const body=abrir(ed?'Editar venda':'Nova venda — '+m.nome, `
    <form id="fVen" autocomplete="off" novalidate>
      <div class="os-head">${m.foto?`<img ${imgAttr(m.foto)} alt="">`:''}<div><small>Venda de produtos e máquinas</small><b>${esc(m.nome)}</b><span>${esc([m.tipo||CATS[m.categoria]?.nome, m.placa].filter(Boolean).join(' · '))}</span></div></div>
      <label class="f"><span>O que está sendo vendido</span><select class="in" name="objeto">${Object.keys(OBJ_VENDA).map(k=>`<option value="${k}"${(r.objeto||'produto')===k?' selected':''}>${esc(OBJ_VENDA[k])}</option>`).join('')}</select></label>
      <label class="f"><span>Itens vendidos <em>(um por linha)</em> <em class="req">*</em></span><textarea class="in" name="vendido" rows="3" placeholder="Ex.: 4 pneus usados, com aros">${esc(r.vendido||'')}</textarea></label>
      <div class="grid2">
        <label class="f"><span>Valor total (R$) <em class="req">*</em></span><input class="in" name="valor" inputmode="decimal" placeholder="0,00" value="${r.valor?esc(Number(r.valor).toFixed(2).replace('.',',')):''}"></label>
        <label class="f"><span>Data</span><input class="in" type="date" name="data" value="${esc(r.data||hoje())}"></label>
      </div>
      <p class="note" id="vExt"></p>
      <label class="f"><span>Comprador</span><input class="in" name="comprador" list="dlComp" placeholder="Nome de quem compra" value="${esc(r.comprador||'')}"><datalist id="dlComp">${compradores.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></label>
      <div class="grid2">
        <label class="f"><span>Forma de pagamento</span><input class="in" name="forma" list="dlFormaV" placeholder="Pix, dinheiro…" value="${esc(r.forma||'')}"><datalist id="dlFormaV">${FORMAS_PAG.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></label>
        <label class="f"><span>Situação</span><select class="in" name="situacao">${Object.keys(SIT_VENDA).map(k=>`<option value="${k}"${sitVenda(r)===k?' selected':''}>${esc(SIT_VENDA[k])}</option>`).join('')}</select></label>
      </div>
      <label class="f"><span>Condição / prazo</span><input class="in" name="prazo" placeholder="Ex.: à vista na retirada" value="${esc(r.prazo||'')}"></label>
      ${docsCampoHTML(CAT_VENDA)}
      <label class="f"><span>Observações</span><textarea class="in" name="obs" rows="3" placeholder="opcional">${esc(r.observacoes||'')}</textarea></label>
      <label class="chk" id="vMarcar" style="white-space:normal" hidden><input type="checkbox" name="marcar"><span>Marcar este equipamento como <b>Vendido</b></span></label>
      <button class="btn pri" type="submit">💾 Salvar venda</button>
      <p class="note">A venda fica no histórico deste equipamento e na lista <b>Vendas de produtos e máquinas</b>. O valor não entra no "Total gasto".</p>
    </form>`);
  const f=$('#fVen',body);
  const ext=()=>{ const v=parseValor(f.valor.value); $('#vExt',body).textContent = v ? `${brl(v)} (${extenso(v)})` : ''; };
  f.valor.oninput=ext; ext();
  const marc=$('#vMarcar',body);
  const tog=()=>{ marc.hidden = !(f.objeto.value==='equipamento' && situacaoDe(m)!=='vendido'); };
  f.objeto.onchange=tog; tog();
  f.onsubmit=async(e)=>{
    e.preventDefault();
    if(!docsCampoOk(f)) return;
    const valor=parseValor(f.valor.value);
    if(!f.vendido.value.trim()){ toast('Informe o que foi vendido'); f.vendido.focus(); return; }
    if(!valor){ toast('Informe o valor da venda'); f.valor.focus(); return; }
    const obj={...r, id:r.id||uid(), tipo:'venda', maquinaId:m.id, data:f.data.value||hoje(), objeto:f.objeto.value, vendido:f.vendido.value.trim(),
      comprador:f.comprador.value.trim(), valor, forma:f.forma.value.trim(), prazo:f.prazo.value.trim(), situacao:f.situacao.value,
      observacoes:f.obs.value.trim(), criadoEm:r.criadoEm||Date.now(), atualizadoEm:Date.now()};
    let nDoc=0;
    try{
      await saveRecord('revisoes',obj); nDoc=await anexarAoRegistro(m,obj,f);
      if(obj.objeto==='equipamento' && f.marcar && f.marcar.checked){ const eq=await getOne('maquinas',m.id)||m; if(situacaoDe(eq)!=='vendido') await saveRecord('maquinas',{...eq, situacao:'vendido'}); }
    }catch(err){ alert('Erro ao salvar: '+err); return; }
    fechar(); toast((ed?'Venda atualizada ✔':'Venda salva ✔')+(nDoc?` · ${nDoc} documento${nDoc>1?'s':''} anexado${nDoc>1?'s':''}`:''));
    await refresh();
  };
}
function detalheVenda(m, r){
  if(!r || !souAdmin()) return;
  const pag=[r.forma, r.prazo].filter(Boolean).join(' · ');
  const n=nDocsDe(m,r);
  const body=abrir(`Venda — ${m.nome}`, `
    <dl class="kv">
      <div><dt>Data</dt><dd>${dataBR(r.data)}</dd></div>
      <div><dt>Situação</dt><dd>${esc(SIT_VENDA[sitVenda(r)])}</dd></div>
      <div><dt>Vendido</dt><dd>${esc(OBJ_VENDA[r.objeto]||OBJ_VENDA.produto)}</dd></div>
      <div><dt>Equipamento</dt><dd>${esc(m.nome)}</dd></div>
      <div><dt>Comprador</dt><dd>${esc(r.comprador||'—')}</dd></div>
      <div><dt>Valor</dt><dd>${brl(r.valor)}</dd></div>
      ${pag?`<div><dt>Pagamento</dt><dd>${esc(pag)}</dd></div>`:''}
    </dl>
    <div class="block"><small>Itens vendidos</small>${esc(itensVenda(r).join('\n')||'—')}</div>
    ${r.observacoes?`<div class="block"><small>Observações</small>${esc(r.observacoes)}</div>`:''}
    <div id="venAceite"></div>
    <div class="stack">
      <button class="btn pri" id="bDocsVen">📁 Documentos desta venda${n?` (${n})`:''}</button>
      <button class="btn dark" id="bShareVen">📤 Compartilhar</button>
      <div class="btn-row"><button class="btn ghost" id="bEditVen">✎ Editar</button><button class="btn danger" id="bDelVen">🗑️ Excluir</button></div>
    </div>`);
  $('#bDocsVen',body).onclick=()=>listaArquivos(m, r);
  blocoAceite(m, r, $('#venAceite',body));
  $('#bShareVen',body).onclick=()=>compartilhar(m, r);
  $('#bEditVen',body).onclick=()=>formVenda(m, r);
  $('#bDelVen',body).onclick=async()=>{ if(!confirm('Excluir esta venda? Isso não pode ser desfeito.')) return; await deleteRecord('revisoes',r.id); fechar(); toast('Venda excluída'); refresh(); };
}
function escolherEquipVenda(){
  if(!souAdmin()) return;
  const eqs=maquinas.filter(m=>!isAlmox(m)).sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR'));
  if(!eqs.length){ toast('Cadastre um equipamento primeiro'); return; }
  const body=abrir('Nova venda', `
    <form id="fVenEq">
      <label class="f"><span>De qual equipamento saiu o produto, ou qual equipamento foi vendido?</span><select class="in" name="eq" required>${eqs.map(m=>`<option value="${esc(m.id)}">${esc(m.nome)}${m.placa?' · '+esc(m.placa):''}${situacaoDe(m)==='vendido'?' (vendido)':''}</option>`).join('')}</select></label>
      <button class="btn pri" type="submit">Continuar</button>
      <p class="note">A venda fica no histórico desse equipamento e nesta lista.</p>
    </form>`);
  $('#fVenEq',body).onsubmit=(e)=>{ e.preventDefault(); const m=maquinas.find(x=>x.id===e.target.eq.value); if(m) formVenda(m); };
}
async function renderVendas(){
  const main=$('#main');
  if(!souAdmin()){ main.innerHTML=`<div class="wrap"><div class="empty">As vendas aparecem só para o administrador.</div></div>`; return; }
  const todas=(await getAll('revisoes')).filter(isVenda).sort((a,b)=>(b.data||'').localeCompare(a.data||'') || (b.criadoEm||0)-(a.criadoEm||0));
  const mq=(id)=>maquinas.find(x=>x.id===id);
  const soma=(ks)=>todas.filter(r=>ks.includes(sitVenda(r))).reduce((s,r)=>s+(Number(r.valor)||0),0);
  main.innerHTML=`<div class="wrap">
    <div class="home-head"><div><h2>💰 Vendas de produtos e máquinas</h2><small>${todas.length} venda${todas.length!==1?'s':''} lançada${todas.length!==1?'s':''}</small></div></div>
    <dl class="kv" id="vTot">
      <div><dt>Em proposta</dt><dd>${brl(soma(['proposta']))}</dd></div>
      <div><dt>A receber</dt><dd>${brl(soma(['fechada','entregue']))}</dd></div>
      <div><dt>Recebido</dt><dd>${brl(soma(['recebida']))}</dd></div>
    </dl>
    <button class="btn pri" id="vNova">＋ Nova venda</button>
    <div class="list mt8" id="vList">${todas.length?todas.map(r=>itemVenda(mq(r.maquinaId), r, true)).join(''):`<div class="empty">Nenhuma venda lançada.<br>Toque em <b>＋ Nova venda</b> e escolha o equipamento de origem.</div>`}</div>
    <p class="note">Cada venda fica ligada ao equipamento de onde saiu o produto, ou ao próprio equipamento vendido. O valor da venda não entra no "Total gasto" do equipamento. Só o administrador vê e altera.</p>
  </div>`;
  $('#vNova').onclick=()=>escolherEquipVenda();
  main.querySelectorAll('#vList .item').forEach(b=>b.onclick=async()=>{ const r=await getOne('revisoes',b.dataset.id); const m=r&&mq(r.maquinaId); if(!r) return; if(!m){ toast('O equipamento desta venda não existe mais'); return; } detalheVenda(m,r); });
}

/* ---------- Assinatura por link (aceite eletrônico simples) ----------
 * O administrador gera um link para a venda. Quem recebe abre sem login, confere o documento, informa nome e CPF/CNPJ
 * e assina na tela. O banco guarda nome, documento, assinatura, data, hora e IP (tabela frota_aceites, só o administrador lê).
 * É assinatura eletrônica simples: não usa certificado digital (ICP-Brasil ou gov.br). */
const ERRO_ACEITE = {
  link_invalido:'Este link não é válido. Confira se o endereço veio inteiro ou peça um novo a quem enviou.',
  link_cancelado:'Este link foi cancelado. Peça um novo a quem enviou.',
  link_vencido:'Este link venceu. Peça um novo a quem enviou.',
  ja_assinado:'Este documento já foi assinado.',
  nome_invalido:'Informe o nome completo.',
  doc_invalido:'CPF ou CNPJ inválido. Confira os números.',
  assinatura_invalida:'Não deu para ler a assinatura. Toque em Limpar e assine de novo.' };
const docLimpo = (v)=> String(v||'').toUpperCase().replace(/[^0-9A-Z]/g,'');
function docValido(v){
  const d=docLimpo(v);
  if(/^\d{11}$/.test(d)){
    if(/^(\d)\1{10}$/.test(d)) return false;
    const dv=(n)=>{ let s=0; for(let i=0;i<n;i++) s+=(+d[i])*(n+1-i); const r=(s*10)%11; return r===10?0:r; };
    return dv(9)===+d[9] && dv(10)===+d[10];
  }
  if(/^[0-9A-Z]{12}\d{2}$/.test(d)){
    if(/^(\d)\1{13}$/.test(d)) return false;
    const p1=[5,4,3,2,9,8,7,6,5,4,3,2], p2=[6,5,4,3,2,9,8,7,6,5,4,3,2];
    const dv=(p)=>{ let s=0; for(let i=0;i<p.length;i++) s+=(d.charCodeAt(i)-48)*p[i]; const r=s%11; return r<2?0:11-r; };
    return dv(p1)===+d[12] && dv(p2)===+d[13];
  }
  return false;
}
function fmtDoc(v){ const d=docLimpo(v);
  if(d.length===11) return d.replace(/^(.{3})(.{3})(.{3})(.{2})$/,'$1.$2.$3-$4');
  if(d.length===14) return d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/,'$1.$2.$3/$4-$5');
  return d; }
function dataHoraBR(iso){ if(!iso) return '—'; const d=new Date(iso); if(isNaN(d)) return '—';
  return d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}); }
const aceiteLink = (token)=> ((window.Cloud && Cloud.appUrl) || (location.origin+location.pathname)) + '#assinar=' + token;
function aceiteResumoHTML(a){
  const r=a.resumo||{}, itens=(Array.isArray(r.itens)?r.itens:[]).filter(Boolean);
  const linhas=[ (r.valor!=null && r.valor!=='')?['Valor',brl(r.valor)]:null, r.pagamento?['Pagamento',r.pagamento]:null ].filter(Boolean);
  return `${itens.length?`<div class="block"><small>Itens</small>${esc(itens.join('\n'))}</div>`:''}
    ${linhas.length?`<dl class="kv">${linhas.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`:''}`;
}
/* Tela pública: aberta pelo link, sem login. */
async function telaAssinatura(token){
  document.body.classList.add('modo-assinar');
  const main=$('#main');
  const caixa=(html)=>{ main.innerHTML=`<div class="wrap"><div class="login-card"><h2>✍️ Assinatura eletrônica</h2>${html}</div></div>`; };
  caixa(`<p class="note" id="assAbrindo">Abrindo o documento…</p>`);
  if(!(window.Cloud && Cloud.isEnabled && Cloud.isEnabled() && Cloud.aceiteVer)){ caixa(`<div class="err-box">A assinatura por link não está disponível neste endereço.</div>`); return; }
  let a;
  try{ a=await Cloud.aceiteVer(token); }
  catch(e){ caixa(`<div class="err-box">Não foi possível abrir o documento. Confira a internet e tente de novo.</div><button class="btn pri" id="assRetry">Tentar de novo</button>`); $('#assRetry').onclick=()=>telaAssinatura(token); return; }
  if(!a || !a.ok){ caixa(`<div class="err-box">${esc(ERRO_ACEITE[a&&a.erro]||'Não foi possível abrir este link.')}</div>`); return; }
  const cab=`<div class="os-head"><div><small>Assinatura eletrônica</small><b style="font-size:19px">${esc(a.titulo||'Documento')}</b>${a.emitente?`<span>Enviado por ${esc(a.emitente)}</span>`:''}</div></div>`;
  const docBtn=a.doc_b64?`<button type="button" class="btn ghost" id="assDoc">📄 Abrir o documento completo (PDF)</button>`:'';
  const corpo=`${aceiteResumoHTML(a)}${String(a.termos||'').trim()?`<div class="block"><small>Condições</small>${esc(a.termos)}</div>`:''}${docBtn}`;
  const ligarDoc=()=>{ const b=$('#assDoc'); if(b) b.onclick=()=>abrirArquivo(`data:${a.doc_tipo||'application/pdf'};base64,${a.doc_b64}`, a.doc_nome||'documento.pdf', a.doc_tipo||'application/pdf', a.titulo||'Documento', 'documento'); };
  if(a.status==='assinado'){
    main.innerHTML=`<div class="wrap">${cab}
      <div class="block" id="assFim" style="border-left:5px solid var(--green)"><b>✔ Documento assinado</b><br>Por ${esc(a.assinante_nome||'—')}, em ${esc(dataHoraBR(a.assinado_em))}.</div>
      ${corpo}
      <p class="note">Pode fechar esta página.${a.emitente?` O registro da assinatura fica com ${esc(a.emitente)}.`:''}</p></div>`;
    ligarDoc(); window.scrollTo({top:0}); return;
  }
  main.innerHTML=`<div class="wrap">${cab}
    ${corpo}
    <form id="fAss" autocomplete="off" novalidate>
      <h3 class="sec">Seus dados</h3>
      <label class="f"><span>Nome completo <em class="req">*</em></span><input class="in" name="nome" autocomplete="name" maxlength="120" placeholder="Como está no seu documento"></label>
      <label class="f"><span>CPF ou CNPJ <em class="req">*</em></span><input class="in" name="doc" inputmode="text" maxlength="20" placeholder="Só os números"></label>
      <h3 class="sec">Assinatura</h3>
      <div class="sigwrap" id="assSig"></div>
      <label class="chk" style="white-space:normal;align-items:flex-start"><input type="checkbox" name="aceito"><span>${esc(a.declaracao||'Li e aceito as condições acima.')}</span></label>
      <button class="btn pri" type="submit">✍️ Assinar e aceitar</button>
      <p class="note">Ao assinar, ficam registrados o seu nome, o CPF ou CNPJ, a assinatura, a data, a hora e o endereço de internet (IP) deste aparelho. Link válido até ${esc(dataHoraBR(a.expira_em))}.</p>
    </form></div>`;
  ligarDoc();
  const f=$('#fAss'), sp=sigPad($('#assSig'));
  f.onsubmit=async(e)=>{
    e.preventDefault();
    const nome=f.nome.value.trim().replace(/\s+/g,' ');
    if(nome.length<5 || !nome.includes(' ')){ toast('Informe o nome completo'); f.nome.focus(); return; }
    if(!docValido(f.doc.value)){ toast('CPF ou CNPJ inválido. Confira os números.'); f.doc.focus(); return; }
    if(sp.vazio()){ toast('Assine no quadro com o dedo'); $('#assSig').scrollIntoView({block:'center'}); return; }
    if(!f.aceito.checked){ toast('Marque que leu e aceita as condições'); return; }
    const btn=f.querySelector('button[type=submit]'); btn.disabled=true; btn.textContent='Enviando…';
    let res=null, falhou=false;
    try{
      const im=await imgData(await sp.get(), 900, 'image/png');
      if(!im) throw new Error('assinatura');
      res=await Cloud.aceiteAssinar(token, nome, docLimpo(f.doc.value), im.data);
    }catch(err){ falhou=true; }
    if(falhou){ btn.disabled=false; btn.textContent='✍️ Assinar e aceitar'; toast('Não foi possível enviar. Confira a internet e tente de novo.', 5000); return; }
    if(res && res.ok){ toast('Assinado ✔'); return telaAssinatura(token); }
    const erro=res&&res.erro;
    if(['ja_assinado','link_vencido','link_cancelado','link_invalido'].includes(erro)) return telaAssinatura(token);
    btn.disabled=false; btn.textContent='✍️ Assinar e aceitar';
    toast(ERRO_ACEITE[erro]||'Não foi possível assinar. Tente de novo.', 5000);
  };
  window.scrollTo({top:0});
}
/* Na venda (administrador): situação do link, envio e comprovante. */
async function blocoAceite(m, r, el){
  if(!el) return;
  const caixa=(html)=>`<div class="block" style="white-space:normal"><small>Assinatura do comprador</small>${html}</div>`;
  const local=r.aceite?caixa(`<b>✔ Assinado por ${esc(r.aceite.nome||'—')}</b><br>${esc(dtBR(r.aceite.em))}`):'';
  const nuvem=!!(window.Cloud && Cloud.isEnabled && Cloud.isEnabled() && Cloud.isAdmin && Cloud.isAdmin() && Cloud.aceitesDe);
  if(!nuvem){ el.innerHTML=local; return; }
  el.innerHTML=local||caixa('Consultando…');
  let lista;
  try{ lista=await Cloud.aceitesDe(r.id); }
  catch(e){ if(el.isConnected){ el.innerHTML=local||caixa(`Não foi possível consultar o link agora. <button type="button" class="lnk" id="acRetry">Tentar de novo</button>`); const b=$('#acRetry',el); if(b) b.onclick=()=>blocoAceite(m,r,el); } return; }
  if(!el.isConnected) return;
  const ass=lista.find(x=>x.status==='assinado'), pend=lista.find(x=>x.status==='pendente' && new Date(x.expira_em)>new Date());
  if(ass){
    el.innerHTML=caixa(`<b>✔ Assinado por ${esc(ass.assinante_nome||'—')}</b><br>${esc(fmtDoc(ass.assinante_doc))} · ${esc(dataHoraBR(ass.assinado_em))}${ass.assinante_ip?` · IP ${esc(ass.assinante_ip)}`:''}
      ${/^data:image\/png;base64,/.test(ass.assinatura||'')?`<img src="${esc(ass.assinatura)}" alt="Assinatura" style="display:block;max-width:100%;height:auto;margin-top:8px;border:1px solid var(--line);border-radius:8px;background:#fff">`:''}`)
      + `<button class="btn pri" id="acPDF" style="margin-bottom:12px">📄 Comprovante de aceite (PDF)</button>`;
    $('#acPDF',el).onclick=()=>pdfAceite(m, r, ass);
    return;
  }
  if(pend){
    const link=aceiteLink(pend.token);
    const msg=`Olá! Segue o link para conferir e assinar: ${pend.titulo}\n${link}`;
    el.innerHTML=caixa(`<b>🔗 Link de assinatura ativo</b><br>Válido até ${esc(dataHoraBR(pend.expira_em))} · ${pend.visto_em?'aberto em '+esc(dataHoraBR(pend.visto_em)):'ainda não aberto'}
      <span style="display:block;word-break:break-all;font-size:13px;color:var(--mut);margin-top:6px">${esc(link)}</span>`)
      + `<div class="stack" style="margin-bottom:12px"><a class="btn pri" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">💬 Enviar no WhatsApp</a>
        <button class="btn ghost" id="acCopy">📋 Copiar link</button>
        <button class="btn ghost" id="acCancel">✖ Cancelar este link</button></div>`;
    $('#acCopy',el).onclick=()=>copiarTexto(link,'Link copiado ✔');
    $('#acCancel',el).onclick=async()=>{ if(!confirm('Cancelar este link? Quem tiver o endereço não consegue mais assinar.')) return;
      try{ await Cloud.aceiteCancelar(pend.token); toast('Link cancelado'); }catch(e){ toast('Não foi possível cancelar agora'); } blocoAceite(m,r,el); };
    return;
  }
  el.innerHTML=`<button class="btn ghost" id="acNovo" style="margin-bottom:12px">🔗 Gerar link para o comprador assinar</button>`;
  $('#acNovo',el).onclick=()=>formAceite(m, r);
}
function tokenAleatorio(){ const b=new Uint8Array(30); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
function formAceite(m, r){
  if(!souAdmin()) return;
  const pdfs=(m.arquivos||[]).filter(x=>x.revisaoId===r.id && /pdf/.test(x.tipo||''));
  const titulo=('Proposta de venda — '+(itensVenda(r)[0]||m.nome)).slice(0,160);
  const body=abrir('Link para o comprador assinar', `
    <form id="fAc" autocomplete="off" novalidate>
      <label class="f"><span>Título que o comprador vê</span><input class="in" name="titulo" maxlength="160" value="${esc(titulo)}"></label>
      <label class="f"><span>Documento que vai junto</span><select class="in" name="doc">${pdfs.map((x,i)=>`<option value="${i}">${esc(x.nome||x.desc||'PDF '+(i+1))}</option>`).join('')}<option value="">— sem documento —</option></select></label>
      ${pdfs.length?'':`<p class="note">Nenhum PDF anexado a esta venda. Para ele ir junto, anexe antes em <b>📁 Documentos desta venda</b>; ou escreva as condições abaixo.</p>`}
      <label class="f"><span>Condições <em>(aparecem na tela de quem assina)</em></span><textarea class="in" name="termos" rows="6" maxlength="19000" placeholder="Cole aqui as condições da proposta (opcional quando o PDF vai junto)"></textarea></label>
      <label class="f"><span>Frase de aceite</span><input class="in" name="declaracao" maxlength="900" value="Li e aceito as condições acima."></label>
      <label class="f"><span>Validade do link <em>(dias)</em></span><input class="in" name="dias" inputmode="numeric" value="15"></label>
      <button class="btn pri" type="submit">🔗 Gerar link</button>
      <p class="note">Quem abrir o link confere o documento, informa nome e CPF ou CNPJ e assina na tela. É uma assinatura eletrônica simples, sem certificado digital. Ficam guardados nome, documento, assinatura, data, hora e IP.</p>
    </form>`);
  const f=$('#fAc',body);
  f.onsubmit=async(e)=>{
    e.preventDefault();
    const tit=f.titulo.value.trim(); if(tit.length<3){ toast('Informe o título'); f.titulo.focus(); return; }
    const dias=Math.min(60, Math.max(1, parseInt(f.dias.value,10)||15));
    const arq=f.doc.value===''?null:pdfs[+f.doc.value];
    if(!arq && !f.termos.value.trim()){ toast('Anexe um PDF à venda ou escreva as condições'); f.termos.focus(); return; }
    const btn=f.querySelector('button[type=submit]'); btn.disabled=true; btn.textContent='Gerando…';
    try{
      let doc_b64=null;
      if(arq){ const blob=await resolveBlob(arq.ref);
        if(!blob || typeof blob==='string') throw new Error('Não foi possível ler o PDF (sem internet?).');
        if(blob.size>3*1024*1024) throw new Error('O PDF passa de 3 MB. Use um arquivo menor.');
        doc_b64=String(await blobToDataURL(blob)).split(',')[1]||null; }
      const pag=[r.forma, r.prazo].filter(Boolean).join(' · ');
      await Cloud.aceiteCriar({ token:tokenAleatorio(), revisao_id:r.id, maquina_id:m.id, titulo:tit, emitente:(Cloud.nomeUsuario&&Cloud.nomeUsuario())||'',
        resumo:{itens:itensVenda(r), valor:Number(r.valor)||0, pagamento:pag, equipamento:m.nome, comprador:r.comprador||''},
        termos:f.termos.value.trim(), declaracao:f.declaracao.value.trim()||'Li e aceito as condições acima.',
        doc_nome:arq?(arq.nome||'documento.pdf'):null, doc_tipo:arq?'application/pdf':null, doc_b64, expira_em:new Date(Date.now()+dias*864e5).toISOString() });
      toast('Link gerado ✔'); detalheVenda(m, r);
    }catch(err){ btn.disabled=false; btn.textContent='🔗 Gerar link'; alert('Não foi possível gerar o link: '+((err&&err.message)||err)); }
  };
}
async function montarPDFAceite(m, r, a, opts){
  const P=pdfPaleta((opts&&opts.estilo)||pdfEstilo());
  const jsPDF=await ensurePDF();
  const [logo, sig]=await Promise.all([imgData('icons/icon-192.png',192,'image/png'), imgData(a.assinatura,900,'image/png')]);
  const novo=()=>new jsPDF({unit:'mm', format:'a4', compress:true});
  let doc=null;
  for(const k of [1.08, 1, 0.92, 0.85, 0.78, 0.72]){ const d=desenharAceite(novo(), m, r, a, {logo, sig}, P, k); if(d.getNumberOfPages()===1){ doc=d; break; } }
  if(!doc) doc=desenharAceite(novo(), m, r, a, {logo, sig}, P, 0.72);
  return doc.output('blob');
}
function desenharAceite(doc, m, r, a, img, P, k){
  const W=210, H=297, M=10, CW=W-2*M;
  const fs=(n)=>n*k, T=(s)=>pdfTxt(s||'-');
  const mg={left:M, right:M, top:12, bottom:13}, fimPag=H-mg.bottom;
  const base={fontSize:fs(8.5), cellPadding:1.3*k, lineColor:P.LIN, lineWidth:0.2, textColor:P.TXT, valign:'middle', overflow:'linebreak'};
  const cab={...P.CAB, fontSize:fs(8.5)}, rot={fontStyle:'bold', fillColor:P.ROT, cellWidth:36*k};
  const res=a.resumo||{}, itens=(Array.isArray(res.itens)?res.itens:[]).filter(Boolean);
  const quando=dataHoraBR(a.assinado_em);
  let y=pdfCabecalho(doc, P, k, {M, logo:img.logo, sub:'Vendas de produtos e máquinas - Aceite por link', titulo:'COMPROVANTE DE ACEITE', destaque:quando.slice(0,10)});
  const linhas=[['Documento',T(a.titulo)], ['Emitido por',T(a.emitente)], ['Assinado por',T(a.assinante_nome)], ['CPF / CNPJ',T(fmtDoc(a.assinante_doc))], ['Data e hora',T(quando)]];
  if(res.valor!=null && res.valor!=='') linhas.push(['Valor', pdfTxt(brl(res.valor)).replace(/ /g,' ')]);
  if(res.pagamento) linhas.push(['Pagamento',T(res.pagamento)]);
  doc.autoTable({startY:y, margin:mg, theme:'grid', body:linhas, styles:base, columnStyles:{0:rot}});
  y=doc.lastAutoTable.finalY+3*k;
  if(itens.length){ doc.autoTable({startY:y, margin:mg, theme:'grid', rowPageBreak:'avoid', head:[['ITENS']], body:itens.map(t=>[pdfTxt(t)]), styles:base, headStyles:cab}); y=doc.lastAutoTable.finalY+3*k; }
  if(String(a.termos||'').trim()){ doc.autoTable({startY:y, margin:mg, theme:'grid', head:[['CONDIÇÕES ACEITAS']], body:[[pdfTxt(a.termos)]], styles:{...base, valign:'top'}, headStyles:cab}); y=doc.lastAutoTable.finalY+3*k; }
  // declaração e assinatura
  const bw=92*k, bh=30*k;
  doc.setFont('helvetica','bold'); doc.setFontSize(fs(9));
  const decl=doc.splitTextToSize(pdfTxt('"'+(a.declaracao||'Li e aceito as condições acima.')+'"'), CW);
  const altDecl=decl.length*fs(9)*0.3528*1.25;
  if(y+altDecl+bh+12*k>fimPag){ doc.addPage(); y=mg.top; }
  doc.setTextColor(...P.TXT); doc.text(decl, M, y+3.2*k, {lineHeightFactor:1.25}); y+=altDecl+3*k;
  doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2); doc.rect(M, y, bw, bh, 'S');
  if(img.sig){ const q=Math.min((bw-2)/img.sig.w, (bh-2)/img.sig.h), w=img.sig.w*q, h=img.sig.h*q; doc.addImage(img.sig.data,'PNG',M+(bw-w)/2,y+(bh-h)/2,w,h); }
  doc.setFont('helvetica','bold'); doc.setFontSize(fs(9)); doc.setTextColor(...P.TXT); doc.text(T(a.assinante_nome), M+bw+5, y+8*k, {maxWidth:CW-bw-5});
  doc.setFont('helvetica','normal'); doc.setFontSize(fs(8.5)); doc.setTextColor(...P.GR);
  doc.text(pdfTxt(fmtDoc(a.assinante_doc)), M+bw+5, y+14*k);
  doc.text(pdfTxt('Assinado na tela em '+quando), M+bw+5, y+19.5*k);
  y+=bh+4*k;
  // registro
  const ev=['Assinatura eletrônica simples, feita na tela pelo link enviado por '+(a.emitente||'quem emitiu')+'. Não usa certificado digital.'];
  if(a.assinante_ip) ev.push('Endereço de internet (IP): '+a.assinante_ip);
  if(a.assinante_ua) ev.push('Aparelho e navegador: '+a.assinante_ua);
  ev.push('Link: '+String(a.token||'').slice(0,10)+'... criado em '+dataHoraBR(a.criado_em)+(a.visto_em?', aberto em '+dataHoraBR(a.visto_em):''));
  if(a.doc_nome) ev.push('Documento anexo: '+a.doc_nome+(a.doc_sha256?' (SHA-256 '+a.doc_sha256+')':''));
  doc.autoTable({startY:y, margin:mg, theme:'grid', rowPageBreak:'avoid', head:[['REGISTRO DA ASSINATURA']], body:[[pdfTxt(ev.join('\n'))]], styles:{...base, fontSize:fs(7.8), valign:'top'}, headStyles:cab});
  const n=doc.getNumberOfPages();
  for(let i=1;i<=n;i++){ doc.setPage(i); doc.setFont('helvetica','normal'); doc.setFontSize(7); doc.setTextColor(...P.GR);
    doc.text(pdfTxt(`BM Sistemas - Comprovante de aceite - ${m.nome}`), M, H-6); if(n>1) doc.text(`${i}/${n}`, W-M, H-6, {align:'right'}); }
  return doc;
}
async function pdfAceite(m, r, a){
  toast('Gerando PDF…',4000);
  const estilo=pdfEstilo();
  let blob; try{ blob=await montarPDFAceite(m, r, a, {estilo}); }catch(e){ alert('Não foi possível gerar o PDF: '+(e.message||e)); return; }
  const nome=`Aceite-${String(a.assinado_em||'').slice(0,10)}-${String(a.assinante_nome||'comprador').replace(/[^\w-]+/g,'-')}.pdf`;
  const file=new File([blob],nome,{type:'application/pdf'}), url=URL.createObjectURL(blob); $('#toast').hidden=true;
  const body=abrir('Comprovante de aceite', `
    ${pdfEstiloHTML(estilo)}
    <div class="block pdf-ok"><b>📄 ${esc(nome)}</b><br><small>${(blob.size/1024).toFixed(0)} KB · A4 · ${estilo==='branco'?'fundo branco':'colorido'} · pronto para imprimir ou enviar</small></div>
    <div class="stack">
      <button class="btn pri" id="pShare">📤 Compartilhar PDF (WhatsApp, e-mail…)</button>
      <a class="btn dark" id="pDown" href="${url}" download="${esc(nome)}">⬇️ Baixar PDF</a>
      <a class="btn ghost" id="pOpen" href="${url}" target="_blank" rel="noopener">🖨️ Abrir para imprimir</a>
      <button class="btn ghost" id="pVoltar">Voltar</button>
    </div>`);
  pdfEstiloLigar(body, ()=>pdfAceite(m, r, a));
  $('#pVoltar',body).onclick=()=>detalheVenda(m, r);
  if(!(navigator.canShare && navigator.canShare({files:[file]}))) $('#pShare',body).hidden=true;
  $('#pShare',body).onclick=async()=>{ try{ await navigator.share({files:[file], title:'Comprovante de aceite'}); }catch(e){ if(e.name!=='AbortError') toast('Não foi possível compartilhar'); } };
}

/* ---------- modal ---------- */
function abrir(titulo, html){
  $('#modalTitle').textContent=titulo; $('#modalBody').innerHTML=html; $('#modal').hidden=false;
  $('#modalBody').scrollTop=0; document.body.style.overflow='hidden';
  return $('#modalBody');
}
function fechar(){ $('#modal').hidden=true; document.body.style.overflow=''; $('#modalBody').innerHTML=''; }
$('#modal').addEventListener('click',e=>{ if(e.target.id==='modal'||e.target.closest('[data-close]')) fechar(); });
function verFoto(src){ $('#viewerImg').src=src; $('#viewer').hidden=false; }
$('#viewer').addEventListener('click',()=>{ $('#viewer').hidden=true; $('#viewerImg').src=''; });

/* ---------- photo picker ---------- */
function photoPicker(container, {multi, initial=[], label}){
  let fotos=[...initial];
  const render=()=>{
    container.innerHTML = fotos.map((b,i)=>`<div class="ph"><img ${imgAttr(b)} alt=""><button type="button" data-rm="${i}" aria-label="Remover">✕</button></div>`).join('')
      + ((multi||!fotos.length)?`<label class="pick-btn"><b>📷</b>${esc(label)}<input type="file" accept="image/*" capture="environment" ${multi?'multiple':''}></label>`
        + `<label class="pick-btn"><b>🖼️</b>Galeria<input type="file" accept="image/*" ${multi?'multiple':''}></label>`:'');
    container.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ fotos.splice(+b.dataset.rm,1); render(); });
    container.querySelectorAll('input[type=file]').forEach(inp=>inp.onchange=async()=>{
      const files=[...inp.files]; if(!files.length) return;
      toast('Processando foto…',1500);
      for(const f of files){ let b=await compress(f);
        if(b===f){ try{ b=(await prepararArquivo(f)).blob; }catch(err){ alert(err.message||String(err)); continue; } }
        if(multi) fotos.push(b); else fotos=[b]; }
      render();
    });
  };
  render();
  return { get:()=>fotos };
}

/* ---------- formulário revisão ---------- */
function formRevisao(m, r){
  if(!podeLancar()) return;
  const ed = !!r; r = r || {};
  const body = abrir(ed?'Editar revisão':'Nova revisão — '+m.nome, `
    <form id="fRev" autocomplete="off">
      ${cadeadoFechado()?avisoCadeadoHTML('bCadRev'):''}
      <label class="f"><span>Tipo de lançamento</span><select class="in" name="natureza"><option value="">Revisão / serviço</option><option value="compra"${r.natureza==='compra'?' selected':''}>Compra de peça</option></select></label>
      <label class="f"><span>Data</span><input class="in" type="date" name="data" required value="${esc(r.data||hoje())}"></label>
      <label class="f"><span>${medidorNome(m)} <em>(${unidade(m)==='h'?'horas':'km'})</em></span><input class="in" name="leitura" inputmode="decimal" placeholder="Ex.: ${unidade(m)==='h'?'12.540':'185.300'}" value="${r.leitura!=null?esc(String(r.leitura).replace('.',',')):''}"></label>
      <div class="f"><label class="f" style="margin-bottom:6px"><span>Foto do ${medidorNome(m).toLowerCase()}</span></label><div class="photo-pick" id="pMed"></div></div><br>
      <div class="f"><label class="f" style="margin-bottom:6px"><span>Fotos da máquina</span></label><div class="photo-pick" id="pMaq"></div></div><br>
      ${docsCampoHTML()}
      <label class="f"><span>Mecânico</span><input class="in" name="mecanico" list="dlMec" placeholder="Nome do mecânico" value="${esc(r.mecanico||'')}"><datalist id="dlMec"></datalist></label>
      <label class="f"><span>Fornecedor / loja <em>(opcional)</em></span><input class="in" name="fornecedor" placeholder="Onde foi comprado ou feito" value="${esc(r.fornecedor||'')}"></label>
      ${cadeadoFechado()?'':(!souAdmin()?`<p class="note">O custo é lançado pelo administrador.</p>`:`<label class="f"><span>Custo total (R$)</span><input class="in" name="custo" inputmode="decimal" placeholder="0,00" value="${r.custo?esc(Number(r.custo).toFixed(2).replace('.',',')):''}"></label>`)}
      <label class="f"><span>O que foi trocado / serviços <em>(um por linha)</em></span><textarea class="in" name="trocado" rows="4" placeholder="Ex.: Óleo do motor&#10;Filtro de óleo">${esc(r.trocado||'')}</textarea>
        <div class="chips">${PECAS.map(p=>`<button type="button" class="chip" data-p="${esc(p)}">＋ ${esc(p)}</button>`).join('')}</div></label>
      <label class="f"><span>Observações</span><textarea class="in" name="obs" rows="3" placeholder="Algo a mais? Próxima revisão, defeitos…">${esc(r.observacoes||'')}</textarea></label>
      ${privadoCampoHTML(r)}
      <button class="btn pri" type="submit">💾 Salvar revisão</button>
    </form>`);
  const pMed = photoPicker($('#pMed',body),{multi:false, initial:r.fotoMedidor?[r.fotoMedidor]:[], label:'Câmera'});
  const pMaq = photoPicker($('#pMaq',body),{multi:true, initial:r.fotosMaquina||[], label:'Câmera'});
  fillMecanicos($('#dlMec',body));
  if($('#bCadRev',body)) $('#bCadRev',body).onclick=()=>formDesbloquearValores(null, ()=>formRevisao(m, ed?r:undefined));
  const ta=body.querySelector('[name=trocado]');
  body.querySelectorAll('.chip').forEach(c=>c.onclick=()=>{ const v=ta.value.replace(/\s+$/,''); ta.value=(v?v+'\n':'')+c.dataset.p; });
  $('#fRev',body).onsubmit=async(e)=>{
    e.preventDefault(); const f=e.target;
    if(!docsCampoOk(f)) return;
    const obj = { ...r, id:r.id||uid(), maquinaId:m.id, data:f.data.value||hoje(), leitura:parseLeitura(f.leitura.value),
      fotoMedidor:pMed.get()[0]||null, fotosMaquina:pMaq.get(), mecanico:f.mecanico.value.trim(), custo:f.custo?parseValor(f.custo.value):null,
      natureza:f.natureza.value, fornecedor:f.fornecedor.value.trim(),
      trocado:f.trocado.value.trim(), observacoes:f.obs.value.trim(), criadoEm:r.criadoEm||Date.now(), atualizadoEm:Date.now() };
    privadoLer(f,obj);
    if(ed && pagAssinado(r) && ((Number(obj.custo)||0)!==(Number(r.custo)||0) || ['data','leitura','mecanico','fornecedor','natureza','trocado','observacoes'].some(k=>String(obj[k]??'')!==String(r[k]??'')))){
      if(!confirm('Este lançamento tem a sua assinatura digital. Ao salvar a alteração nos dados ela sai, e é preciso assinar de novo. Continuar?')) return;
      for(const k of ASS_PAG_CAMPOS) delete obj[k];
    }
    let nDoc=0;
    try{ const depois=await trocaPrivado(m,obj,ehPrivado(r)); await saveRecord('revisoes',obj); if(depois) await depois(); nDoc=await anexarAoRegistro(m,obj,f); }catch(err){ alert('Erro ao salvar: '+err); return; }
    fechar(); toast((ed?'Revisão atualizada ✔':'Revisão salva ✔')+(nDoc?` · ${nDoc} documento${nDoc>1?'s':''} anexado${nDoc>1?'s':''}`:'')); await refresh();
  };
}

/* ---------- detalhe ---------- */
function resumoTexto(m,r){
  if(isVenda(r)){
    const pag=[r.forma, r.prazo].filter(Boolean).join(' · ');
    const l=[`💰 *Venda — ${m.nome}*`, `📅 Data: ${dataBR(r.data)}`, `📌 Situação: ${SIT_VENDA[sitVenda(r)]}`, ...(r.comprador?[`🤝 Comprador: ${r.comprador}`]:[]), `💵 Valor: ${brl(r.valor)}`, ...(pag?[`💳 Pagamento: ${pag}`]:[])];
    if(itensVenda(r).length) l.push('', '*Vendido:*', ...itensVenda(r).map(x=>'• '+x));
    if(r.observacoes) l.push('', '*Obs.:* '+r.observacoes);
    return l.join('\n');
  }
  const compra=r.natureza==='compra';
  const l=[compra?`🛒 *Compra — ${m.nome}*`:`🔧 *Revisão — ${m.nome}*`, m.tipo?`${m.tipo}`:'', `📅 Data: ${dataBR(r.data)}`,
    ...(compra&&r.leitura==null?[]:[`⏱️ ${medidorNome(m)}: ${r.leitura!=null?num(r.leitura)+' '+unidade(m):'—'}`]),
    ...(compra&&!r.mecanico?[]:[`👨‍🔧 Mecânico: ${r.mecanico||'—'}`]), ...(r.fornecedor?[`🏪 Fornecedor: ${r.fornecedor}`]:[]), `💰 Custo: ${brlVis(r.custo)}`];
  if(r.trocado) l.push('', compra?'*Comprado / serviços:*':'*Trocado / serviços:*', ...r.trocado.split('\n').filter(Boolean).map(x=>'• '+x));
  if(r.observacoes) l.push('', '*Obs.:* '+r.observacoes);
  return l.filter(x=>x!=='' || true).join('\n').replace(/\n{3,}/g,'\n\n');
}
async function detalhe(m,r){
  if(!r) return; r=recVis(r);
  const carimbo=pagAssinado(r) ? await carimboPagador(r) : null;
  const podeAssinar=souAdmin() && !pagAssinado(r) && !!(window.Cloud&&Cloud.isEnabled&&Cloud.isEnabled());
  const fotos=[...(r.fotoMedidor?[{b:r.fotoMedidor,c:medidorNome(m)}]:[]), ...(r.fotosMaquina||[]).map((b,i)=>({b,c:'Máquina '+(i+1)}))];
  const body=abrir(`${m.nome} — ${dataBR(r.data)}`, `
    ${avisoPrivadoHTML(r)}
    ${fotos.length?`<div class="gallery">${fotos.map(f=>`<figure><img ${imgAttr(f.b)} alt="${esc(f.c)}"><figcaption>${esc(f.c)}</figcaption></figure>`).join('')}</div>`:''}
    <dl class="kv">
      <div><dt>Data</dt><dd>${dataBR(r.data)}</dd></div>
      <div><dt>${medidorNome(m)}</dt><dd>${r.leitura!=null?num(r.leitura)+' '+unidade(m):'—'}</dd></div>
      ${r.natureza==='compra'&&!r.mecanico?'':`<div><dt>Mecânico</dt><dd>${esc(r.mecanico||'—')}</dd></div>`}
      ${r.fornecedor?`<div><dt>Fornecedor</dt><dd>${esc(r.fornecedor)}</dd></div>`:''}
      <div><dt>Custo</dt><dd>${brlVis(r.custo)}</dd></div>
    </dl>
    <div class="block"><small>${r.natureza==='compra'?'O que foi comprado / serviços':'O que foi trocado / serviços'}</small>${esc(r.trocado||'—')}</div>
    ${r.observacoes?`<div class="block"><small>Observações</small>${esc(r.observacoes)}</div>`:''}
    ${carimbo?`<div class="sigs"><div><img ${imgAttr(carimbo)} alt=""><span>${esc(r.assinaturaPagNome||'Administrador')}</span><small>Administrador · assinado digitalmente (${ASS_PAG_CURTO[r.assinaturaPagTipo]})</small></div></div>`:''}
    <div class="stack">
      ${podeAssinar?`<button class="btn pri" id="bAssReg">🔐 Assinar com PIN</button>`:''}
      <button class="btn ${podeAssinar?'ghost':'pri'}" id="bPDFReg">📄 Gerar PDF</button>
      <button class="btn dark" id="bShare">📤 Compartilhar</button>
      <button class="btn ghost" id="bDocsRev">📁 Documentos ${r.natureza==='compra'?'desta compra':'desta revisão'}${nDocsDe(m,r)?` (${nDocsDe(m,r)})`:''}</button>
      <div class="btn-row"><button class="btn ghost" id="bEdit">✎ Editar</button><button class="btn danger" id="bDel">🗑️ Excluir</button></div>
    </div>`);
  body.querySelectorAll('.gallery img').forEach(i=>i.onclick=()=>verFoto(i.src));
  $('#bDocsRev',body).onclick=()=>listaArquivos(m, r);
  $('#bPDFReg',body).onclick=()=>pdfRegistro(m,r);
  if($('#bAssReg',body)) $('#bAssReg',body).onclick=()=>formAssinarAdm(m,r);
  if(!podeLancar()) body.querySelector('#bEdit')?.closest('.btn-row')?.remove();
  else $('#bEdit',body).onclick=()=>formRevisao(m,r);
  if(!souAdmin()) body.querySelector('#bDel')?.remove();
  if(souAdmin()) $('#bDel',body).onclick=async()=>{ if(!confirm('Excluir esta revisão? Isso não pode ser desfeito.')) return; await deleteRecord('revisoes',r.id); fechar(); toast('Revisão excluída'); refresh(); };
  $('#bShare',body).onclick=()=>compartilhar(m,r);
}
async function compartilhar(m,r){
  const text=resumoTexto(m,r);
  const tit=(isVenda(r)?'Venda ':'Revisão ')+m.nome;
  const blobs=(await Promise.all([r.fotoMedidor,...(r.fotosMaquina||[])].filter(Boolean).map(resolveBlob))).filter(b=>b && typeof b!=='string');
  const files=blobs.map((b,i)=>new File([b],`${m.id}-${r.data}-${i+1}.jpg`,{type:'image/jpeg'}));
  try{
    if(files.length && navigator.canShare && navigator.canShare({files})){ await navigator.share({files, text, title:tit}); return; }
    if(navigator.share){ await navigator.share({text, title:tit}); return; }
  }catch(e){ if(e && e.name==='AbortError') return; }
  const body=abrir('Compartilhar', `
    <div class="block" id="txt">${esc(text)}</div>
    <div class="stack">
      <a class="btn pri" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">💬 Enviar no WhatsApp</a>
      <button class="btn ghost" id="bCopy">📋 Copiar texto</button>
      <p class="note">Neste navegador as fotos não podem ser anexadas automaticamente. Envie o texto e anexe as fotos pela galeria, se precisar.</p>
    </div>`);
  $('#bCopy',body).onclick=async()=>{ try{ await navigator.clipboard.writeText(text); toast('Texto copiado ✔'); }catch(e){ const t=document.createElement('textarea'); t.value=text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast('Texto copiado ✔'); } };
}

/* ---------- Ordem de Serviço ---------- */
function fillMecanicos(dl){
  getAll('revisoes').then(all=>{ const s=[...new Set(all.map(x=>x.mecanico).filter(Boolean))]; dl.innerHTML=s.map(x=>`<option value="${esc(x)}">`).join(''); });
}
function sigPad(wrap, initial){
  wrap.innerHTML=`<canvas class="sig"></canvas><div class="sig-bar"><span>✍️ Assine com o dedo</span><button type="button" class="lnk">Limpar</button></div>`;
  const cv=wrap.querySelector('canvas'), ctx=cv.getContext('2d');
  let dirty=false, cur=initial||null, drawing=false, last=null, W=0, H=0;
  function base(){ ctx.setTransform(1,0,0,1,0,0); ctx.fillStyle='#fff'; ctx.fillRect(0,0,cv.width,cv.height);
    const dpr=W?cv.width/W:1; ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.lineWidth=2.6; ctx.lineCap='round'; ctx.lineJoin='round'; ctx.strokeStyle='#0b1f4d'; }
  function size(){ const r=cv.getBoundingClientRect(); if(!r.width) return; W=r.width; H=r.height; const dpr=Math.min(3,window.devicePixelRatio||1);
    cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr); base();
    if(cur){ resolveBlob(cur).then(b=>{ if(!b) return; const im=new Image(); im.onload=()=>{ ctx.drawImage(im,0,0,W,H); }; im.src=blobUrl(b); }); } }
  requestAnimationFrame(size);
  const pt=(e)=>{ const r=cv.getBoundingClientRect(); return {x:e.clientX-r.left, y:e.clientY-r.top}; };
  cv.addEventListener('pointerdown',e=>{ e.preventDefault(); if(!W) size(); drawing=true; last=pt(e); try{cv.setPointerCapture(e.pointerId);}catch(_){}
    ctx.beginPath(); ctx.arc(last.x,last.y,1.2,0,Math.PI*2); ctx.fillStyle='#0b1f4d'; ctx.fill(); dirty=true; });
  cv.addEventListener('pointermove',e=>{ if(!drawing) return; e.preventDefault(); const p=pt(e);
    ctx.beginPath(); ctx.moveTo(last.x,last.y); ctx.lineTo(p.x,p.y); ctx.stroke(); last=p; dirty=true; });
  const up=()=>{ drawing=false; };
  cv.addEventListener('pointerup',up); cv.addEventListener('pointercancel',up); cv.addEventListener('pointerleave',up);
  wrap.querySelector('.lnk').onclick=()=>{ cur=null; dirty=false; base(); };
  return {
    vazio:()=>!dirty && !cur,
    get:()=> new Promise(res=>{ if(!dirty) return res(cur); cv.toBlob(b=>res(b),'image/png'); }),
  };
}
async function proximoNumeroOS(reserve){ const lv=(await getOne('meta','osSeq'))?.v||0; return (reserve && window.Cloud && Cloud.isEnabled()) ? await Cloud.nextOsNumero(lv) : lv+1; }

async function formOS(m, r){
  if(r && !podeLancar()){ toast('Só o administrador altera uma OS já lançada'); return; }
  if(r && r.aprovadoEm && !souAdmin()){ toast('OS finalizada: só o administrador altera'); return; }
  const ed=!!r; r=r||{};
  const tpl = CHECKLISTS[m.categoria] || CHECKLISTS.outro;
  let check = r.checklist ? r.checklist.map(c=>({...c})) : tpl.map(item=>({item, st:'', obs:''}));
  let pecas = r.pecas ? r.pecas.map(p=>({...p})) : [];
  const numPrev = ed ? r.numero : await proximoNumeroOS();
  const regs = await revsOf(m.id); const leitAtual = leituraAtual(m, regs);
  const veic = isVeic(m);
  const body = abrir(ed?`Editar OS ${pad4(r.numero)}`:`Nova OS — ${m.nome}`, `
    <form id="fOS" autocomplete="off" novalidate>
      ${cadeadoFechado()?avisoCadeadoHTML('bCadOS'):''}
      <div class="os-head"><img ${imgAttr(m.foto)} alt=""><div><small>Ordem de Serviço</small><b>Nº ${pad4(numPrev)}</b><span>${esc(m.nome)} · ${esc(m.tipo||'')}</span>
        <span>${m.ano?'Ano '+esc(m.ano)+' · ':''}${veic?(m.placa?'Placa '+esc(m.placa)+' · ':'')+(m.chassi?'Chassi '+esc(m.chassi):''):(m.serie?'Série '+esc(m.serie):'')}</span></div></div>
      <div class="grid2">
        <label class="f"><span>Entrada</span><input class="in" type="datetime-local" name="entrada" value="${esc(r.entrada||agoraLocal())}" required></label>
        <label class="f"><span>Saída <em>(ao concluir)</em></span><input class="in" type="datetime-local" name="saida" value="${esc(r.saida||'')}"></label>
      </div>
      <label class="f"><span>${medidorNome(m)} na entrada <em>(${unidade(m)==='h'?'horas':'km'})</em></span><input class="in" name="leitura" inputmode="decimal" placeholder="${leitAtual!=null?'Último: '+num(leitAtual):'Ex.: '+(unidade(m)==='h'?'12.540':'185.300')}" value="${r.leitura!=null?esc(fmtNum(r.leitura)):''}"></label>
      <label class="f"><span>Solicitante</span><input class="in" name="solicitante" placeholder="Quem pediu o serviço" value="${esc(r.solicitante||'')}"></label>
      <label class="f"><span>Mecânico responsável <em class="req">* obrigatório</em></span><input class="in" name="mecanico" list="dlMec2" required placeholder="Nome do mecânico" value="${esc(r.mecanico||'')}"><datalist id="dlMec2"></datalist></label>
      <label class="f"><span>Serviço solicitado / defeito relatado</span><textarea class="in" name="servicoSolicitado" rows="2" placeholder="Ex.: revisão das 500 h, vazamento no cilindro…">${esc(r.servicoSolicitado||'')}</textarea></label>

      <h3 class="sec">Checklist de inspeção</h3>
      <div class="ck-tools"><button type="button" class="chip" id="ckAllOk">✔ Marcar restantes como OK</button><span id="ckCount"></span></div>
      <div id="ckList"></div>
      <div class="ck-add"><input class="in" id="ckNovo" placeholder="Adicionar item ao checklist"><button type="button" class="btn ghost" id="ckAddBtn">＋</button></div>

      <h3 class="sec">Peças e serviços</h3>
      <div id="pcList"></div>
      <button type="button" class="btn ghost mt8" id="pcAdd">＋ Adicionar peça / serviço</button>
      <div class="chips">${PECAS.map(p=>`<button type="button" class="chip" data-p="${esc(p)}">＋ ${esc(p)}</button>`).join('')}</div>
      <datalist id="dlPecas">${PECAS.map(p=>`<option value="${esc(p)}">`).join('')}</datalist>
      <div class="grid2 mt8">
        <label class="f"><span>Mão de obra (R$)</span><input class="in" name="maoObra" inputmode="decimal" placeholder="0,00" value="${r.maoObra?esc(Number(r.maoObra).toFixed(2).replace('.',',')):''}"></label>
        <div class="totbox"><small>Peças: <b id="tPec">R$ 0,00</b></small><small>Total geral</small><b id="tGeral">R$ 0,00</b></div>
      </div>
      <label class="f"><span>Serviço executado</span><textarea class="in" name="servicoExecutado" rows="3" placeholder="O que foi feito">${esc(r.servicoExecutado||'')}</textarea></label>
      <label class="f"><span>Observações</span><textarea class="in" name="obs" rows="2" placeholder="Próxima revisão, pendências…">${esc(r.observacoes||'')}</textarea></label>

      <h3 class="sec">Fotos</h3>
      <div class="f"><label class="f" style="margin-bottom:6px"><span>Foto do ${medidorNome(m).toLowerCase()}</span></label><div class="photo-pick" id="pMed"></div></div><br>
      <div class="f"><label class="f" style="margin-bottom:6px"><span>Fotos do equipamento / serviço</span></label><div class="photo-pick" id="pMaq"></div></div>
      ${souAdmin()?`<h3 class="sec">Documentos</h3>${docsCampoHTML()}`:''}

      <h3 class="sec">Assinaturas</h3>
      <label class="f" style="margin-bottom:6px"><span>Assinatura do mecânico</span></label>
      ${r.assinaturaMecTipo==='adm-pin'?`<div class="block"><img ${imgAttr(r.assinaturaMec)} alt="" style="width:100%;max-width:340px;display:block"><small class="mt8">Mecânico confirmado pelo administrador (PIN). Se ele assinar abaixo, a assinatura dele fica no lugar do carimbo.</small></div>`:''}
      <div class="sigwrap" id="sigMec"></div>
      <label class="f mt8"><span>Responsável / cliente</span><input class="in" name="responsavel" placeholder="Nome de quem recebe o equipamento" value="${esc(r.responsavel||'')}"></label>
      <div class="sigwrap" id="sigResp"></div>
      ${privadoCampoHTML(r)}
      <br><button class="btn pri" type="submit">💾 Salvar OS</button>
    </form>`);
  fillMecanicos($('#dlMec2',body));
  const pMed = photoPicker($('#pMed',body),{multi:false, initial:r.fotoMedidor?[r.fotoMedidor]:[], label:'Câmera'});
  const pMaq = photoPicker($('#pMaq',body),{multi:true, initial:r.fotosMaquina||[], label:'Câmera'});
  const temCarimboMec = r.assinaturaMecTipo==='adm-pin';
  const sMec = sigPad($('#sigMec',body), temCarimboMec ? null : r.assinaturaMec);
  const sResp = sigPad($('#sigResp',body), r.assinaturaResp);
  const f=$('#fOS',body);
  if($('#bCadOS',body)) $('#bCadOS',body).onclick=()=>formDesbloquearValores(null, ()=>formOS(m, ed?r:undefined));

  function renderCk(){
    $('#ckList',body).innerHTML = check.map((c,i)=>`<div class="ck ${c.st}" data-i="${i}"><div class="ck-top"><span>${esc(c.item)}</span>
      <div class="seg">${[['ok','OK'],['nok','Não OK'],['na','N/A']].map(([v,t])=>`<button type="button" data-v="${v}" aria-pressed="${c.st===v}">${t}</button>`).join('')}</div></div>
      <input class="in sm" data-obs placeholder="Observação" value="${esc(c.obs||'')}"></div>`).join('');
    $('#ckList',body).querySelectorAll('.ck').forEach(el=>{ const i=+el.dataset.i;
      el.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{ check[i].st = check[i].st===b.dataset.v?'':b.dataset.v; el.className='ck '+check[i].st; el.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-pressed', x.dataset.v===check[i].st)); contarCk(); });
      el.querySelector('[data-obs]').oninput=e=>{ check[i].obs=e.target.value; };
    });
    contarCk();
  }
  function contarCk(){ const c={ok:0,nok:0,na:0,'':0}; check.forEach(x=>c[x.st||'']++);
    $('#ckCount',body).innerHTML=`<b class="g">${c.ok} OK</b> · <b class="r">${c.nok} não OK</b> · ${c.na} N/A · ${c['']} pendentes`; }
  $('#ckAllOk',body).onclick=()=>{ check.forEach(c=>{ if(!c.st) c.st='ok'; }); renderCk(); };
  $('#ckAddBtn',body).onclick=()=>{ const v=$('#ckNovo',body).value.trim(); if(!v) return; check.push({item:v,st:'',obs:''}); $('#ckNovo',body).value=''; renderCk(); };
  renderCk();

  function renderPc(){
    $('#pcList',body).innerHTML = pecas.map((p,i)=>`<div class="pc" data-i="${i}">
      <input class="in" data-k="desc" list="dlPecas" placeholder="Peça ou serviço" value="${esc(p.desc||'')}">
      <div class="pc-row"><label><small>Qtd</small><input class="in" data-k="qtd" inputmode="decimal" value="${esc(fmtNum(p.qtd??1))}"></label>
      <label><small>Valor unit. (R$)</small><input class="in" data-k="unit" inputmode="decimal" placeholder="0,00" value="${p.unit?esc(Number(p.unit).toFixed(2).replace('.',',')):''}"></label>
      <div class="pc-tot"><small>Total</small><b data-tot>${brl((Number(p.qtd)||0)*(Number(p.unit)||0))}</b></div>
      <button type="button" class="pc-rm" aria-label="Remover">✕</button></div></div>`).join('') || `<p class="note">Nenhuma peça lançada.</p>`;
    $('#pcList',body).querySelectorAll('.pc').forEach(el=>{ const i=+el.dataset.i;
      el.querySelectorAll('[data-k]').forEach(inp=>inp.oninput=()=>{ const k=inp.dataset.k; pecas[i][k]= k==='desc'?inp.value : parseBR(inp.value);
        el.querySelector('[data-tot]').textContent=brl((Number(pecas[i].qtd)||0)*(Number(pecas[i].unit)||0)); totais(); });
      el.querySelector('.pc-rm').onclick=()=>{ pecas.splice(i,1); renderPc(); };
    });
    totais();
  }
  function totais(){ const tp=pecas.reduce((s,p)=>s+(Number(p.qtd)||0)*(Number(p.unit)||0),0);
    $('#tPec',body).textContent=brl(tp); $('#tGeral',body).textContent=brl(tp+parseValor(f.maoObra.value)); return tp; }
  f.maoObra.oninput=totais;
  $('#pcAdd',body).onclick=()=>{ pecas.push({desc:'',qtd:1,unit:null}); renderPc(); const l=$('#pcList',body).querySelectorAll('.pc'); l[l.length-1]?.querySelector('input')?.focus(); };
  body.querySelectorAll('.chips .chip[data-p]').forEach(c=>c.onclick=()=>{ pecas.push({desc:c.dataset.p,qtd:1,unit:null}); renderPc(); });
  renderPc();

  f.onsubmit=async(e)=>{
    e.preventDefault();
    if(!f.mecanico.value.trim()){ toast('Preencha o nome do mecânico'); f.mecanico.focus(); f.mecanico.scrollIntoView({block:'center'}); return; }
    // carimbo "confirmado pelo administrador": continua valendo só se ninguém assinou à mão e o nome do mecânico não mudou
    const mecNome=f.mecanico.value.trim();
    const carimboFica = temCarimboMec && sMec.vazio() && mecNome===(r.mecanico||'').trim();
    if(temCarimboMec && sMec.vazio() && !carimboFica && !confirm('O nome do mecânico mudou. A confirmação com PIN será removida desta OS. Continuar?')) return;
    if(sMec.vazio() && !temCarimboMec && !confirm('A OS está sem a assinatura do mecânico. Salvar mesmo assim?')) return;
    if(!docsCampoOk(f)) return;
    const pend=check.filter(c=>!c.st).length;
    if(pend && !confirm(`${pend} itens do checklist estão sem marcação. Salvar mesmo assim?`)) return;
    const tp=totais(), mo=parseValor(f.maoObra.value);
    const numero = ed ? r.numero : await proximoNumeroOS(true);
    const obj={...r, id:r.id||uid(), tipo:'os', numero, maquinaId:m.id,
      entrada:f.entrada.value||agoraLocal(), saida:f.saida.value||'', data:(f.entrada.value||agoraLocal()).slice(0,10),
      leitura:parseLeitura(f.leitura.value), solicitante:f.solicitante.value.trim(), mecanico:f.mecanico.value.trim(), responsavel:f.responsavel.value.trim(),
      servicoSolicitado:f.servicoSolicitado.value.trim(), servicoExecutado:f.servicoExecutado.value.trim(), observacoes:f.obs.value.trim(),
      checklist:check, pecas:pecas.filter(p=>p.desc||p.unit), maoObra:mo, totalPecas:tp, custo:tp+mo,
      trocado:pecas.map(p=>p.desc).filter(Boolean).join('\n'),
      fotoMedidor:pMed.get()[0]||null, fotosMaquina:pMaq.get(),
      assinaturaMec: carimboFica ? r.assinaturaMec : await sMec.get(), assinaturaResp:await sResp.get(),
      criadoEm:r.criadoEm||Date.now(), atualizadoEm:Date.now()};
    if(temCarimboMec && !carimboFica) for(const k of ['assinaturaMecTipo','assinaturaMecCodigo','assinaturaMecEm','assinaturaMecPor']) delete obj[k];
    privadoLer(f,obj);
    try{ const depois=await trocaPrivado(m,obj,ehPrivado(r)); await saveRecord('revisoes',obj); if(depois) await depois(); if(!ed){ await put('meta',{k:'osSeq',v:numero}); if(window.Cloud) await Cloud.enqueue('meta','osSeq','put',Date.now()); } await anexarAoRegistro(m,obj,f); }catch(err){ alert('Erro ao salvar: '+err); return; }
    toast(ed?`OS ${pad4(numero)} atualizada ✔`:(souAdmin()?`OS ${pad4(numero)} salva ✔`:`OS ${pad4(numero)} enviada para aprovação ✔`),3500);
    await refresh(); detalheOS(m,obj);
  };
}

function detalheOS(m,r){
  r=recVis(r);
  const fotos=[...(r.fotoMedidor?[{b:r.fotoMedidor,c:medidorNome(m)}]:[]), ...(r.fotosMaquina||[]).map((b,i)=>({b,c:'Foto '+(i+1)}))];
  const c={ok:0,nok:0,na:0}; (r.checklist||[]).forEach(x=>{ if(c[x.st]!=null) c[x.st]++; });
  const noks=(r.checklist||[]).filter(x=>x.st==='nok');
  const body=abrir(`OS ${pad4(r.numero)} — ${m.nome}`, `
    ${avisoPrivadoHTML(r)}
    <div class="os-status ${r.aprovadoEm?'ok':'prox'}">${r.aprovadoEm?`✔ Finalizada — aprovada em ${dtBR(r.aprovadoEm)}`:'⏳ Aguardando aprovação do administrador'}</div>
    <dl class="kv">
      <div><dt>Entrada</dt><dd>${dtBR(r.entrada)}</dd></div>
      <div><dt>Saída</dt><dd>${dtBR(r.saida)}</dd></div>
      <div><dt>${medidorNome(m)}</dt><dd>${r.leitura!=null?num(r.leitura)+' '+unidade(m):'—'}</dd></div>
      <div><dt>Solicitante</dt><dd>${esc(r.solicitante||'—')}</dd></div>
      <div><dt>Mecânico</dt><dd>${esc(r.mecanico||'—')}</dd></div>
      <div><dt>Responsável</dt><dd>${esc(r.responsavel||'—')}</dd></div>
    </dl>
    ${r.servicoSolicitado?`<div class="block"><small>Serviço solicitado</small>${esc(r.servicoSolicitado)}</div>`:''}
    <div class="block"><small>Checklist</small><b class="g">${c.ok} OK</b> · <b class="r">${c.nok} não OK</b> · ${c.na} N/A${noks.length?'\n'+noks.map(x=>'✖ '+x.item+(x.obs?' — '+x.obs:'')).join('\n'):''}</div>
    ${(r.pecas||[]).length?`<div class="block"><small>Peças e serviços</small><table class="tb">${r.pecas.map(p=>`<tr><td>${esc(p.desc)}</td><td>${num(p.qtd)}×</td><td>${brlVis((Number(p.qtd)||0)*(Number(p.unit)||0))}</td></tr>`).join('')}</table></div>`:''}
    <dl class="kv"><div><dt>Peças</dt><dd>${brlVis(r.totalPecas)}</dd></div><div><dt>Mão de obra</dt><dd>${brlVis(r.maoObra)}</dd></div><div><dt><b>Total geral</b></dt><dd>${brlVis(r.custo)}</dd></div></dl>
    ${r.servicoExecutado?`<div class="block"><small>Serviço executado</small>${esc(r.servicoExecutado)}</div>`:''}
    ${r.observacoes?`<div class="block"><small>Observações</small>${esc(r.observacoes)}</div>`:''}
    ${fotos.length?`<div class="gallery">${fotos.map(f=>`<figure><img ${imgAttr(f.b)} alt="${esc(f.c)}"><figcaption>${esc(f.c)}</figcaption></figure>`).join('')}</div>`:''}
    ${r.temNotas || (r.notasFiscais && r.notasFiscais.length)? (valoresLiberados() && r.notasFiscais && r.notasFiscais.length
      ? `<div class="gallery">${r.notasFiscais.map((b,i)=>`<figure><img ${imgAttr(b)} alt="NF ${i+1}"><figcaption>Nota fiscal ${i+1}</figcaption></figure>`).join('')}</div>`
      : `<div class="nf-lock">🔒 Nota fiscal (documento protegido — só com PIN do administrador)</div>`) : ''}
    <div class="sigs">${[[r.assinaturaMec,r.assinaturaMecTipo==='adm-pin'?'Mecânico · confirmado pelo administrador (PIN)':'Mecânico',r.mecanico],[r.assinaturaResp,'Responsável / cliente',r.responsavel],[r.assinaturaAdm,r.assinaturaTipo==='pin'?'Administrador · assinado digitalmente (PIN)':'Administrador (aprovação)',r.aprovadoEm?((r.assinadoNome?r.assinadoNome+' · ':'')+dtBR(r.aprovadoEm)):'pendente']].map(([b,t,n])=>`<div>${b?`<img ${imgAttr(b)} alt="">`:'<div class="nosig">sem assinatura</div>'}<span>${esc(n||'—')}</span><small>${t}</small></div>`).join('')}</div>
    <div class="stack">
      ${souAdmin() && !r.aprovadoEm?`<button class="btn pri" id="bAprovar">✍️ Assinar e finalizar OS</button>`:''}
      <button class="btn ${souAdmin()&&!r.aprovadoEm?'ghost':'pri'}" id="bPDF">📄 Gerar PDF</button>
      ${podeConfirmarMecanico(r) && r.aprovadoEm?`<button class="btn ghost" id="bConfMec">🔐 Confirmar mecânico com PIN</button>`:''}
      <button class="btn dark" id="bShare">📤 Compartilhar resumo</button>
      <button class="btn ghost" id="bRecOS">🧾 Gerar recibo de pagamento desta OS</button>
      <button class="btn ghost" id="bDocsOS">📁 Documentos desta OS (garantia e comprovantes)</button>
      <div class="btn-row"><button class="btn ghost" id="bEdit">✎ Editar</button><button class="btn danger" id="bDel">🗑️ Excluir</button></div>
    </div>`);
  body.querySelectorAll('.gallery img').forEach(i=>i.onclick=()=>verFoto(i.src));
  $('#bPDF',body).onclick=()=>pdfOS(m,r);
  if($('#bDocsOS',body)) $('#bDocsOS',body).onclick=()=>listaArquivos(m, r);
  if($('#bAprovar',body)) $('#bAprovar',body).onclick=()=>formAprovarOS(m,r);
  if($('#bConfMec',body)) $('#bConfMec',body).onclick=()=>formConfirmarMecanico(m,r);
  if(!podeLancar()){ body.querySelector('#bRecOS')?.remove(); body.querySelector('#bEdit')?.closest('.btn-row')?.remove(); }
  else if(!souAdmin()){ body.querySelector('#bDel')?.remove(); if(r.aprovadoEm) body.querySelector('#bEdit')?.remove(); }
  if(podeLancar()) $('#bRecOS',body).onclick=()=>formRecibo(m, null, {osRef:r.numero, recebedor:r.mecanico||'', referente:`Serviço da OS ${pad4(r.numero)} — ${m.nome}`+(r.servicoExecutado?`: ${r.servicoExecutado}`:''), valor: valoresLiberados()?Number(r.custo)||null:null});
  $('#bShare',body).onclick=async()=>compartilharTexto(resumoOS(m,r), 'OS '+pad4(r.numero), (await Promise.all([r.fotoMedidor,...(r.fotosMaquina||[])].filter(Boolean).map(resolveBlob))).filter(b=>b && typeof b!=='string').map((b,i)=>new File([b],`OS-${pad4(r.numero)}-${i+1}.jpg`,{type:'image/jpeg'})));
  if(podeLancar() && $('#bEdit',body)) $('#bEdit',body).onclick=()=>{ if(r.aprovadoEm && !confirm('Esta OS já foi finalizada. Alterar mesmo assim?')) return; formOS(m,r); };
  if(souAdmin()) $('#bDel',body).onclick=async()=>{ if(!confirm(`Excluir a OS ${pad4(r.numero)}? Isso não pode ser desfeito.`)) return; await deleteRecord('revisoes',r.id); fechar(); toast('OS excluída'); refresh(); };
}
async function carimboDigital(nome, email, quando, ref){
  const dado=`${ref}|${email}|${quando}`;
  let codigo='';
  try{ const h=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dado)); codigo=Array.from(new Uint8Array(h)).slice(0,4).map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase(); }
  catch(_){ codigo=Math.random().toString(16).slice(2,10).toUpperCase(); }
  codigo=codigo.slice(0,4)+'-'+codigo.slice(4,8);
  const W=900,H=300, cv=document.createElement('canvas'); cv.width=W; cv.height=H; const c=cv.getContext('2d');
  c.fillStyle='#fff'; c.fillRect(0,0,W,H);
  c.strokeStyle='#14284b'; c.lineWidth=6; c.strokeRect(8,8,W-16,H-16);
  c.fillStyle='#14284b'; c.font='bold 34px Helvetica, Arial, sans-serif'; c.fillText('✔ ASSINADO DIGITALMENTE', 36, 66);
  c.fillStyle='#000'; c.font='italic bold 58px Georgia, "Times New Roman", serif'; c.fillText(nome, 36, 148);
  c.fillStyle='#333'; c.font='26px Helvetica, Arial, sans-serif';
  c.fillText('Administrador · BM Sistemas · confirmado com PIN', 36, 200);
  c.fillText(`${dtBR(quando)} · código ${codigo}`, 36, 244);
  c.fillStyle='#f2b705'; c.fillRect(36, 262, 240, 8);
  const blob=await new Promise(r=>cv.toBlob(r,'image/png'));
  return {blob, codigo};
}
/* ---------- Mecânico confirmado pelo administrador (PIN do administrador) ----------
 * Não é a assinatura do mecânico: o administrador confirma, com o próprio PIN, quem foi o mecânico da OS.
 * Por isso o carimbo diz "Confirmado pelo administrador" e traz o nome de quem confirmou.
 * Usa o campo assinaturaMec (já sincroniza com a nuvem) + assinaturaMecTipo:'adm-pin', Codigo, Em e Por. */
const podeConfirmarMecanico = (r)=> souAdmin() && !!(window.Cloud&&Cloud.isEnabled&&Cloud.isEnabled()) && !!(r.mecanico||'').trim() && r.assinaturaMecTipo!=='adm-pin';
async function carimboMecanico(mecanico, admNome, email, quando, ref){
  const dado=`${ref}|mec|${mecanico}|${email}|${quando}`;
  let codigo='';
  try{ const h=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dado)); codigo=Array.from(new Uint8Array(h)).slice(0,4).map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase(); }
  catch(_){ codigo=Math.random().toString(16).slice(2,10).toUpperCase(); }
  codigo=codigo.slice(0,4)+'-'+codigo.slice(4,8);
  const W=900,H=300, cv=document.createElement('canvas'); cv.width=W; cv.height=H; const c=cv.getContext('2d');
  const caber=(t,px,peso)=>{ do{ c.font=`${peso} ${px}px Helvetica, Arial, sans-serif`; if(c.measureText(t).width<=W-72) break; px-=2; }while(px>16); };
  c.fillStyle='#fff'; c.fillRect(0,0,W,H);
  c.strokeStyle='#14284b'; c.lineWidth=6; c.strokeRect(8,8,W-16,H-16);
  c.fillStyle='#14284b'; caber('✔ CONFIRMADO PELO ADMINISTRADOR',34,'bold'); c.fillText('✔ CONFIRMADO PELO ADMINISTRADOR', 36, 66);
  c.fillStyle='#000'; caber('Mecânico: '+mecanico,52,'bold'); c.fillText('Mecânico: '+mecanico, 36, 146);
  c.fillStyle='#333'; const l3=`Confirmado com PIN por ${admNome} · BM Sistemas`; caber(l3,26,''); c.fillText(l3, 36, 200);
  c.font='26px Helvetica, Arial, sans-serif'; c.fillText(`${dtBR(quando)} · código ${codigo}`, 36, 244);
  c.fillStyle='#f2b705'; c.fillRect(36, 262, 240, 8);
  const blob=await new Promise(r=>cv.toBlob(r,'image/png'));
  return {blob, codigo};
}
async function camposMecanicoConfirmado(r, admNome, quando){
  quando=quando||agoraLocal(); const email=(window.Cloud&&Cloud.getUser&&Cloud.getUser()?.email)||'';
  const {blob,codigo}=await carimboMecanico((r.mecanico||'').trim(), admNome, email, quando, r.id);
  return {assinaturaMec:blob, assinaturaMecTipo:'adm-pin', assinaturaMecCodigo:codigo, assinaturaMecEm:quando, assinaturaMecPor:admNome};
}
async function formConfirmarMecanico(m, rv){
  const r = await getOne('revisoes', rv.id) || rv;
  if(!podeConfirmarMecanico(r)) return;
  const nome=(window.Cloud&&Cloud.nomeUsuario&&Cloud.nomeUsuario())||'Administrador';
  const desenhada=!!r.assinaturaMec;
  const body=abrir(`Confirmar mecânico — OS ${pad4(r.numero)}`, `
    <div class="block"><small>${esc(m.nome)}</small><b>OS ${pad4(r.numero)}</b> · mecânico <b>${esc(r.mecanico)}</b></div>
    <p class="note">Com o seu PIN, você confirma que <b>${esc(r.mecanico)}</b> foi o mecânico desta OS. No campo dele sai o carimbo <b>"Confirmado pelo administrador"</b>, com o seu nome, data, hora e código. Não é a assinatura do mecânico.</p>
    ${desenhada?`<p class="note">⚠️ Esta OS já tem uma assinatura desenhada no campo do mecânico. O carimbo fica no lugar dela.</p>`:''}
    <input class="in" id="cmPin" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Seu PIN">
    <div class="stack mt8"><button class="btn pri" id="cmOk">🔐 Confirmar mecânico com PIN</button><button class="btn ghost" id="cmVoltar">Voltar</button></div>`);
  $('#cmVoltar',body).onclick=()=>detalheOS(m,r);
  $('#cmOk',body).onclick=async e=>{
    const pin=$('#cmPin',body).value.trim(); if(!/^\d{4,6}$/.test(pin)){ toast('Digite o PIN (4 a 6 dígitos)'); return; }
    const b=e.target; b.disabled=true; b.textContent='Conferindo PIN…';
    try{ await Cloud.unlockValores(pin); }catch(err){ b.disabled=false; b.textContent='🔐 Confirmar mecânico com PIN'; toast(err.message||String(err)); return; }
    const obj={...r, ...(await camposMecanicoConfirmado(r, nome))};
    try{ await saveRecord('revisoes',obj); }catch(err){ alert('Erro ao salvar: '+err); return; }
    toast('Mecânico confirmado ✔'); await refresh(); detalheOS(m,obj);
  };
}
async function formAprovarOS(m, rv){
  if(!souAdmin()) return;
  const r = await getOne('revisoes', rv.id) || rv;
  const nome=(window.Cloud&&Cloud.nomeUsuario&&Cloud.nomeUsuario())||'Administrador';
  const cloudOn=window.Cloud&&Cloud.isEnabled&&Cloud.isEnabled();
  const body=abrir(`Finalizar OS ${pad4(r.numero)}`, `
    <div class="block"><small>${esc(m.nome)}</small><b>OS ${pad4(r.numero)}</b> · ${esc(r.mecanico||'—')}<br>${esc(r.servicoExecutado||r.servicoSolicitado||'')}</div>
    <p class="note">Ao assinar, a OS fica <b>finalizada</b>. Só o administrador pode alterá-la depois.</p>
    <label class="f"><span>Saída do equipamento</span><input class="in" type="datetime-local" id="apSaida" value="${esc(r.saida||agoraLocal())}"></label>
    ${cloudOn?`<div class="block"><b>🔐 Assinar com PIN</b><br><small>Sai na OS como <b>${esc(nome)}</b> — "Assinado digitalmente", com data, hora e código.</small>${podeConfirmarMecanico(r)?`<label class="chk" style="white-space:normal;margin:10px 0 0"><input type="checkbox" id="apMec"${r.assinaturaMec?'':' checked'} style="flex:none"><span>Confirmar também o mecânico <b>${esc(r.mecanico)}</b> com este PIN (carimbo "Confirmado pelo administrador"${r.assinaturaMec?', no lugar da assinatura desenhada':''})</span></label>`:''}
      <input class="in mt8" id="apPin" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Seu PIN">
      <button class="btn pri mt8" id="apPinOk">🔐 Assinar com PIN e finalizar</button></div>
    <p class="note" style="text-align:center">— ou —</p>`:''}
    <label class="f" style="margin-bottom:6px"><span>Assinar à mão</span></label>
    <div class="sigwrap" id="sigAdm"></div>
    <div class="stack"><button class="btn ghost" id="apOk">✍️ Assinar à mão e finalizar</button></div>`);
  const sAdm=sigPad($('#sigAdm',body), null);
  const finalizar=async(extra)=>{
    const obj={...r, saida:$('#apSaida',body).value||r.saida||agoraLocal(), aprovadoEm:extra.quando||agoraLocal(),
      aprovadoPor:(window.Cloud&&Cloud.getUser&&Cloud.getUser()?.email)||'administrador', ...extra.campos};
    try{ await saveRecord('revisoes',obj); }catch(err){ alert('Erro ao salvar: '+err); return; }
    toast(`OS ${pad4(r.numero)} finalizada ✔`); await refresh(); detalheOS(m,obj);
  };
  if(cloudOn) $('#apPinOk',body).onclick=async e=>{
    const pin=$('#apPin',body).value.trim(); if(!/^\d{4,6}$/.test(pin)){ toast('Digite o PIN (4 a 6 dígitos)'); return; }
    const b=e.target; b.disabled=true; b.textContent='Conferindo PIN…';
    try{ await Cloud.unlockValores(pin); }catch(err){ b.disabled=false; b.textContent='🔐 Assinar com PIN e finalizar'; toast(err.message||String(err)); return; }
    const quando=agoraLocal(); const email=(Cloud.getUser&&Cloud.getUser()?.email)||'';
    const {blob,codigo}=await carimboDigital(nome, email, quando, r.id);
    const campos={assinaturaAdm:blob, assinaturaTipo:'pin', assinadoNome:nome, assinaturaCodigo:codigo};
    if($('#apMec',body)?.checked) Object.assign(campos, await camposMecanicoConfirmado(r, nome, quando));
    await finalizar({quando, campos});
  };
  $('#apOk',body).onclick=async()=>{
    if(sAdm.vazio()){ toast('Assine para finalizar'); return; }
    await finalizar({campos:{assinaturaAdm:await sAdm.get(), assinaturaTipo:'manual', assinadoNome:nome}});
  };
}
function resumoOS(m,r){
  const l=[`📋 *OS ${pad4(r.numero)} — ${m.nome}*`, m.tipo||'', `📥 Entrada: ${dtBR(r.entrada)}`, `📤 Saída: ${dtBR(r.saida)}`, `📌 ${statusOS(r)}`,
    `⏱️ ${medidorNome(m)}: ${r.leitura!=null?num(r.leitura)+' '+unidade(m):'—'}`, `👨‍🔧 Mecânico: ${r.mecanico||'—'}`, `💰 Total: ${brlVis(r.custo)}`];
  if(r.servicoSolicitado) l.push('', '*Solicitado:* '+r.servicoSolicitado);
  const noks=(r.checklist||[]).filter(x=>x.st==='nok'); if(noks.length) l.push('', '*Itens não OK:*', ...noks.map(x=>'• '+x.item+(x.obs?' — '+x.obs:'')));
  if((r.pecas||[]).length) l.push('', '*Peças/serviços:*', ...r.pecas.map(p=>`• ${p.desc} (${num(p.qtd)}×) ${brlVis((Number(p.qtd)||0)*(Number(p.unit)||0))}`));
  if(r.servicoExecutado) l.push('', '*Executado:* '+r.servicoExecutado);
  return l.join('\n');
}
async function compartilharTexto(text, title, files=[]){
  try{
    if(files.length && navigator.canShare && navigator.canShare({files})){ await navigator.share({files, text, title}); return; }
    if(navigator.share){ await navigator.share({text, title}); return; }
  }catch(e){ if(e && e.name==='AbortError') return; }
  const body=abrir('Compartilhar', `<div class="block">${esc(text)}</div><div class="stack">
      <a class="btn pri" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">💬 Enviar no WhatsApp</a>
      <button class="btn ghost" id="bCopy">📋 Copiar texto</button></div>`);
  $('#bCopy',body).onclick=async()=>{ try{ await navigator.clipboard.writeText(text); toast('Texto copiado ✔'); }catch(e){ toast('Não foi possível copiar'); } };
}

/* ---------- PDF da OS (jsPDF local, funciona offline) ---------- */
function loadScript(src){ return new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=()=>rej(new Error('Falha ao carregar '+src)); document.head.appendChild(s); }); }
async function ensurePDF(){
  if(!window.jspdf) await loadScript('lib/jspdf.umd.min.js');
  if(!window.jspdf.jsPDF.API.autoTable) await loadScript('lib/jspdf.plugin.autotable.min.js');
  return window.jspdf.jsPDF;
}
async function imgData(src, maxPx=1100, fmt='image/jpeg'){
  if(!src) return null;
  try{
    const resolved = await resolveBlob(src);
    if(!resolved) return null;
    const url = typeof resolved==='string' ? resolved : blobUrl(resolved);
    const img = await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
    let w=img.naturalWidth, h=img.naturalHeight; const k=Math.min(1,maxPx/Math.max(w,h)); w=Math.round(w*k); h=Math.round(h*k);
    const c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d');
    x.fillStyle='#fff'; x.fillRect(0,0,w,h); x.drawImage(img,0,0,w,h);
    return {data:c.toDataURL(fmt,0.85), w, h, fmt: fmt==='image/png'?'PNG':'JPEG'};
  }catch(e){ return null; }
}
const pdfTxt = (s)=> String(s??'').replace(/[—–−]/g,'-').replace(/…/g,'...').replace(/[•·]/g,'-').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/[^\x00-\xFF\n]/g,'');
function brlPDF(n){ return valoresVisiveis() ? pdfTxt(brl(n)).replace(/\u00a0/g,' ') : 'R$ ****'; }

/* Estilo do PDF: 'cor' (tela, WhatsApp) ou 'branco' (impressão: fundo branco, sem áreas pintadas).
 * A escolha fica guardada no aparelho e vale para a OS e para o recibo. */
function pdfEstilo(){ try{ return localStorage.getItem('frota.pdfEstilo')==='cor' ? 'cor' : 'branco'; }catch(_){ return 'branco'; } }
function setPdfEstilo(v){ try{ localStorage.setItem('frota.pdfEstilo', v==='branco'?'branco':'cor'); }catch(_){} }
function pdfPaleta(estilo){
  const br = estilo==='branco', LIN = br ? [110,110,110] : [209,213,219];
  return { br, LIN,
    NAVY: br ? [0,0,0] : [15,27,45], AMB:[245,179,1],
    GR:  br ? [70,70,70] : [107,114,128],          // texto secundário
    TXT: br ? [0,0,0] : [17,24,39],
    ROT: br ? [255,255,255] : [243,244,246],        // fundo das células de rótulo
    CAB: br ? {fillColor:[255,255,255], textColor:[0,0,0], fontStyle:'bold'} : {fillColor:[15,27,45], textColor:255, fontStyle:'bold'},
    PE:  br ? {fillColor:[255,255,255], textColor:[0,0,0], fontStyle:'bold'} : {fillColor:[254,243,199], textColor:[17,24,39], fontStyle:'bold'},
    VERDE: br ? [0,0,0] : [22,163,74], VERM: br ? [0,0,0] : [220,38,38], NOKBG: br ? null : [254,242,242] };
}
function pdfEstiloHTML(estilo){
  return `<div class="chips" id="pEst">${[['branco','🖨️ Fundo branco (impressão)'],['cor','🎨 Colorido']].map(([v,t])=>`<button type="button" class="chip" data-e="${v}" aria-pressed="${estilo===v}">${t}</button>`).join('')}</div>`;
}
function pdfEstiloLigar(body, refazer){
  body.querySelectorAll('#pEst .chip').forEach(b=>b.onclick=()=>{ if(b.getAttribute('aria-pressed')==='true') return; setPdfEstilo(b.dataset.e); refazer(); });
}
/* Cabeçalho comum (OS e recibo). Devolve o y onde o conteúdo começa.
 * Colorido: faixa azul com a logo. Fundo branco: monograma em contorno, texto preto e um fio embaixo. */
function pdfCabecalho(doc, P, k, o){
  const W=210, M=o.M, t=Object.assign({hb:20, logo:14, f1:15, f2:8.5, f3:10.5, f4:18}, o.t||{});
  const s=t.logo*k;
  if(P.br){
    const x=M, y0=7;
    doc.setDrawColor(0,0,0); doc.setLineWidth(0.5); doc.roundedRect(x,y0,s,s,s*0.2,s*0.2,'S');
    doc.setTextColor(0,0,0); doc.setFont('helvetica','bold'); doc.setFontSize(s*1.07); doc.text('BM',x+s/2,y0+s*0.6,{align:'center'});
    doc.setLineWidth(s*0.045); doc.line(x+s*0.24,y0+s*0.7,x+s*0.76,y0+s*0.7);
    doc.setFontSize(t.f1*k); doc.text('BM Sistemas',x+s+4,y0+s*0.5);
    doc.setFont('helvetica','normal'); doc.setFontSize(t.f2*k); doc.setTextColor(...P.GR); doc.text(pdfTxt(o.sub),x+s+4,y0+s*0.86);
    doc.setTextColor(0,0,0); doc.setFont('helvetica','bold'); doc.setFontSize(t.f3*k); doc.text(pdfTxt(o.titulo),W-M,y0+s*0.36,{align:'right'});
    doc.setFontSize(t.f4*k); doc.text(pdfTxt(o.destaque||'Nº '+pad4(o.numero)),W-M,y0+s*0.97,{align:'right'});
    const yl=y0+s+2.2; doc.setLineWidth(0.5); doc.line(M,yl,W-M,yl);
    return yl+3.8;
  }
  const hb=t.hb*k, fio=hb*0.06;
  doc.setFillColor(...P.NAVY); doc.rect(0,0,W,hb,'F'); doc.setFillColor(...P.AMB); doc.rect(0,hb,W,fio,'F');
  if(o.logo) doc.addImage(o.logo.data,'PNG',M,(hb-s)/2,s,s,undefined,'FAST');
  doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(t.f1*k); doc.text('BM Sistemas',M+s+4,hb*0.48);
  doc.setFont('helvetica','normal'); doc.setFontSize(t.f2*k); doc.setTextColor(203,213,225); doc.text(pdfTxt(o.sub),M+s+4,hb*0.7);
  doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(t.f3*k); doc.text(pdfTxt(o.titulo),W-M,hb*0.41,{align:'right'});
  doc.setTextColor(...P.AMB); doc.setFontSize(t.f4*k); doc.text(pdfTxt(o.destaque||'Nº '+pad4(o.numero)),W-M,hb*0.76,{align:'right'});
  return hb+fio+4;
}

async function montarPDF(m, r, opts){
  r=recVis(r);
  const P=pdfPaleta((opts&&opts.estilo)||pdfEstilo());
  const jsPDF = await ensurePDF();
  const [logo, foto, fMed, sMec, sResp, sAdm] = await Promise.all([
    imgData('icons/icon-192.png',192,'image/png'), imgData(m.foto,900), imgData(r.fotoMedidor,900),
    imgData(r.assinaturaMec,900,'image/png'), imgData(r.assinaturaResp,900,'image/png'), imgData(r.assinaturaAdm,900,'image/png')]);
  const fotosMaq = (await Promise.all((r.fotosMaquina||[]).slice(0,6).map(b=>imgData(b,900)))).filter(Boolean);
  const img={logo, foto, fMed, sMec, sResp, sAdm, fotosMaq};
  const novo=()=>new jsPDF({unit:'mm', format:'a4', compress:true});
  // Tudo em uma página: começa no tamanho maior e vai compactando até caber. Só passa de uma página se nem o menor tamanho legível couber.
  let doc=null;
  for(const k of [1.12, 1.06, 1, 0.94, 0.88, 0.82, 0.78]){ const d=desenharOS(novo(), m, r, img, P, k); if(d.getNumberOfPages()===1){ doc=d; break; } }
  if(!doc) doc=desenharOS(novo(), m, r, img, P, 1);
  return doc.output('blob');
}

/* Desenha a OS. k = escala (1 = normal; menor = mais compacto). */
function desenharOS(doc, m, r, img, P, k){
  const W=210, H=297, M=10, CW=W-2*M;
  const veic=isVeic(m), u=unidade(m);
  const fs=(n)=>n*k, T=(s)=>pdfTxt(s||'-');
  const mg={left:M, right:M, top:12, bottom:13}, fimPag=H-mg.bottom;
  const base={fontSize:fs(8), cellPadding:1.1*k, lineColor:P.LIN, lineWidth:0.2, textColor:P.TXT, valign:'middle', overflow:'linebreak'};
  const cab={...P.CAB, fontSize:fs(8)}, rot={fontStyle:'bold', fillColor:P.ROT};

  let y=pdfCabecalho(doc, P, k, {M, logo:img.logo, sub:'Controle de Frota - Oficina e Manutenção', titulo:'ORDEM DE SERVIÇO', numero:r.numero});

  // Equipamento e dados da OS: foto à esquerda, tabela à direita
  const bw=46*k, tx=img.foto ? M+bw+3 : M;
  const leit=r.leitura!=null ? num(r.leitura)+' '+u : '-';
  const linhas = [
    veic ? ['Equipamento',T(m.nome),'Placa',T(m.placa)] : ['Equipamento',{content:T(m.nome),colSpan:3}],
    ['Modelo / tipo',{content:T(m.tipo||CATS[m.categoria]?.nome),colSpan:3}],
    [veic?'Chassi':'Nº de série',T(veic?m.chassi:m.serie),'Ano',T(m.ano)],
    [medidorNome(m),leit,'Situação',statusOS(r)],
    ['Entrada',T(dtBR(r.entrada)),'Saída',T(dtBR(r.saida))],
    ['Solicitante',T(r.solicitante),'Mecânico',T(r.mecanico)],
    ['Responsável',{content:T(r.responsavel),colSpan:3}]];
  doc.autoTable({startY:y, margin:{...mg, left:tx}, theme:'grid', body:linhas, styles:{...base, cellPadding:1.2*k},
    columnStyles:{0:{...rot, cellWidth:25*k}, 2:{...rot, cellWidth:20*k}, 3:{cellWidth:38*k}}});
  const fimTab=doc.lastAutoTable.finalY;
  if(img.foto){ const bh=fimTab-y;
    doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2);
    if(P.br) doc.rect(M,y,bw,bh,'S'); else { doc.setFillColor(243,244,246); doc.rect(M,y,bw,bh,'FD'); }
    const q=Math.min((bw-1)/img.foto.w,(bh-1)/img.foto.h), w=img.foto.w*q, h=img.foto.h*q; doc.addImage(img.foto.data,'JPEG',M+(bw-w)/2,y+(bh-h)/2,w,h); }
  y=fimTab+3*k;

  const bloco=(titulos, textos)=>{ doc.autoTable({startY:y, margin:mg, theme:'grid', head:[titulos], body:[textos.map(pdfTxt)], rowPageBreak:'avoid',
    styles:{...base, cellPadding:1.4*k, valign:'top'}, headStyles:cab, columnStyles: titulos.length>1 ? {0:{minCellWidth:CW*0.3},1:{minCellWidth:CW*0.3}} : {}}); y=doc.lastAutoTable.finalY+3*k; };
  if(r.servicoSolicitado) bloco(['SERVIÇO SOLICITADO / DEFEITO RELATADO'],[r.servicoSolicitado]);

  // Checklist: com mais de 8 itens vai em duas colunas lado a lado (metade da altura)
  const ck=r.checklist||[];
  if(ck.length){
    const cnt={ok:0,nok:0,na:0}; ck.forEach(c=>{ if(cnt[c.st]!=null) cnt[c.st]++; });
    const titulo=`CHECKLIST DE INSPEÇÃO  (${cnt.ok} OK - ${cnt.nok} não OK - ${cnt.na} N/A)`;
    const ckBase={...base, fontSize:fs(7.5), cellPadding:0.9*k};
    const marca=(lista)=>(d)=>{ if(d.section!=='body') return; const st=lista[d.row.index]?.st;
      if(d.column.index===2 && st==='ok') d.cell.styles.textColor=P.VERDE;
      if(d.column.index===3 && st==='nok') d.cell.styles.textColor=P.VERM;
      if(st==='nok' && P.NOKBG) d.cell.styles.fillColor=P.NOKBG; };
    const X={halign:'center', fontStyle:'bold'};
    if(ck.length>8){
      const meio=Math.ceil(ck.length/2), gap=3, lw=(CW-gap)/2;
      const cols={0:{cellWidth:7*k,halign:'center'}, 2:{...X,cellWidth:9*k}, 3:{...X,cellWidth:12*k}, 4:{...X,cellWidth:9*k}};
      // altura prevista (com quebra de linha dos itens), para as duas metades nunca caírem em páginas diferentes
      doc.setFont('helvetica','normal'); doc.setFontSize(fs(7.5));
      const lh=fs(7.5)*0.3528*1.15, wItem=lw-37*k-1.8*k;
      const altDe=(lista)=>lista.reduce((s,c)=>s+doc.splitTextToSize(pdfTxt(c.item),wItem).length*lh+1.8*k,0);
      const alt=2*(lh+1.8*k)+Math.max(altDe(ck.slice(0,meio)),altDe(ck.slice(meio)))+2;
      if(y+alt>fimPag){ doc.addPage(); y=mg.top; }
      doc.autoTable({startY:y, margin:mg, theme:'grid', body:[[{content:titulo, styles:{...cab, halign:'center'}}]], styles:ckBase});
      const y0=doc.lastAutoTable.finalY, pg=doc.getCurrentPageInfo().pageNumber; let fim=y0;
      [ck.slice(0,meio), ck.slice(meio)].forEach((lista,j)=>{
        doc.setPage(pg);
        const left=M+j*(lw+gap);
        doc.autoTable({startY:y0, margin:{...mg, left, right:W-left-lw}, tableWidth:lw, theme:'grid',
          head:[['#','Item','OK','Não OK','N/A']], body:lista.map((c,i)=>[j*meio+i+1, pdfTxt(c.item), c.st==='ok'?'X':'', c.st==='nok'?'X':'', c.st==='na'?'X':'']),
          styles:ckBase, headStyles:{...cab, fontSize:fs(7.5), halign:'center'}, columnStyles:cols, didParseCell:marca(lista)});
        fim=Math.max(fim, doc.lastAutoTable.finalY);
      });
      doc.setPage(pg); y=fim;
      const obs=ck.map((c,i)=>String(c.obs||'').trim()?`${i+1}. ${c.item}: ${String(c.obs).trim()}`:'').filter(Boolean);
      if(obs.length){ doc.autoTable({startY:y, margin:mg, theme:'grid', body:[[pdfTxt('Observações do checklist:  '+obs.join('   |   '))]], styles:ckBase}); y=doc.lastAutoTable.finalY; }
    } else {
      doc.autoTable({startY:y, margin:mg, theme:'grid',
        head:[[{content:titulo, colSpan:6}],['#','Item','OK','Não OK','N/A','Observação']],
        body:ck.map((c,i)=>[i+1, pdfTxt(c.item), c.st==='ok'?'X':'', c.st==='nok'?'X':'', c.st==='na'?'X':'', pdfTxt(c.obs||'')]),
        styles:ckBase, headStyles:{...cab, fontSize:fs(7.5), halign:'center'},
        columnStyles:{0:{cellWidth:7,halign:'center'}, 1:{cellWidth:68}, 2:{...X,cellWidth:11}, 3:{...X,cellWidth:13}, 4:{...X,cellWidth:10}}, didParseCell:marca(ck)});
      y=doc.lastAutoTable.finalY;
    }
    y+=3*k;
  }

  // Peças e serviços (totais em uma linha só)
  const pc=r.pecas||[];
  doc.autoTable({startY:y, margin:mg, theme:'grid', showFoot:'lastPage', rowPageBreak:'avoid',
    head:[[{content:'PEÇAS E SERVIÇOS',colSpan:4}],['Item / serviço','Qtd','Valor unit.','Total']],
    body: pc.length ? pc.map(p=>[pdfTxt(p.desc), num(p.qtd), brlPDF(p.unit), brlPDF((Number(p.qtd)||0)*(Number(p.unit)||0))]) : [[{content:'Nenhuma peça lançada',colSpan:4,styles:{textColor:P.GR}}]],
    foot:[[{content:`Subtotal peças: ${brlPDF(r.totalPecas)}      Mão de obra: ${brlPDF(r.maoObra)}`,styles:{halign:'right'}},
           {content:'TOTAL GERAL',colSpan:2,styles:{halign:'right',fontSize:fs(9)}},{content:brlPDF(r.custo),styles:{halign:'right',fontSize:fs(9)}}]],
    styles:base, headStyles:cab, footStyles:{...P.PE, fontSize:fs(8)},
    columnStyles:{1:{cellWidth:16,halign:'center'},2:{cellWidth:30,halign:'right'},3:{cellWidth:32,halign:'right'}},
    didParseCell:(d)=>{ if(d.section==='head' && d.row.index===1 && d.column.index>0) d.cell.styles.halign = d.column.index===1?'center':'right'; }});
  y=doc.lastAutoTable.finalY+3*k;

  // Serviço executado e observações lado a lado
  const ex=String(r.servicoExecutado||'').trim(), ob=String(r.observacoes||'').trim();
  if(ex && ob) bloco(['SERVIÇO EXECUTADO','OBSERVAÇÕES'],[ex,ob]);
  else if(ex) bloco(['SERVIÇO EXECUTADO'],[ex]);
  else if(ob) bloco(['OBSERVAÇÕES'],[ob]);

  // Fotos
  const fts=[...(img.fMed?[{i:img.fMed,c:'Foto do '+medidorNome(m).toLowerCase()}]:[]), ...img.fotosMaq.map((i,j)=>({i,c:'Foto '+(j+1)}))];
  if(fts.length){
    const nc=fts.length<=3?3:4, gf=3, cw=(CW-gf*(nc-1))/nc, ch=(nc===3?40:31)*k;
    if(y+4.5+ch+5>fimPag){ doc.addPage(); y=mg.top; }
    doc.setFont('helvetica','bold'); doc.setFontSize(fs(8)); doc.setTextColor(...P.NAVY); doc.text('FOTOS',M,y+3); y+=4.5;
    fts.forEach((f,j)=>{ const col=j%nc; if(col===0 && j>0){ y+=ch+6; if(y+ch+5>fimPag){ doc.addPage(); y=mg.top; } }
      const x=M+col*(cw+gf);
      if(P.br){ doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2); doc.rect(x,y,cw,ch,'S'); } else { doc.setFillColor(243,244,246); doc.rect(x,y,cw,ch,'F'); }
      const q=Math.min(cw/f.i.w, ch/f.i.h), w=f.i.w*q, h=f.i.h*q; doc.addImage(f.i.data,'JPEG',x+(cw-w)/2,y+(ch-h)/2,w,h);
      doc.setFont('helvetica','normal'); doc.setFontSize(fs(7)); doc.setTextColor(...P.GR); doc.text(pdfTxt(f.c),x+cw/2,y+ch+3,{align:'center'}); });
    y+=ch+6.5;
  }

  // Assinaturas: mecânico, responsável e administrador na mesma linha
  const bx=19*k, altAss=4.5+bx+1+10.5*k;
  if(y+altAss>fimPag+1){ doc.addPage(); y=mg.top; }
  doc.setFont('helvetica','bold'); doc.setFontSize(fs(8)); doc.setTextColor(...P.NAVY); doc.text('ASSINATURAS',M,y+3); y+=4.5;
  const gs=5, sw=(CW-2*gs)/3;
  const adm=[r.aprovadoEm?'Aprovada em '+dtBR(r.aprovadoEm):'AGUARDANDO APROVAÇÃO', (r.assinadoNome?r.assinadoNome+' - ':'')+'Administrador',
    r.assinaturaTipo==='pin'?'assinado digitalmente (PIN), código '+(r.assinaturaCodigo||''):''];
  [[img.sMec, r.mecanico||'', 'Mecânico responsável', r.assinaturaMecTipo==='adm-pin'?'confirmado pelo administrador (PIN), código '+(r.assinaturaMecCodigo||''):''], [img.sResp, r.responsavel||'', 'Responsável / cliente', ''], [img.sAdm, ...adm]].forEach(([s,nome,papel,extra],j)=>{
    const x=M+j*(sw+gs), yl=y+bx+1;
    if(s){ const q=Math.min(sw/s.w, bx/s.h), w=s.w*q, h=s.h*q; doc.addImage(s.data,s.fmt,x+(sw-w)/2,y+(bx-h),w,h); }
    doc.setDrawColor(...P.TXT); doc.setLineWidth(0.3); doc.line(x,yl,x+sw,yl);
    const linha=(t,tam,dy)=>{ t=pdfTxt(t); let f=fs(tam); doc.setFontSize(f); while(doc.getTextWidth(t)>sw && f>5){ f-=0.25; doc.setFontSize(f); } doc.text(t,x+sw/2,yl+dy*k,{align:'center'}); };
    doc.setFont('helvetica','bold'); doc.setTextColor(...P.TXT); if(nome) linha(nome,8.5,3.6);
    doc.setFont('helvetica','normal'); doc.setTextColor(...P.GR); linha(papel,7.5,6.9);
    if(extra) linha(extra,7,9.9);
  });

  // Rodapé
  const n=doc.getNumberOfPages(), ger=new Date().toLocaleString('pt-BR');
  for(let i=1;i<=n;i++){ doc.setPage(i); doc.setDrawColor(...(P.br?P.LIN:[229,231,235])); doc.setLineWidth(0.3); doc.line(M,H-9.5,W-M,H-9.5);
    doc.setFont('helvetica','normal'); doc.setFontSize(7); doc.setTextColor(...P.GR);
    doc.text(pdfTxt(`BM Sistemas - Controle de Frota - OS ${pad4(r.numero)} - ${m.nome}`),M,H-6);
    doc.text(`Gerado em ${pdfTxt(ger)} - Página ${i}/${n}`,W-M,H-6,{align:'right'}); }
  return doc;
}

async function pdfOS(m,r){
  toast('Gerando PDF…',4000);
  const estilo=pdfEstilo();
  let blob; try{ blob=await montarPDF(m,r,{estilo}); }catch(e){ alert('Não foi possível gerar o PDF: '+(e.message||e)); return; }
  const nome=`OS-${pad4(r.numero)}-${m.nome.replace(/[^\w-]+/g,'-')}.pdf`;
  const file=new File([blob],nome,{type:'application/pdf'});
  const url=URL.createObjectURL(blob); $('#toast').hidden=true;
  const body=abrir(`PDF da OS ${pad4(r.numero)}`, `
    ${pdfEstiloHTML(estilo)}
    <div class="block pdf-ok"><b>📄 ${esc(nome)}</b><br><small>${(blob.size/1024).toFixed(0)} KB · A4 · ${estilo==='branco'?'fundo branco':'colorido'} · pronto para imprimir ou enviar</small></div>
    <div class="stack">
      <button class="btn pri" id="pShare">📤 Compartilhar PDF (WhatsApp, e-mail…)</button>
      <a class="btn dark" id="pDown" href="${url}" download="${esc(nome)}">⬇️ Baixar PDF</a>
      <a class="btn ghost" id="pOpen" href="${url}" target="_blank" rel="noopener">🖨️ Abrir para imprimir</a>
    </div>`);
  pdfEstiloLigar(body, ()=>pdfOS(m,r));
  const podeShare = navigator.canShare && navigator.canShare({files:[file]});
  if(!podeShare) $('#pShare',body).hidden=true;
  $('#pShare',body).onclick=async()=>{ try{ await navigator.share({files:[file], title:`OS ${pad4(r.numero)} — ${m.nome}`}); }catch(e){ if(e.name!=='AbortError') toast('Não foi possível compartilhar'); } };
}

/* ---------- PDF do lançamento simples (revisão / serviço ou compra de peça) ----------
 * Mesmo padrão da OS: uma página, foto e dados do equipamento, estilo colorido ou fundo branco. */
/* Documentos anexados ao lançamento (cupom, nota, comprovante) que são imagem: vão juntos no PDF da compra/revisão.
 * PDF anexado não entra (fica em Documentos). Quem não é administrador não vê os financeiros, nem no PDF. */
const DOC_ORDEM=['Nota fiscal / cupom','Comprovante de pagamento','Recibo','Orçamento / laudo'];
function docsDoRegistro(m, r){
  const ord=(a)=>{ const i=DOC_ORDEM.indexOf(a.categoria); return i<0?DOC_ORDEM.length:i; };
  return [...(m.arquivos||[]).filter(a=>a && a.revisaoId===r.id), ...(Array.isArray(r.arquivos)?r.arquivos:[])].filter(a=>a && a.ref && !/pdf/i.test(a.tipo||'') && (souAdmin() || !CAT_FIN.includes(a.categoria)))
    .sort((a,b)=>ord(a)-ord(b) || (a.criadoEm||0)-(b.criadoEm||0)).slice(0,3);
}
async function montarPDFRegistro(m, r, opts){
  r=recVis(r);
  try{ const atual=await getOne('maquinas', m.id); if(atual && Array.isArray(atual.arquivos)) m={...m, arquivos:atual.arquivos}; }catch(_){}
  const P=pdfPaleta((opts&&opts.estilo)||pdfEstilo());
  const jsPDF = await ensurePDF();
  const [logo, foto, fMed, sAdm] = await Promise.all([imgData('icons/icon-192.png',192,'image/png'), imgData(m.foto,900), imgData(r.fotoMedidor,900),
    imgData(pagAssinado(r) ? await carimboPagador(r) : null,900,'image/png')]);
  const fotosMaq = (await Promise.all((r.fotosMaquina||[]).slice(0,6).map(b=>imgData(b,900)))).filter(Boolean);
  const docs = (await Promise.all(docsDoRegistro(m, r).map(async a=>{ const i=await imgData(a.ref,1400); return i ? {i, c:a.desc||a.categoria||'Documento'} : null; }))).filter(Boolean);
  const img={logo, foto, fMed, fotosMaq, sAdm, docs};
  const novo=()=>new jsPDF({unit:'mm', format:'a4', compress:true});
  let doc=null;
  for(const k of [1.12, 1.06, 1, 0.94, 0.88, 0.82, 0.78]){ const d=desenharRegistro(novo(), m, r, img, P, k); if(d.getNumberOfPages()===1){ doc=d; break; } }
  if(!doc) doc=desenharRegistro(novo(), m, r, img, P, 1);
  return doc.output('blob');
}
function desenharRegistro(doc, m, r, img, P, k){
  const W=210, H=297, M=10, CW=W-2*M;
  const veic=isVeic(m), u=unidade(m), compra=r.natureza==='compra';
  const fs=(n)=>n*k, T=(s)=>pdfTxt(s||'-');
  const mg={left:M, right:M, top:12, bottom:13}, fimPag=H-mg.bottom;
  const base={fontSize:fs(8), cellPadding:1.2*k, lineColor:P.LIN, lineWidth:0.2, textColor:P.TXT, valign:'middle', overflow:'linebreak'};
  const cab={...P.CAB, fontSize:fs(8)}, rot={fontStyle:'bold', fillColor:P.ROT};
  const titulo=compra?'DESPESA DE COMPRA':'REGISTRO DE REVISÃO';

  let y=pdfCabecalho(doc, P, k, {M, logo:img.logo, sub:'Controle de Frota - Oficina e Manutenção', titulo, destaque:dataBR(r.data)});

  // Equipamento e dados do lançamento: foto à esquerda, tabela à direita
  const bw=46*k, tx=img.foto ? M+bw+3 : M;
  const linhas = [
    veic ? ['Equipamento',T(m.nome),'Placa',T(m.placa)] : ['Equipamento',{content:T(m.nome),colSpan:3}],
    ['Modelo / tipo',{content:T(m.tipo||CATS[m.categoria]?.nome),colSpan:3}],
    [veic?'Chassi':'Nº de série',T(veic?m.chassi:m.serie),'Ano',T(m.ano)],
    ['Data',T(dataBR(r.data)),medidorNome(m),r.leitura!=null ? num(r.leitura)+' '+u : '-']];
  if(r.fornecedor || compra) linhas.push(['Fornecedor',{content:T(r.fornecedor),colSpan:3}]);
  if(r.mecanico || !compra) linhas.push(['Mecânico',{content:T(r.mecanico),colSpan:3}]);
  doc.autoTable({startY:y, margin:{...mg, left:tx}, theme:'grid', body:linhas, styles:base,
    columnStyles:{0:{...rot, cellWidth:25*k}, 2:{...rot, cellWidth:20*k}, 3:{cellWidth:38*k}}});
  const fimTab=doc.lastAutoTable.finalY, bh=Math.max(fimTab-y, img.foto?bw*0.62:0);
  if(img.foto){
    doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2);
    if(P.br) doc.rect(M,y,bw,bh,'S'); else { doc.setFillColor(243,244,246); doc.rect(M,y,bw,bh,'FD'); }
    const q=Math.min((bw-1)/img.foto.w,(bh-1)/img.foto.h), w=img.foto.w*q, h=img.foto.h*q; doc.addImage(img.foto.data,'JPEG',M+(bw-w)/2,y+(bh-h)/2,w,h); }
  y+=bh+3*k;

  // Caixa do valor total, como no recibo
  { const cw=70*k, ch=15*k, x=W-M-cw;
    if(P.br){ doc.setDrawColor(0,0,0); doc.setLineWidth(0.4); doc.roundedRect(x,y,cw,ch,2,2,'S'); }
    else { doc.setFillColor(254,243,199); doc.setDrawColor(...P.AMB); doc.setLineWidth(0.3); doc.roundedRect(x,y,cw,ch,2,2,'FD'); }
    doc.setTextColor(...P.NAVY); doc.setFont('helvetica','bold'); doc.setFontSize(fs(8.5)); doc.text('VALOR TOTAL',x+4*k,y+5.2*k);
    doc.setFontSize(fs(15)); doc.text(brlPDF(r.custo),W-M-4*k,y+11.6*k,{align:'right'});
    y+=ch+4*k; }

  // O que foi comprado / trocado
  const itens=String(r.trocado||'').split('\n').map(x=>x.trim()).filter(Boolean);
  doc.autoTable({startY:y, margin:mg, theme:'grid', rowPageBreak:'avoid',
    head:[[compra?'O QUE FOI COMPRADO / SERVIÇOS':'O QUE FOI TROCADO / SERVIÇOS']],
    body: itens.length ? itens.map(t=>[pdfTxt(t)]) : [[{content:'Nada descrito', styles:{textColor:P.GR}}]],
    styles:{...base, cellPadding:1.4*k}, headStyles:cab});
  y=doc.lastAutoTable.finalY+3*k;

  const ob=String(r.observacoes||'').trim();
  if(ob){ doc.autoTable({startY:y, margin:mg, theme:'grid', head:[['OBSERVAÇÕES']], body:[[pdfTxt(ob)]], rowPageBreak:'avoid',
    styles:{...base, cellPadding:1.4*k, valign:'top'}, headStyles:cab}); y=doc.lastAutoTable.finalY+3*k; }

  // Fotos
  const fts=[...(img.fMed?[{i:img.fMed,c:'Foto do '+medidorNome(m).toLowerCase()}]:[]), ...img.fotosMaq.map((i,j)=>({i,c:'Foto '+(j+1)}))];
  if(fts.length){
    const nc=fts.length<=3?3:4, gf=3, cw=(CW-gf*(nc-1))/nc, ch=(nc===3?40:31)*k;
    if(y+4.5+ch+5>fimPag){ doc.addPage(); y=mg.top; }
    doc.setFont('helvetica','bold'); doc.setFontSize(fs(8)); doc.setTextColor(...P.NAVY); doc.text('FOTOS',M,y+3); y+=4.5;
    fts.forEach((f,j)=>{ const col=j%nc; if(col===0 && j>0){ y+=ch+6; if(y+ch+5>fimPag){ doc.addPage(); y=mg.top; } }
      const x=M+col*(cw+gf);
      if(P.br){ doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2); doc.rect(x,y,cw,ch,'S'); } else { doc.setFillColor(243,244,246); doc.rect(x,y,cw,ch,'F'); }
      const q=Math.min(cw/f.i.w, ch/f.i.h), w=f.i.w*q, h=f.i.h*q; doc.addImage(f.i.data,'JPEG',x+(cw-w)/2,y+(ch-h)/2,w,h);
      doc.setFont('helvetica','normal'); doc.setFontSize(fs(7)); doc.setTextColor(...P.GR); doc.text(pdfTxt(f.c),x+cw/2,y+ch+3,{align:'center'}); });
  }

  if(fts.length) y+=(fts.length<=3?40:31)*k+6.5;

  // Cupom / comprovante juntos: ocupam o espaço que sobra acima da assinatura, lado a lado, sem cortar nada
  if(img.docs && img.docs.length){
    const ds=img.docs, gap=4, altAss=4.5+19*k+1+10.5*k+2, tc=fs(6.5), lh=tc*0.42;
    const titDoc=compra?'DOCUMENTOS DA COMPRA':'DOCUMENTOS DA REVISÃO';
    const caberEm=(hh)=>ds.map(d=>Math.min(d.i.w*(hh/d.i.h), (CW-gap*(ds.length-1))/ds.length));
    let ch=Math.min(150, fimPag-y-4.5-lh*3-2-altAss);
    if(ch<(k>0.8?100:60)){ doc.addPage(); y=mg.top; ch=Math.min(150, fimPag-y-4.5-lh*3-2-altAss); }
    const ws=caberEm(ch), hs=ds.map((d,j)=>d.i.h*(ws[j]/d.i.w)), hmax=Math.max(...hs);
    const tot=ws.reduce((a,b)=>a+b,0)+gap*(ds.length-1);
    doc.setFont('helvetica','bold'); doc.setFontSize(fs(8)); doc.setTextColor(...P.NAVY); doc.text(titDoc,M,y+3); y+=4.5;
    let x=M+(CW-tot)/2; doc.setFontSize(tc); let capMax=0;
    ds.forEach((d,j)=>{ const w=ws[j], h=hs[j], yy=y+(hmax-h);
      doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2); doc.rect(x-0.4,yy-0.4,w+0.8,h+0.8,'S');
      doc.addImage(d.i.data,'JPEG',x,yy,w,h);
      doc.setFont('helvetica','normal'); doc.setTextColor(...P.GR);
      const ls=doc.splitTextToSize(pdfTxt(d.c), Math.max(w,28)).slice(0,3);
      ls.forEach((t,q)=>doc.text(t,x+w/2,y+hmax+2.6+q*lh,{align:'center'})); capMax=Math.max(capMax,ls.length);
      x+=w+gap; });
    y+=hmax+2+capMax*lh+2;
  }

  // Assinatura do administrador (carimbo digital, ou linha em branco para assinar à mão)
  { const bx=19*k, sw=(CW-10)/3, alt=4.5+bx+1+10.5*k;
    if(y+alt>fimPag+1){ doc.addPage(); y=mg.top; }
    doc.setFont('helvetica','bold'); doc.setFontSize(fs(8)); doc.setTextColor(...P.NAVY); doc.text('ASSINATURA',M,y+3); y+=4.5;
    const x=W-M-sw, yl=y+bx+1, s2=img.sAdm;
    if(s2){ const q=Math.min(sw/s2.w, bx/s2.h), w=s2.w*q, h=s2.h*q; doc.addImage(s2.data,s2.fmt,x+(sw-w)/2,y+(bx-h),w,h); }
    doc.setDrawColor(...P.TXT); doc.setLineWidth(0.3); doc.line(x,yl,x+sw,yl);
    const linha=(t,tam,dy)=>{ t=pdfTxt(t); let f=fs(tam); doc.setFontSize(f); while(doc.getTextWidth(t)>sw && f>5){ f-=0.25; doc.setFontSize(f); } doc.text(t,x+sw/2,yl+dy*k,{align:'center'}); };
    doc.setFont('helvetica','bold'); doc.setTextColor(...P.TXT); if(pagAssinado(r)) linha(r.assinaturaPagNome||'Administrador',8.5,3.6);
    doc.setFont('helvetica','normal'); doc.setTextColor(...P.GR); linha('Administrador',7.5,pagAssinado(r)?6.9:3.6);
    if(pagAssinado(r)) linha(`assinado digitalmente (${ASS_PAG_CURTO[r.assinaturaPagTipo]}), código ${r.assinaturaPagCodigo||''}`,7,9.9);
    y=yl+10.5*k; }

  // Rodapé
  const n=doc.getNumberOfPages(), ger=new Date().toLocaleString('pt-BR');
  for(let i=1;i<=n;i++){ doc.setPage(i); doc.setDrawColor(...(P.br?P.LIN:[229,231,235])); doc.setLineWidth(0.3); doc.line(M,H-9.5,W-M,H-9.5);
    doc.setFont('helvetica','normal'); doc.setFontSize(7); doc.setTextColor(...P.GR);
    doc.text(pdfTxt(`BM Sistemas - Controle de Frota - ${compra?'Despesa de compra':'Revisão'} de ${dataBR(r.data)} - ${m.nome}`),M,H-6);
    doc.text(`Gerado em ${pdfTxt(ger)} - Página ${i}/${n}`,W-M,H-6,{align:'right'}); }
  return doc;
}
async function pdfRegistro(m,r){
  toast('Gerando PDF…',4000);
  const estilo=pdfEstilo(), compra=r.natureza==='compra';
  let blob; try{ blob=await montarPDFRegistro(m,r,{estilo}); }catch(e){ alert('Não foi possível gerar o PDF: '+(e.message||e)); return; }
  const nome=`${compra?'Compra':'Revisao'}-${r.data||hoje()}-${m.nome.replace(/[^\w-]+/g,'-')}.pdf`;
  const file=new File([blob],nome,{type:'application/pdf'}), url=URL.createObjectURL(blob); $('#toast').hidden=true;
  const body=abrir(`PDF da ${compra?'compra':'revisão'} de ${dataBR(r.data)}`, `
    ${pdfEstiloHTML(estilo)}
    <div class="block pdf-ok"><b>📄 ${esc(nome)}</b><br><small>${(blob.size/1024).toFixed(0)} KB · A4 · ${estilo==='branco'?'fundo branco':'colorido'} · pronto para imprimir ou enviar</small></div>
    <div class="stack">
      <button class="btn pri" id="pShare">📤 Compartilhar PDF (WhatsApp, e-mail…)</button>
      <a class="btn dark" id="pDown" href="${url}" download="${esc(nome)}">⬇️ Baixar PDF</a>
      <a class="btn ghost" id="pOpen" href="${url}" target="_blank" rel="noopener">🖨️ Abrir para imprimir</a>
      <button class="btn ghost" id="pVoltar">Voltar</button>
    </div>`);
  pdfEstiloLigar(body, ()=>pdfRegistro(m,r));
  $('#pVoltar',body).onclick=()=>detalhe(m,r);
  if(!(navigator.canShare && navigator.canShare({files:[file]}))) $('#pShare',body).hidden=true;
  $('#pShare',body).onclick=async()=>{ try{ await navigator.share({files:[file], title:`${compra?'Compra':'Revisão'} — ${m.nome}`}); }catch(e){ if(e.name!=='AbortError') toast('Não foi possível compartilhar'); } };
}

/* ---------- Recibo de pagamento (assinatura + PDF, igual à OS) ----------
 * Fica no histórico do equipamento (store 'revisoes', tipo:'recibo').
 * Assinaturas reutilizam os campos da OS para sincronizar com a nuvem:
 * assinaturaResp = quem RECEBE (recebedor) · assinaturaMec = quem PAGA (pagador).
 * O valor fica em 'valor' (não entra no "Total gasto", para não somar duas vezes com a OS). */
const FORMAS_PAG = ['Pix','Dinheiro','Transferência','Cheque','Boleto','Cartão'];
/* Pagador e cidade padrão: repete o último recibo lançado (nada fixo no código). */
function extenso(v){
  v=Math.round((Number(v)||0)*100); const reais=Math.floor(v/100), cent=v%100;
  const U=['','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','quatorze','quinze','dezesseis','dezessete','dezoito','dezenove'];
  const D=['','','vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'];
  const C=['','cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];
  const ate999=(n)=>{ if(n===0) return ''; if(n===100) return 'cem'; const c=Math.floor(n/100), r=n%100, p=[];
    if(c) p.push(C[c]); if(r){ if(r<20) p.push(U[r]); else { p.push(D[Math.floor(r/10)]+(r%10?' e '+U[r%10]:'')); } } return p.join(' e '); };
  const grande=(n)=>{ if(n===0) return 'zero'; const grupos=[]; let x=n; while(x>0){ grupos.push(x%1000); x=Math.floor(x/1000); }
    const nomes=[['',''],['mil','mil'],['milhão','milhões'],['bilhão','bilhões']]; const partes=[];
    for(let i=grupos.length-1;i>=0;i--){ const g=grupos[i]; if(!g) continue; let t = (i===1 && g===1) ? 'mil' : ate999(g)+(i?' '+(g===1?nomes[i][0]:nomes[i][1]):''); partes.push({t,g,i}); }
    return partes.map((p,k)=>{ if(k===0) return p.t; const ult=k===partes.length-1; return ((ult && (p.g<100 || p.g%100===0)) ? ' e ' : ' ')+p.t; }).join(''); };
  const out=[];
  if(reais) out.push(grande(reais)+(reais===1?' real':((reais%1000000===0)?' de reais':' reais')));
  if(cent) out.push(ate999(cent)+(cent===1?' centavo':' centavos'));
  return out.length ? out.join(' e ') : 'zero reais';
}
async function ultimoRecibo(){ const all=(await getAll('revisoes')).filter(x=>x.tipo==='recibo'); return all.sort((a,b)=>(b.criadoEm||0)-(a.criadoEm||0))[0]||{}; }
async function proximoNumeroRecibo(){ const all=await getAll('revisoes'); return all.filter(x=>x.tipo==='recibo').reduce((mx,x)=>Math.max(mx,Number(x.numero)||0),0)+1; }
/* Pagador padrão de um recibo novo: o nome do administrador logado. O campo continua editável. */
const pagadorPadrao = ()=> (window.Cloud && Cloud.isEnabled && Cloud.isEnabled() && Cloud.isAdmin && Cloud.isAdmin() && Cloud.nomeUsuario && Cloud.nomeUsuario()) || '';
async function formRecibo(m, r, pre){
  if(!podeLancar()) return;
  const ed=!!r; r=r||{...(pre||{})};
  const numPrev = ed ? r.numero : await proximoNumeroRecibo();
  const ult = ed ? {} : await ultimoRecibo();
  const body = abrir(ed?`Editar recibo ${pad4(r.numero)}`:`Novo recibo — ${m.nome}`, `
    <form id="fRec" autocomplete="off" novalidate>
      <div class="os-head">${m.foto?`<img ${imgAttr(m.foto)} alt="">`:''}<div><small>Recibo de pagamento</small><b>Nº ${pad4(numPrev)}</b><span>${esc(m.nome)}${m.placa?' · '+esc(m.placa):''}</span></div></div>
      <div class="grid2">
        <label class="f"><span>Valor (R$) <em class="req">*</em></span><input class="in" name="valor" inputmode="decimal" placeholder="0,00" value="${r.valor?esc(Number(r.valor).toFixed(2).replace('.',',')):''}"></label>
        <label class="f"><span>Data</span><input class="in" type="date" name="data" value="${esc(r.data||hoje())}"></label>
      </div>
      <p class="note" id="rExt"></p>
      <label class="f"><span>Recebedor (quem recebe o dinheiro) <em class="req">*</em></span><input class="in" name="recebedor" list="dlMecR" placeholder="Nome de quem recebeu" value="${esc(r.recebedor||'')}"><datalist id="dlMecR"></datalist></label>
      <label class="f"><span>CPF do recebedor</span><input class="in" name="recebedorDoc" inputmode="numeric" placeholder="opcional" value="${esc(r.recebedorDoc||'')}"></label>
      <label class="f"><span>Pagador (quem paga)</span><input class="in" name="pagador" placeholder="Nome de quem paga" value="${esc(r.pagador||pagadorPadrao()||ult.pagador||donoDe(m))}"></label>
      <label class="f"><span>Referente a <em class="req">*</em></span><textarea class="in" name="referente" rows="2" placeholder="Ex.: mão de obra na troca da embreagem">${esc(r.referente||'')}</textarea></label>
      <div class="grid2">
        <label class="f"><span>Forma de pagamento</span><select class="in" name="forma">${FORMAS_PAG.map(x=>`<option ${ (r.forma||'Pix')===x?'selected':''}>${x}</option>`).join('')}</select></label>
        <label class="f"><span>OS relacionada <em>(nº)</em></span><input class="in" name="osRef" inputmode="numeric" placeholder="opcional" value="${esc(r.osRef?String(r.osRef):'')}"></label>
      </div>
      <label class="f"><span>Cidade</span><input class="in" name="cidade" placeholder="Cidade - UF" value="${esc(r.cidade||ult.cidade||'')}"></label>
      <label class="f"><span>Observações</span><textarea class="in" name="obs" rows="2" placeholder="opcional">${esc(r.observacoes||'')}</textarea></label>
      <h3 class="sec">Comprovante</h3>
      <div class="photo-pick" id="pComp"></div>
      <h3 class="sec">Assinaturas</h3>
      <label class="f" style="margin-bottom:6px"><span>Assinatura de quem recebe</span></label>
      <div class="sigwrap" id="sigRec"></div>
      <label class="f" style="margin-bottom:6px"><span>Assinatura de quem paga <em>(opcional)</em></span></label>
      ${pagAssinado(r)?`<p class="note">Pagador já assinou digitalmente (${esc(ASS_PAG_MODO[r.assinaturaPagTipo])}). Ela continua valendo se você só colher a assinatura de quem recebeu ou anexar comprovante; se mudar os dados do recibo, ela sai.</p>`:''}
      <div class="sigwrap" id="sigPag"></div>
      <br><button class="btn pri" type="submit">💾 Salvar recibo</button>
    </form>`);
  fillMecanicos($('#dlMecR',body));
  const f=$('#fRec',body);
  const pComp = photoPicker($('#pComp',body),{multi:true, initial:r.fotosMaquina||[], label:'Câmera'});
  const sRec = sigPad($('#sigRec',body), r.assinaturaResp);
  const sPag = sigPad($('#sigPag',body), r.assinaturaMec);
  const ext=()=>{ const v=parseValor(f.valor.value); $('#rExt',body).textContent = v ? `${brl(v)} (${extenso(v)})` : ''; };
  f.valor.oninput=ext; ext();
  f.onsubmit=async(e)=>{
    e.preventDefault();
    const valor=parseValor(f.valor.value);
    if(!valor){ toast('Informe o valor'); f.valor.focus(); return; }
    if(!f.recebedor.value.trim()){ toast('Informe quem recebeu'); f.recebedor.focus(); return; }
    if(!f.referente.value.trim()){ toast('Informe a que se refere o pagamento'); f.referente.focus(); return; }
    if(sRec.vazio() && !confirm('O recibo está sem a assinatura de quem recebeu. Salvar mesmo assim?')) return;
    const numero = ed ? r.numero : await proximoNumeroRecibo();
    const obj={...r, id:r.id||uid(), tipo:'recibo', numero, maquinaId:m.id, data:f.data.value||hoje(), valor,
      recebedor:f.recebedor.value.trim(), recebedorDoc:f.recebedorDoc.value.trim(), pagador:f.pagador.value.trim(),
      referente:f.referente.value.trim(), forma:f.forma.value, osRef:parseInt(f.osRef.value,10)||null, cidade:f.cidade.value.trim(),
      observacoes:f.obs.value.trim(), fotosMaquina:pComp.get(), assinaturaResp:await sRec.get(), assinaturaMec:await sPag.get(),
      criadoEm:r.criadoEm||Date.now(), atualizadoEm:Date.now()};
    // a assinatura digital do pagador vale para o conteúdo do recibo: sai se algum dado mudar (assinar ou anexar comprovante não muda o conteúdo)
    if(ed && pagAssinado(r) && ['data','valor','recebedor','recebedorDoc','pagador','referente','forma','osRef','cidade','observacoes'].some(k=>String(obj[k]??'')!==String(r[k]??''))){
      if(!confirm('Este recibo tem a assinatura digital do pagador. Ao salvar a alteração nos dados ela sai, e é preciso assinar de novo. Continuar?')) return;
      for(const k of ASS_PAG_CAMPOS) delete obj[k];
    }
    try{ await saveRecord('revisoes',obj); }catch(err){ alert('Erro ao salvar: '+err); return; }
    toast(ed?`Recibo ${pad4(numero)} atualizado ✔`:`Recibo ${pad4(numero)} salvo ✔`);
    await refresh(); detalheRecibo(m,obj);
  };
}
/* ---------- Assinatura digital do pagador no recibo ----------
 * Fica só em campos do recibo: assinaturaPagTipo, assinaturaPagNome, assinaturaPagEm e assinaturaPagCodigo.
 * O carimbo é desenhado na hora, a partir deles (não há imagem guardada).
 * Tipos: 'pin' = o administrador digitou o PIN no app; 'comando' = o administrador mandou assinar e o registro foi gravado fora do app.
 * O carimbo sempre diz qual dos dois foi. Alterar o recibo tira a assinatura. */
const ASS_PAG_CAMPOS = ['assinaturaPagTipo','assinaturaPagNome','assinaturaPagEm','assinaturaPagCodigo'];
const ASS_PAG_MODO = {pin:'confirmado com PIN', comando:'por comando'};
const ASS_PAG_CURTO = {pin:'PIN', comando:'por comando'};
const pagAssinado = (r)=> !!(r && ASS_PAG_MODO[r.assinaturaPagTipo]);
async function codigoAssinatura(dado){
  let c='';
  try{ const h=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dado)); c=Array.from(new Uint8Array(h)).slice(0,4).map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase(); }
  catch(_){ c=Math.random().toString(16).slice(2,10).toUpperCase(); }
  return c.slice(0,4)+'-'+c.slice(4,8);
}
async function carimboPagador(r){
  const W=900,H=300, cv=document.createElement('canvas'); cv.width=W; cv.height=H; const c=cv.getContext('2d');
  const nome=r.assinaturaPagNome||'Administrador';
  c.fillStyle='#fff'; c.fillRect(0,0,W,H);
  c.strokeStyle='#14284b'; c.lineWidth=6; c.strokeRect(8,8,W-16,H-16);
  c.fillStyle='#14284b'; c.font='bold 34px Helvetica, Arial, sans-serif'; c.fillText('✔ ASSINADO DIGITALMENTE', 36, 66);
  c.fillStyle='#000'; let px=58; do{ c.font=`italic bold ${px}px Georgia, "Times New Roman", serif`; if(c.measureText(nome).width<=W-72) break; px-=2; }while(px>24);
  c.fillText(nome, 36, 148);
  c.fillStyle='#333'; c.font='26px Helvetica, Arial, sans-serif';
  c.fillText(`Administrador · BM Sistemas · ${ASS_PAG_MODO[r.assinaturaPagTipo]}`, 36, 200);
  c.fillText(`${dtBR(r.assinaturaPagEm)} · código ${r.assinaturaPagCodigo||''}`, 36, 244);
  c.fillStyle='#f2b705'; c.fillRect(36, 262, 240, 8);
  return await new Promise(res=>cv.toBlob(res,'image/png'));
}
async function formAssinarAdm(m, rv){
  const r = await getOne('revisoes', rv.id) || rv;
  if(!souAdmin() || pagAssinado(r) || !(window.Cloud&&Cloud.isEnabled&&Cloud.isEnabled())) return;
  const nome=(Cloud.nomeUsuario&&Cloud.nomeUsuario())||'Administrador';
  const rec=r.tipo==='recibo', compra=r.natureza==='compra';
  const oque = rec ? `Recibo ${pad4(r.numero)}` : `${compra?'Compra':'Revisão'} de ${dataBR(r.data)}`;
  const voltar=(x)=> rec ? detalheRecibo(m,x) : detalhe(m,x);
  const body=abrir(`Assinar ${rec?'recibo '+pad4(r.numero):(compra?'compra':'revisão')+' de '+dataBR(r.data)}`, `
    <div class="block"><small>${esc(m.nome)}</small><b>${esc(oque)}</b>${rec?' · '+brl(r.valor):''}<br>${esc(rec ? (r.recebedor||'—')+' · '+(r.referente||'') : String(r.trocado||'').split('\n')[0])}</div>
    <p class="note">Sua assinatura digital sai ${rec?'no campo do pagador':'no fim do documento'} como <b>${esc(nome)}</b> — "Assinado digitalmente", com data, hora e código.${rec?' A assinatura de quem recebeu não muda.':''}</p>
    <input class="in" id="arPin" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Seu PIN">
    <div class="stack mt8"><button class="btn pri" id="arOk">🔐 Assinar com PIN</button><button class="btn ghost" id="arVoltar">Voltar</button></div>`);
  $('#arVoltar',body).onclick=()=>voltar(r);
  $('#arOk',body).onclick=async e=>{
    const pin=$('#arPin',body).value.trim(); if(!/^\d{4,6}$/.test(pin)){ toast('Digite o PIN (4 a 6 dígitos)'); return; }
    const bt=e.target; bt.disabled=true; bt.textContent='Conferindo PIN…';
    try{ await Cloud.unlockValores(pin); }catch(err){ bt.disabled=false; bt.textContent='🔐 Assinar com PIN'; toast(err.message||String(err)); return; }
    const quando=agoraLocal(), email=(Cloud.getUser&&Cloud.getUser()?.email)||'';
    const obj={...r, assinaturaPagTipo:'pin', assinaturaPagNome:nome, assinaturaPagEm:quando, assinaturaPagCodigo:await codigoAssinatura(`${r.id}|pag|${email}|${quando}|pin`)};
    try{ await saveRecord('revisoes',obj); }catch(err){ alert('Erro ao salvar: '+err); return; }
    toast(`${oque} assinad${rec?'o':'a'} ✔`); await refresh(); voltar(obj);
  };
}
const formAssinarRecibo = formAssinarAdm;
async function detalheRecibo(m,r){
  const comp=(r.fotosMaquina||[]);
  const assPag=pagAssinado(r) ? await carimboPagador(r) : r.assinaturaMec;
  const podeAssinar=souAdmin() && !pagAssinado(r) && !!(window.Cloud&&Cloud.isEnabled&&Cloud.isEnabled());
  const body=abrir(`Recibo ${pad4(r.numero)} — ${m.nome}`, `
    <div class="rec-valor"><small>Valor recebido</small><b>${brl(r.valor)}</b><span>${esc(extenso(r.valor))}</span></div>
    <dl class="kv">
      <div><dt>Data</dt><dd>${dataBR(r.data)}</dd></div>
      <div><dt>Recebedor</dt><dd>${esc(r.recebedor||'—')}${r.recebedorDoc?`<br><small>${esc(r.recebedorDoc)}</small>`:''}</dd></div>
      <div><dt>Pagador</dt><dd>${esc(r.pagador||'—')}</dd></div>
      <div><dt>Forma</dt><dd>${esc(r.forma||'—')}</dd></div>
      ${r.osRef?`<div><dt>OS</dt><dd>${pad4(r.osRef)}</dd></div>`:''}
    </dl>
    <div class="block"><small>Referente a</small>${esc(r.referente||'—')}</div>
    ${r.observacoes?`<div class="block"><small>Observações</small>${esc(r.observacoes)}</div>`:''}
    ${comp.length?`<div class="gallery">${comp.map((b,i)=>`<figure><img ${imgAttr(b)} alt="Comprovante ${i+1}"><figcaption>Comprovante ${i+1}</figcaption></figure>`).join('')}</div>`:''}
    <div class="sigs">${[[r.assinaturaResp,'Recebedor',r.recebedor],[assPag,pagAssinado(r)?`Pagador · assinado digitalmente (${ASS_PAG_CURTO[r.assinaturaPagTipo]})`:'Pagador',r.pagador]].map(([b,t,n])=>`<div>${b?`<img ${imgAttr(b)} alt="">`:'<div class="nosig">sem assinatura</div>'}<span>${esc(n||'—')}</span><small>${t}</small></div>`).join('')}</div>
    <div class="stack">
      ${podeAssinar?`<button class="btn pri" id="bAssPag">🔐 Assinar com PIN (pagador)</button>`:''}
      <button class="btn ${podeAssinar?'ghost':'pri'}" id="bPDF">📄 Gerar PDF</button>
      <button class="btn dark" id="bShare">📤 Compartilhar resumo</button>
      <button class="btn ghost" id="bDocsRec">📁 Documentos deste recibo${nDocsDe(m,r)?` (${nDocsDe(m,r)})`:''}</button>
      <div class="btn-row"><button class="btn ghost" id="bEdit">✎ Editar</button><button class="btn danger" id="bDel">🗑️ Excluir</button></div>
    </div>`);
  body.querySelectorAll('.gallery img').forEach(i=>i.onclick=()=>verFoto(i.src));
  $('#bPDF',body).onclick=()=>pdfRecibo(m,r);
  if($('#bAssPag',body)) $('#bAssPag',body).onclick=()=>formAssinarRecibo(m,r);
  $('#bDocsRec',body).onclick=()=>listaArquivos(m, r);
  $('#bShare',body).onclick=()=>compartilharTexto(resumoRecibo(m,r), 'Recibo '+pad4(r.numero));
  if(!podeLancar()) body.querySelector('#bEdit')?.closest('.btn-row')?.remove();
  else if(!souAdmin()) body.querySelector('#bDel')?.remove();
  if(podeLancar()) $('#bEdit',body).onclick=()=>formRecibo(m,r);
  if(souAdmin()) $('#bDel',body).onclick=async()=>{ if(!confirm(`Excluir o recibo ${pad4(r.numero)}? Isso não pode ser desfeito.`)) return; await deleteRecord('revisoes',r.id); fechar(); toast('Recibo excluído'); refresh(); };
}
function resumoRecibo(m,r){
  return [`🧾 *Recibo ${pad4(r.numero)}*`, `💰 ${brl(r.valor)} (${extenso(r.valor)})`, `👤 Recebedor: ${r.recebedor||'—'}`, `🏢 Pagador: ${r.pagador||'—'}`,
    `📅 ${dataBR(r.data)} · ${r.forma||''}`, `🚜 ${m.nome}${m.placa?' · '+m.placa:''}`, '', '*Referente a:* '+(r.referente||'—')].join('\n');
}
async function montarPDFRecibo(m, r, opts){
  const jsPDF = await ensurePDF();
  const doc = new jsPDF({unit:'mm', format:'a4', compress:true});
  const W=210, H=297, M=14, CW=W-2*M;
  const P=pdfPaleta((opts&&opts.estilo)||pdfEstilo()), NAVY=P.NAVY, AMB=P.AMB, GR=P.GR;
  const [logo, foto, sRec, sPag] = await Promise.all([imgData('icons/icon-192.png',192,'image/png'), imgData(m.foto,900), imgData(r.assinaturaResp,900,'image/png'), imgData(pagAssinado(r) ? await carimboPagador(r) : r.assinaturaMec,900,'image/png')]);
  let y=pdfCabecalho(doc, P, 1, {M, logo, sub:'Controle de Frota - Recibo de Pagamento', titulo:'RECIBO', numero:r.numero, t:{hb:27, logo:18, f1:17, f2:9, f3:12, f4:20}})+3;
  // equipamento: foto à esquerda e dados à direita, no mesmo padrão da OS
  { const veic=isVeic(m), T=(v)=>pdfTxt(v||'-'), bw=46, tx=foto ? M+bw+3 : M;
    const eq=[ veic ? ['Equipamento',T(m.nome),'Placa',T(m.placa)] : ['Equipamento',{content:T(m.nome),colSpan:3}],
      ['Modelo / tipo',{content:T(m.tipo||CATS[m.categoria]?.nome),colSpan:3}],
      [veic?'Chassi':'Nº de série',T(veic?m.chassi:m.serie),'Ano',T(m.ano)],
      ['Pagamento',T(r.forma),'OS',r.osRef?pad4(r.osRef):'-']];
    doc.autoTable({startY:y, margin:{left:tx,right:M}, theme:'grid', body:eq,
      styles:{fontSize:9, cellPadding:1.6, lineColor:P.LIN, lineWidth:0.2, textColor:P.TXT, valign:'middle'},
      columnStyles:{0:{fontStyle:'bold', fillColor:P.ROT, cellWidth:28}, 2:{fontStyle:'bold', fillColor:P.ROT, cellWidth:16}, 3:{cellWidth:36}}});
    const fim=doc.lastAutoTable.finalY, bh=fim-y;
    if(foto){ doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2);
      if(P.br) doc.rect(M,y,bw,bh,'S'); else { doc.setFillColor(243,244,246); doc.rect(M,y,bw,bh,'FD'); }
      const q=Math.min((bw-1)/foto.w,(bh-1)/foto.h), w=foto.w*q, h=foto.h*q; doc.addImage(foto.data,'JPEG',M+(bw-w)/2,y+(bh-h)/2,w,h); }
    y=fim+6; }
  // caixa do valor
  if(P.br){ doc.setDrawColor(0,0,0); doc.setLineWidth(0.4); doc.roundedRect(W-M-70,y,70,16,2,2,'S'); }
  else { doc.setFillColor(254,243,199); doc.setDrawColor(...AMB); doc.roundedRect(W-M-70,y,70,16,2,2,'FD'); }
  doc.setTextColor(...NAVY); doc.setFont('helvetica','bold'); doc.setFontSize(9); doc.text('VALOR',W-M-66,y+5.5);
  doc.setFontSize(16); doc.text(pdfTxt(brl(r.valor)).replace(/ /g,' '),W-M-4,y+12,{align:'right'});
  y+=26;
  // texto corrido
  const docTxt = r.recebedorDoc ? `, CPF ${r.recebedorDoc},` : '';
  const txt = `Eu, ${r.recebedor||'________________'}${docTxt} declaro que recebi de ${r.pagador||'________________'} a importância de ${brl(r.valor).replace(/ /g,' ')} (${extenso(r.valor)}), referente a ${r.referente||'________________'}.`;
  doc.setFont('helvetica','normal'); doc.setFontSize(12); doc.setTextColor(...P.TXT);
  const linhas=doc.splitTextToSize(pdfTxt(txt), CW); doc.text(linhas, M, y, {lineHeightFactor:1.6}); y+=linhas.length*12*0.3528*1.6+6;
  doc.text(pdfTxt('Para clareza, firmo o presente recibo, dando plena e geral quitação do valor acima.'), M, y); y+=12;
  // observações (forma de pagamento, equipamento e OS já estão no quadro de cima)
  if(r.observacoes){ doc.autoTable({startY:y, margin:{left:M,right:M}, theme:'grid', body:[['Observações',pdfTxt(r.observacoes)]],
    styles:{fontSize:10, cellPadding:2, lineColor:P.LIN, lineWidth:0.2, textColor:P.TXT},
    columnStyles:{0:{fontStyle:'bold', fillColor:P.ROT, cellWidth:45}}});
    y=doc.lastAutoTable.finalY+12; } else y+=4;
  const [a,mm,d]=(r.data||hoje()).split('-'); const MESES=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  doc.setFontSize(11); doc.text(pdfTxt(`${r.cidade?r.cidade+', ':''}${Number(d)} de ${MESES[Number(mm)-1]} de ${a}.`), W-M, y, {align:'right'}); y+=16;
  // assinaturas
  if(y+44>H-14){ doc.addPage(); y=24; }
  const sw=(CW-14)/2;
  const extraPag=pagAssinado(r) ? `${r.assinaturaPagNome||'Administrador'} - assinado digitalmente (${ASS_PAG_CURTO[r.assinaturaPagTipo]}), código ${r.assinaturaPagCodigo||''}` : '';
  [[sRec,r.recebedor,'Recebedor'+(r.recebedorDoc?' - '+r.recebedorDoc:''),''],[sPag,r.pagador,'Pagador',extraPag]].forEach(([s,nome,papel,extra],k)=>{
    const x=M+k*(sw+14);
    if(s){ const bh2=24, k2=Math.min(sw/s.w, bh2/s.h), w=s.w*k2, h=s.h*k2; doc.addImage(s.data,s.fmt,x+(sw-w)/2,y+(bh2-h),w,h); }
    doc.setDrawColor(...P.TXT); doc.setLineWidth(0.3); doc.line(x,y+26,x+sw,y+26);
    doc.setFont('helvetica','bold'); doc.setFontSize(10); doc.setTextColor(...P.TXT); doc.text(pdfTxt(nome||'________________________'),x+sw/2,y+31,{align:'center'});
    doc.setFont('helvetica','normal'); doc.setFontSize(8.5); doc.setTextColor(...GR); doc.text(pdfTxt(papel),x+sw/2,y+35.5,{align:'center'});
    if(extra){ const t=pdfTxt(extra); let f=7.5; doc.setFontSize(f); while(doc.getTextWidth(t)>sw && f>5){ f-=0.25; doc.setFontSize(f); } doc.text(t,x+sw/2,y+39.5,{align:'center'}); }
  });
  y+=44;
  // comprovantes
  const comps=(await Promise.all((r.fotosMaquina||[]).slice(0,3).map(b=>imgData(b,1000)))).filter(Boolean);
  if(comps.length){
    // comprovante encolhe para caber na mesma página; só vai para outra se sobrar menos de 38 mm
    let ch=70; const cw=(CW-8)/3, livre=H-14-y-6;
    if(livre<ch){ if(livre>=38) ch=livre; else { doc.addPage(); y=20; } }
    doc.setFont('helvetica','bold'); doc.setFontSize(9); doc.setTextColor(...NAVY); doc.text('COMPROVANTE',M,y); y+=4;
    comps.forEach((c,k)=>{ const x=M+k*(cw+4);
      if(P.br){ doc.setDrawColor(...P.LIN); doc.setLineWidth(0.2); doc.rect(x,y,cw,ch,'S'); } else { doc.setFillColor(243,244,246); doc.rect(x,y,cw,ch,'F'); }
      const s2=Math.min(cw/c.w, ch/c.h), w=c.w*s2, h=c.h*s2; doc.addImage(c.data,'JPEG',x+(cw-w)/2,y+(ch-h)/2,w,h); });
  }
  const n=doc.getNumberOfPages(), ger=new Date().toLocaleString('pt-BR');
  for(let i=1;i<=n;i++){ doc.setPage(i); doc.setDrawColor(...(P.br?P.LIN:[229,231,235])); doc.setLineWidth(0.3); doc.line(M,H-10,W-M,H-10);
    doc.setFont('helvetica','normal'); doc.setFontSize(7.5); doc.setTextColor(...GR);
    doc.text(pdfTxt(`BM Sistemas - Recibo ${pad4(r.numero)} - ${m.nome}`),M,H-6);
    doc.text(`Gerado em ${pdfTxt(ger)} - Página ${i}/${n}`,W-M,H-6,{align:'right'}); }
  return doc.output('blob');
}
async function pdfRecibo(m,r){
  toast('Gerando PDF…',4000);
  const estilo=pdfEstilo();
  let blob; try{ blob=await montarPDFRecibo(m,r,{estilo}); }catch(e){ alert('Não foi possível gerar o PDF: '+(e.message||e)); return; }
  const nome=`Recibo-${pad4(r.numero)}-${(r.recebedor||m.nome).replace(/[^\w-]+/g,'-')}.pdf`;
  const file=new File([blob],nome,{type:'application/pdf'}), url=URL.createObjectURL(blob); $('#toast').hidden=true;
  const body=abrir(`PDF do recibo ${pad4(r.numero)}`, `
    ${pdfEstiloHTML(estilo)}
    <div class="block pdf-ok"><b>📄 ${esc(nome)}</b><br><small>${(blob.size/1024).toFixed(0)} KB · A4 · ${estilo==='branco'?'fundo branco':'colorido'} · pronto para imprimir ou enviar</small></div>
    <div class="stack">
      <button class="btn pri" id="pShare">📤 Compartilhar PDF (WhatsApp, e-mail…)</button>
      <a class="btn dark" href="${url}" download="${esc(nome)}">⬇️ Baixar PDF</a>
      <a class="btn ghost" href="${url}" target="_blank" rel="noopener">🖨️ Abrir para imprimir</a>
    </div>`);
  pdfEstiloLigar(body, ()=>pdfRecibo(m,r));
  if(!(navigator.canShare && navigator.canShare({files:[file]}))) $('#pShare',body).hidden=true;
  $('#pShare',body).onclick=async()=>{ try{ await navigator.share({files:[file], title:`Recibo ${pad4(r.numero)}`}); }catch(e){ if(e.name!=='AbortError') toast('Não foi possível compartilhar'); } };
}

/* ---------- equipamentos ---------- */
function formMaquina(m, preset){
  const ed=!!m; m=m||{medidor:'h', categoria:'carregadeira', ...(preset||{})};
  let docs = (m.docs ? m.docs.map(d=>({...d})) : docsPadrao(m.categoria));
  const body=abrir(ed?'Editar equipamento':'Novo equipamento', `
    <form id="fMaq" autocomplete="off">
      <label class="f"><span>Nome (aparece na aba)</span><input class="in" name="nome" required placeholder="Ex.: Caterpillar 924" value="${esc(m.nome||'')}"></label>
      <label class="f"><span>Categoria <em>(define o checklist da OS)</em></span><select class="in" name="categoria">${[['veiculo','Frota — veículos'],['maquina','Frota — máquinas'],['fabrica','Fábrica']].map(([g,t])=>`<optgroup label="${t}">${Object.entries(CATS).filter(([,v])=>v.grupo===g).map(([k,v])=>`<option value="${k}" ${m.categoria===k?'selected':''}>${esc(v.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div class="grid2">
        <label class="f"><span>Proprietário</span><input class="in" name="dono" list="dlDonos" placeholder="Nome do dono" value="${esc(donoDe(m))}"><datalist id="dlDonos">${donosCadastrados().map(d=>`<option value="${esc(d)}">`).join('')}</datalist></label>
        <label class="f"><span>Situação</span><select class="in" name="situacao">${Object.entries(SITUACOES).map(([k,v])=>`<option value="${k}" ${situacaoDe(m)===k?'selected':''}>${v}</option>`).join('')}</select></label>
      </div>
      <label class="f"><span>Modelo / descrição curta</span><input class="in" name="tipo" placeholder="Ex.: Pá carregadeira • Amarela" value="${esc(m.tipo||'')}"></label>
      <div class="grid2">
        <label class="f"><span>Ano</span><input class="in" name="ano" inputmode="numeric" placeholder="Ex.: 2012" value="${esc(m.ano||'')}"></label>
        <label class="f only-maq"><span>Nº de série</span><input class="in" name="serie" placeholder="Nº de série / PIN" value="${esc(m.serie||'')}"></label>
        <label class="f only-veic"><span>Placa</span><input class="in" name="placa" placeholder="ABC1D23" value="${esc(m.placa||'')}" style="text-transform:uppercase"></label>
      </div>
      <label class="f only-veic"><span>Renavam</span><input class="in" name="renavam" inputmode="numeric" placeholder="Nº do Renavam" value="${esc(m.renavam||'')}"></label>
      <label class="f only-veic"><span>Chassi</span><input class="in" name="chassi" placeholder="Nº do chassi" value="${esc(m.chassi||'')}" style="text-transform:uppercase"></label>
      <label class="f"><span>Descrição</span><textarea class="in" name="descricao" rows="2" placeholder="Cor, observações…">${esc(m.descricao||'')}</textarea></label>
      <details class="f"><summary style="cursor:pointer;font-weight:600;padding:6px 0">Ficha técnica (dados do documento)${fichaDe(m).length?` · ${fichaDe(m).length} preenchidos`:''}</summary>
        <div class="grid2">${FICHA.map(([k,r])=>`<label class="f"><span>${esc(r)}</span><input class="in" name="ficha_${k}" value="${esc((m.ficha&&m.ficha[k])||'')}"></label>`).join('')}</div>
      </details>
      <div class="grid2">
        <label class="f"><span>Controle por</span><select class="in" name="medidor"><option value="h" ${m.medidor!=='km'?'selected':''}>Horímetro (h)</option><option value="km" ${m.medidor==='km'?'selected':''}>Hodômetro (km)</option></select></label>
        <label class="f"><span>Leitura atual</span><input class="in" name="leituraAtual" inputmode="decimal" placeholder="opcional" value="${esc(fmtNum(m.leituraAtual))}"></label>
      </div>
      <h3 class="sec">Documentos e vencimentos</h3>
      <p class="note">Preencha a <b>data de vencimento</b> e/ou a <b>próxima leitura</b> (horas ou km). O status é automático; se precisar, force <b>Em dia</b> ou <b>Vencido</b>.</p>
      <div id="docEd"></div>
      <div class="chips" id="docSug"></div>
      <button type="button" class="btn ghost" id="docAdd">＋ Adicionar item</button>
      <h3 class="sec">Foto</h3>
      <div class="photo-pick" id="pFoto"></div><br>
      <button class="btn pri" type="submit">💾 Salvar equipamento</button>
      ${ed&&souAdmin()?`<br><button type="button" class="btn danger" id="bDelM">🗑️ Remover equipamento</button>`:''}
    </form>`);
  const f=$('#fMaq',body);
  const tog=()=>{ const v=isVeic({categoria:f.categoria.value}); body.querySelectorAll('.only-veic').forEach(e=>e.hidden=!v); body.querySelectorAll('.only-maq').forEach(e=>e.hidden=v); };
  f.categoria.onchange=()=>{ tog(); if(!ed && !docs.some(d=>d.vence||d.prox)){ docs=docsPadrao(f.categoria.value); } renderDocs(); };
  tog();

  function renderDocs(){
    $('#docEd',body).innerHTML = docs.map((d,i)=>`<div class="doc-ed" data-i="${i}">
      <div class="de-top"><input class="in" data-k="nome" value="${esc(d.nome)}" placeholder="Item (ex.: Seguro)"><button type="button" class="pc-rm" aria-label="Remover">✕</button></div>
      <div class="de-row"><label><small>Vence em</small><input class="in" type="date" data-k="vence" value="${esc(d.vence||'')}"></label>
      <label><small>Próx. leitura</small><input class="in" data-k="prox" inputmode="decimal" placeholder="h / km" value="${esc(fmtNum(d.prox))}"></label>
      <label><small>Status</small><select class="in" data-k="override"><option value="">Automático</option><option value="ok" ${d.override==='ok'?'selected':''}>Em dia</option><option value="vencido" ${d.override==='vencido'?'selected':''}>Vencido</option><option value="na" ${d.override==='na'?'selected':''}>Não possui</option></select></label></div>
      <input class="in sm mt8" data-k="obs" placeholder="Observação (nº, órgão, situação…)" value="${esc(d.obs||'')}">
      <div class="de-anexo mt8">${d.anexo?`<span class="chip">📎 ${esc(d.anexoNome||'anexo')}</span> <button type="button" class="chip" data-rmanexo>✕ tirar anexo</button>`:`<label class="chip">📎 Anexar PDF ou foto<input type="file" accept="${ACEITA_ARQ}" data-anexoin hidden></label>`}</div></div>`).join('') || `<p class="note">Nenhum item.</p>`;
    const faltam=nomesPadrao({categoria:f.categoria.value, nome:f.nome.value, tipo:f.tipo.value}).filter(n=>!docs.some(d=>d.nome.trim().toLowerCase()===n.toLowerCase()));
    $('#docSug',body).innerHTML = faltam.length ? `<small class="sug-t">Itens padrão que faltam:</small>`+faltam.map(n=>`<button type="button" class="chip" data-sug="${esc(n)}">＋ ${esc(n)}</button>`).join('') : '';
    $('#docSug',body).querySelectorAll('[data-sug]').forEach(b=>b.onclick=()=>{ docs.push({id:uid(),nome:b.dataset.sug,vence:'',prox:null,override:'',obs:''}); renderDocs(); });
    $('#docEd',body).querySelectorAll('.doc-ed').forEach(el=>{ const i=+el.dataset.i;
      el.querySelectorAll('[data-k]').forEach(inp=>inp.oninput=inp.onchange=()=>{ const k=inp.dataset.k; docs[i][k]= k==='prox'?parseBR(inp.value):inp.value; });
      el.querySelector('.pc-rm').onclick=()=>{ docs.splice(i,1); renderDocs(); };
      const ai=el.querySelector('[data-anexoin]'); if(ai) ai.onchange=async()=>{ const fl=ai.files&&ai.files[0]; if(!fl) return;
        if(fl.size>10*1024*1024){ toast('Arquivo maior que 10 MB'); return; }
        const item=docs[i]; let arq; try{ arq=await prepararArquivo(fl); }catch(err){ alert(err.message||String(err)); ai.value=''; return; }
        item.anexo=arq.blob; item.anexoNome=arq.nome; item.anexoTipo=arq.tipo; renderDocs(); };
      const ar=el.querySelector('[data-rmanexo]'); if(ar) ar.onclick=()=>{ if(!confirm('Tirar o anexo deste item?')) return; docs[i].anexo=null; docs[i].anexoNome=''; docs[i].anexoTipo=''; renderDocs(); }; });
  }
  renderDocs();
  $('#docAdd',body).onclick=()=>{ docs.push({id:uid(),nome:'',vence:'',prox:null,override:'',obs:''}); renderDocs(); const l=$('#docEd',body).querySelectorAll('.doc-ed'); l[l.length-1]?.querySelector('input')?.focus(); };
  const pf=photoPicker($('#pFoto',body),{multi:false, initial:m.foto?[m.foto]:[], label:'Câmera'});
  f.onsubmit=async e=>{
    e.preventDefault(); const foto=pf.get()[0]||null; const veic=isVeic({categoria:f.categoria.value});
    const dono = f.dono.value.trim();
    const ficha={}; FICHA.forEach(([k])=>{ const v=(f['ficha_'+k]?.value||'').trim(); if(v) ficha[k]=v; });
    const obj={...m, id:m.id||('m-'+uid()), dono, ficha, situacao:f.situacao.value, nome:f.nome.value.trim(), categoria:f.categoria.value, tipo:f.tipo.value.trim(), descricao:f.descricao.value.trim(),
      ano:f.ano.value.trim(), serie:veic?(m.serie||''):f.serie.value.trim(), placa:veic?f.placa.value.trim().toUpperCase():(m.placa||''), chassi:veic?f.chassi.value.trim().toUpperCase():(m.chassi||''), renavam:veic?f.renavam.value.trim():(m.renavam||''),
      medidor:f.medidor.value, leituraAtual:parseLeitura(f.leituraAtual.value), foto,
      docs:docs.filter(d=>d.nome.trim()).map(d=>({...d, nome:d.nome.trim()})),
      ordem: m.ordem ?? (Math.max(-1,...maquinas.map(x=>x.ordem??0))+1)};
    if(foto!==m.foto) obj.credito=null;
    await saveRecord('maquinas',await comDocumentosEnviados(obj)); fechar(); toast('Equipamento salvo ✔'); await loadMaquinas(); await calcAlertas(); selecionar(obj.id);
  };
  if(ed && souAdmin()) $('#bDelM',body).onclick=async()=>{
    const n=(await revsOf(m.id)).length;
    if(!confirm(`Remover "${m.nome}"${n?` e seus ${n} registros (OS/revisões)`:''}? Isso não pode ser desfeito.`)) return;
    for(const r of await revsOf(m.id)) await deleteRecord('revisoes',r.id);
    await deleteRecord('maquinas',m.id); fechar(); await loadMaquinas(); await calcAlertas(); toast('Equipamento removido');
    selecionar('__home');
  };
}

/* ---------- menu / backup ---------- */
function renderCloudBtn(){ try{ renderValoresBtn(); }catch(_){ } 
  const btn=$('#btnCloud'); if(!btn) return;
  if(!window.Cloud || !Cloud.isEnabled()){ btn.hidden=true; return; }
  const st=Cloud.getStatus(), u=Cloud.getUser();
  btn.hidden=false;
  btn.className='cloud-btn '+(st.state||'');
  const icon = st.state==='ok'?'☁️':st.state==='syncing'?'🔄':st.state==='offline'?'📴':'🔒';
  btn.textContent = u ? `${icon} ${st.text||'Nuvem'}` : '🔒 Entrar';
}
function formLogin(msg){
  if(!window.Cloud || !Cloud.isEnabled()) return;
  const body=abrir('Entrar na nuvem — BM Sistemas', `
    <p class="note">Entre com seu e-mail e senha para sincronizar equipamentos, OS, assinaturas e fotos entre celular e computador.</p>
    ${msg?`<div class="err-box">${esc(msg)}</div>`:''}
    <form id="fLogin" autocomplete="on">
      <label class="f"><span>E-mail</span><input class="in" type="email" name="email" required autocomplete="username" placeholder="seu@email.com"></label>
      <label class="f"><span>Senha</span><input class="in" type="password" name="password" required autocomplete="current-password" placeholder="••••••"></label>
      <button class="btn pri" type="submit">🔓 Entrar e sincronizar</button>
      <button class="btn ghost mt8" type="button" id="bForgot">Esqueci a senha</button>
    </form>`);
  const f=$('#fLogin',body);
  $('#bForgot',body).onclick=()=>formEsqueci(f.email.value);
  f.onsubmit=async e=>{
    e.preventDefault();
    const btn=f.querySelector('button[type=submit]'); btn.disabled=true; btn.textContent='Entrando…';
    try{
      await Cloud.login(f.email.value, f.password.value);
      if(Cloud.precisaTrocarSenha()){ formNovaSenha(null,null,true); await refresh(); renderCloudBtn(); return; }
      fechar(); toast('Conectado e sincronizado ✔');
      await refresh(); renderCloudBtn();
    }catch(err){
      btn.disabled=false; btn.textContent='🔓 Entrar e sincronizar';
      const txt=(err?.message||'').includes('Invalid login')?'E-mail ou senha incorretos.':'Erro ao entrar: '+(err?.message||err);
      formLogin(txt);
    }
  };
}
function renderLoginScreen(){
  const main=$('#main');
  main.innerHTML=`<div class="wrap"><div class="login-card">
    <h2>🔒 Acesso à frota — BM Sistemas</h2>
    <p class="note">Faça login com sua conta para carregar e sincronizar os equipamentos e Ordens de Serviço na nuvem.</p>
    <button class="btn pri" id="bGoLogin">Entrar com e-mail e senha</button>
    ${instalado()?'':'<button class="btn ghost mt8" id="bInstLogin">📲 Instalar o app neste aparelho</button>'}
  </div></div>`;
  $('#bGoLogin').onclick=()=>formLogin();
  if($('#bInstLogin')) $('#bInstLogin').onclick=instalar;
}
function menu(){
  const u=window.Cloud && Cloud.isEnabled() ? Cloud.getUser() : null;
  const cloudHtml = (window.Cloud && Cloud.isEnabled())
    ? (u ? `<div class="block"><small>Nuvem conectada</small><b>${esc(u.email||'')}</b></div>
            <button class="btn ghost" id="mSync">🔄 Sincronizar agora</button>
            <button class="btn ghost" id="mAparelhos">📱 Aparelhos conectados</button>
            ${window.Cloud && Cloud.isAdmin && Cloud.isAdmin()?`<button class="btn ghost" id="mAcessos">👥 Gerenciar acessos</button>
            <button class="btn ghost" id="mPin">🔢 Alterar PIN</button>`:''}
            <button class="btn ghost" id="mSenha">🔑 Alterar senha</button>
            <button class="btn ghost" id="mLogout">🚪 Sair da conta</button>`
         : `<button class="btn pri" id="mLogin">🔒 Entrar na nuvem</button>`)
    : '';
  const body=abrir('Menu', `<div class="stack menu-list">
    ${cloudHtml}
    <button class="btn ghost" id="mHome">🏠 Todos os equipamentos</button>
    <button class="btn ghost" id="mAl">⚠️ Alertas de vencimento</button>
    ${souAdmin()?`<button class="btn ghost" id="mVendas">💰 Vendas de produtos e máquinas</button>`:''}
    ${podeLancar()?`<button class="btn ghost" id="mEtq">🏷️ Etiquetas (Zebra)</button>`:''}
    ${podeLancar()?`<button class="btn ghost" id="mAdd">＋ Adicionar equipamento</button>`:''}
    ${souAdmin()?`<button class="btn ghost" id="mExp">⬇️ Exportar backup (arquivo)</button>
    <button class="btn ghost" id="mImp">⬆️ Importar backup</button>`:''}
    <button class="btn ghost" id="mInst">📲 Instalar o app (celular, tablet e computador)</button>
    <button class="btn ghost" id="mCred">ℹ️ Sobre e créditos das fotos</button>
    <input type="file" id="impFile" accept="application/json,.json" hidden>
    <p class="note">☁️ Com login na nuvem, o celular e o computador passam a mostrar os mesmos registros. Mesmo assim, use <b>Exportar backup</b> de vez em quando.</p>
  </div>`);
  $('#mHome',body).onclick=()=>{ fechar(); selecionar('__home'); };
  $('#mAl',body).onclick=()=>{ fechar(); selecionar('__alertas'); };
  if($('#mVendas',body)) $('#mVendas',body).onclick=()=>{ fechar(); selecionar('__vendas'); };
  if($('#mEtq',body)) $('#mEtq',body).onclick=()=>formCentralEtiquetas();
  if(podeLancar()) $('#mAdd',body).onclick=()=>formMaquina();
  if(souAdmin()){
  $('#mExp',body).onclick=()=>{ fechar(); exportar(); };
  $('#mImp',body).onclick=()=>$('#impFile',body).click(); }
  $('#impFile',body).onchange=e=>{ const f=e.target.files[0]; if(f) importar(f); };
  $('#mInst',body).onclick=instalar;
  $('#mCred',body).onclick=creditos;
  if($('#mSync',body)) $('#mSync',body).onclick=async()=>{ fechar(); toast('Sincronizando…'); await Cloud.syncNow(); renderCloudBtn(); };
  if($('#mLogin',body)) $('#mLogin',body).onclick=()=>formLogin();
  if($('#mAparelhos',body)) $('#mAparelhos',body).onclick=()=>formAparelhos();
  if($('#mAcessos',body)) $('#mAcessos',body).onclick=()=>formAcessos();
  if($('#mPin',body)) $('#mPin',body).onclick=()=>formAlterarPin();
  if($('#mSenha',body)) $('#mSenha',body).onclick=()=>formSenha();
  if($('#mLogout',body)) $('#mLogout',body).onclick=async()=>{ if(!confirm('Sair da conta na nuvem neste aparelho?')) return; await Cloud.logout(); fechar(); renderCloudBtn(); renderLoginScreen(); };
}
function dtBelem(iso){
  if(!iso) return '—';
  try{
    return new Date(iso).toLocaleString('pt-BR',{ timeZone:'America/Belem', day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' }) + ' (Belém)';
  }catch(_){ return String(iso); }
}
async function formAparelhos(){
  const body=abrir('Aparelhos conectados', `<p class="note">Lista dos aparelhos que entraram na nuvem da frota. Remover da lista não encerra a sessão na hora — se alguém abrir o app de novo nesse aparelho, ele volta a aparecer.</p><div class="empty">Carregando…</div>`);
  let rows=[];
  try{ if(Cloud.heartbeat) await Cloud.heartbeat(true); rows=await Cloud.listDevices(); }catch(err){ body.querySelector('.empty').textContent='Não foi possível carregar: '+(err.message||err); return; }
  const mine=Cloud.deviceId();
  if(!rows.length){ body.querySelector('.empty').outerHTML='<div class="empty">Nenhum aparelho registrado ainda.</div>'; return; }
  body.innerHTML = `<p class="note">Lista dos aparelhos que entraram na nuvem da frota. Remover da lista não encerra a sessão na hora — se alguém abrir o app de novo nesse aparelho, ele volta a aparecer.</p>
    <div class="dev-list">${rows.map(d=>{
      const nome=esc(d.apelido||d.nome||'Aparelho');
      const este=d.device_id===mine;
      return `<div class="dev-card ${este?'este':''}" data-id="${esc(d.device_id)}">
        <div class="dev-top"><b>${nome}</b>${este?'<span class="pill ok">este aparelho</span>':''}</div>
        <small>${esc(d.email||'—')}</small>
        <small>Último acesso: ${esc(dtBelem(d.last_seen))}</small>
        <small>Primeiro acesso: ${esc(dtBelem(d.first_seen))}</small>
        <div class="btn-row mt8">
          <button type="button" class="btn ghost" data-ren>✎ Renomear</button>
          <button type="button" class="btn danger" data-rm>🗑️ Remover</button>
        </div>
      </div>`;
    }).join('')}</div>`;
  body.querySelectorAll('.dev-card').forEach(el=>{
    const id=el.dataset.id;
    el.querySelector('[data-ren]').onclick=async()=>{
      const atual=rows.find(x=>x.device_id===id);
      const v=prompt('Apelido deste aparelho:', (atual && (atual.apelido||atual.nome))||'');
      if(v==null) return;
      try{ await Cloud.renameDevice(id, v); toast('Apelido salvo ✔'); formAparelhos(); }catch(err){ toast('Erro: '+(err.message||err)); }
    };
    el.querySelector('[data-rm]').onclick=async()=>{
      const este=id===mine;
      if(!confirm(este?'Remover este aparelho da lista? Se você continuar usando o app aqui, ele pode aparecer de novo.':'Remover este aparelho da lista?')) return;
      try{ await Cloud.removeDevice(id); toast('Removido da lista'); formAparelhos(); }catch(err){ toast('Erro: '+(err.message||err)); }
    };
  });
}

function renderValoresBtn(){
  const btn=$('#btnValores'); if(!btn) return;
  if(!(window.Cloud && Cloud.isEnabled() && Cloud.isAdmin && Cloud.isAdmin() && Cloud.getUser())){ btn.hidden=true; return; }
  btn.hidden=false;
  const on=valoresLiberados();
  btn.className='cloud-btn '+(on?'ok':'');
  btn.textContent = on ? '🔓 Ocultar valores' : '🔒 Mostrar valores';
}
function formDesbloquearValores(msg, depois){
  const body=abrir('Mostrar valores', `
    <p class="note">Os valores ficam ocultos como <b>R$ ****</b>. Digite o PIN do administrador para ver. A liberação vale só nesta sessão, por cerca de 10 minutos, ou até fechar o app.</p>
    ${msg?`<div class="err-box">${esc(msg)}</div>`:''}
    <form id="fPin">
      <label class="f"><span>PIN</span><input class="in" type="password" name="pin" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" required autocomplete="off" placeholder="4 a 6 dígitos"></label>
      <button class="btn pri" type="submit">🔓 Mostrar valores</button>
    </form>`);
  $('#fPin',body).onsubmit=async e=>{
    e.preventDefault(); const f=e.target; const btn=f.querySelector('button[type=submit]'); btn.disabled=true;
    try{
      await Cloud.unlockValores(f.pin.value);
      fechar(); toast('Valores liberados por 10 minutos'); renderValoresBtn(); await refresh();
      if(typeof depois==='function') depois();
    }catch(err){ formDesbloquearValores(err.message||String(err), depois); }
  };
}
function formAlterarPin(msg){
  const body=abrir('Alterar PIN', `
    <p class="note">O PIN libera os valores da frota. Só o administrador pode alterar. Use 4 a 6 dígitos.</p>
    ${msg?`<div class="err-box">${esc(msg)}</div>`:''}
    <form id="fAltPin">
      <label class="f"><span>PIN atual</span><input class="in" type="password" name="atual" inputmode="numeric" maxlength="6" required autocomplete="off"></label>
      <label class="f"><span>Novo PIN</span><input class="in" type="password" name="n1" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" required autocomplete="off"></label>
      <label class="f"><span>Repita o novo PIN</span><input class="in" type="password" name="n2" inputmode="numeric" maxlength="6" required autocomplete="off"></label>
      <button class="btn pri" type="submit">💾 Salvar PIN</button>
    </form>`);
  $('#fAltPin',body).onsubmit=async e=>{
    e.preventDefault(); const f=e.target;
    if(!/^[0-9]{4,6}$/.test(f.n1.value)){ formAlterarPin('O novo PIN deve ter 4 a 6 dígitos.'); return; }
    if(f.n1.value!==f.n2.value){ formAlterarPin('Os PIN não coincidem.'); return; }
    const btn=f.querySelector('button[type=submit]'); btn.disabled=true;
    try{ await Cloud.definirPin(f.atual.value, f.n1.value); fechar(); toast('PIN atualizado ✔'); }
    catch(err){ formAlterarPin(err.message||String(err)); }
  };
}
async function formAcessos(){
  const body=abrir('Gerenciar acessos', `<p class="note">Libere ou bloqueie quem pode usar a nuvem da frota. Quem for bloqueado deixa de ver os dados na hora.</p><div class="empty">Carregando…</div>`);
  let data; try{ data=await Cloud.adminAcesso('listar'); }catch(err){ body.querySelector('.empty').textContent=err.message||String(err); return; }
  const membros=data.membros||[];
  const me=(Cloud.getUser()&&Cloud.getUser().email||'').toLowerCase();
  const nAdmins=membros.filter(m=>m.role==='admin'&&m.ativo).length;
  body.innerHTML=`<p class="note">Libere ou bloqueie quem pode usar a nuvem da frota. Quem for bloqueado deixa de ver os dados na hora.</p>
    <div class="dev-list">${membros.map(m=>{
      const ativo=!!m.ativo;
      const ultimo=m.last_seen?dtBelem(m.last_seen):'sem acesso ainda';
      const lastAdmin=m.role==='admin'&&ativo&&nAdmins<=1;
      return `<div class="dev-card ${ativo?'':'bloqueado'}">
        <div class="dev-top"><b>${esc(m.nome||m.email)}</b><span class="pill ${ativo?'ok':'venc'}">${ativo?'Ativo':'Bloqueado'}</span></div>
        <small>${esc(m.email)} · ${({admin:'Administrador',assistente:'Assistente',membro:'Membro'})[m.role]||m.role}</small>
        <small>Último acesso: ${esc(ultimo)}</small>
        ${lastAdmin?'<small>Não é possível bloquear o último administrador.</small>':
          `<div class="btn-row mt8">${ativo
            ? `<button type="button" class="btn danger" data-acao="bloquear" data-email="${esc(m.email)}">🚫 Bloquear</button>`
            : `<button type="button" class="btn ghost" data-acao="desbloquear" data-email="${esc(m.email)}">✅ Desbloquear</button>`}
            ${m.role!=='admin'&&ativo?`<button type="button" class="btn pri" data-link="${esc(m.email)}" data-nome="${esc(m.nome||m.email)}">📲 Link / QR de acesso</button>`:''}
            ${m.role!=='admin'?`<button type="button" class="btn ghost" data-senha="${esc(m.email)}" data-nome="${esc(m.nome||m.email)}">🔑 Senha provisória</button>`:''}</div>`}
      </div>`;
    }).join('')||'<div class="empty">Ninguém cadastrado.</div>'}</div>
    <h3 class="sec">➕ Adicionar pessoa</h3>
    <form id="fLib">
      <label class="f"><span>Nome</span><input class="in" name="nome" required placeholder="Nome da pessoa"></label>
      <label class="f"><span>E-mail (opcional)</span><input class="in" type="email" name="email" placeholder="deixe em branco se a pessoa não tiver"></label>
      <label class="f"><span>Papel</span><select class="in" name="role"><option value="membro">Membro — só abre OS</option><option value="assistente">Assistente — lança e corrige, sem custos, não finaliza nem exclui</option></select></label>
      <button class="btn pri" type="submit">📲 Criar acesso e gerar link / QR</button>
      <p class="note">O app gera um link (e um QR code) para mandar no WhatsApp ou mostrar na tela. A pessoa toca, entra direto e cria a senha dela. O link vale por 3 dias e só funciona uma vez. Sem e-mail, o login fica como um apelido do seu e-mail.</p>
    </form>`;
  body.querySelectorAll('[data-acao]').forEach(b=>b.onclick=async()=>{
    const acao=b.dataset.acao, email=b.dataset.email;
    if(!confirm((acao==='bloquear'?'Bloquear o acesso de ':'Desbloquear ')+email+'?')) return;
    try{ await Cloud.adminAcesso(acao,{email}); toast(acao==='bloquear'?'Acesso bloqueado ✔':'Acesso liberado ✔'); formAcessos(); }
    catch(err){ toast(err.message||String(err)); }
  });
  body.querySelectorAll('[data-link]').forEach(b=>b.onclick=async()=>{
    const email=b.dataset.link, nome=b.dataset.nome;
    b.disabled=true; b.textContent='Gerando…';
    try{ const r=await Cloud.adminAcesso('link_acesso',{email}); mostrarLinkAcesso(nome, r.email, r.link, r.expira); }
    catch(err){ b.disabled=false; b.textContent='📲 Link / QR de acesso'; toast(err.message||String(err)); }
  });
  body.querySelectorAll('[data-senha]').forEach(b=>b.onclick=async()=>{
    const email=b.dataset.senha, nome=b.dataset.nome;
    if(!confirm('Gerar uma nova senha provisória para '+nome+'?\nA senha antiga deixa de valer e a pessoa sai de todos os aparelhos.')) return;
    b.disabled=true;
    try{ const r=await Cloud.adminAcesso('senha_provisoria',{email}); mostrarCredencial(nome, r.email, r.senha); }
    catch(err){ b.disabled=false; toast(err.message||String(err)); }
  });
  $('#fLib',body).onsubmit=async e=>{
    e.preventDefault(); const f=e.target; const btn=f.querySelector('button[type=submit]'); btn.disabled=true; btn.textContent='Criando…';
    const nome=f.nome.value.trim();
    try{
      const r=await Cloud.adminAcesso('liberar',{nome, email:f.email.value.trim(), role:f.role.value, modo:'link'});
      if(r.link) mostrarLinkAcesso(nome, r.email, r.link, r.expira);
      else { toast('Acesso liberado ✔'); formAcessos(); }
    }catch(err){ btn.disabled=false; btn.textContent='📲 Criar acesso e gerar link / QR'; toast(err.message||String(err)); }
  };
}
function qrSvg(txt){
  const m=QRLib.matrix(txt,'M'), n=m.length, q=4, N=n+2*q; let d='';
  for(let i=0;i<n;i++) for(let j=0;j<n;j++) if(m[i][j]) d+=`M${j+q} ${i+q}h1v1h-1z`;
  return `<svg viewBox="0 0 ${N} ${N}" width="240" height="240" shape-rendering="crispEdges" style="background:#fff;border-radius:8px"><path d="${d}" fill="#000"/></svg>`;
}
function mostrarLinkAcesso(nome, email, link, expira){
  const ate=expira?new Date(expira).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'3 dias';
  const msg=`Olá, ${nome}! Este é o seu acesso ao BM Sistemas (frota).\n\n👉 Toque no link para entrar:\n${link}\n\nDepois de entrar, crie a sua senha. Para deixar o app na tela inicial:\n• iPhone (Safari): Compartilhar ⬆️ › Adicionar à Tela de Início\n• Android (Chrome): ⋮ › Instalar app\n\nO link é pessoal, vale até ${ate} e só funciona uma vez.`;
  const body=abrir('Acesso de '+nome, `
    <div style="text-align:center">${qrSvg(link)}</div>
    <p class="note" style="text-align:center">Peça para ${esc(nome)} apontar a <b>câmera do celular</b> para este QR code e tocar no link que aparecer.</p>
    <div class="stack">
      <button class="btn pri" id="bWa">💬 Enviar link pelo WhatsApp</button>
      <button class="btn ghost" id="bCopia">📋 Copiar mensagem</button>
      <button class="btn ghost" id="bVoltaAc">↩️ Voltar para acessos</button>
    </div>
    <p class="note">Login: <b>${esc(email)}</b> · Vale até <b>${esc(ate)}</b>, uma única vez. Gerar um link novo cancela o anterior.</p>`);
  $('#bWa',body).onclick=()=>window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank');
  $('#bCopia',body).onclick=async()=>{ try{ await navigator.clipboard.writeText(msg); toast('Mensagem copiada ✔'); }catch(_){ toast('Não deu para copiar'); } };
  $('#bVoltaAc',body).onclick=()=>formAcessos();
}
function telaConvite(token, msg){
  const u=Cloud.getUser();
  const body=abrir('Bem-vindo ao BM Sistemas', `
    <p class="note">Você recebeu um link de acesso ao controle de frota. Toque em <b>Entrar</b> para abrir o app e criar a sua senha.</p>
    ${u?`<div class="err-box">Este aparelho está conectado como <b>${esc(u.email)}</b>. Ao entrar, essa conta sai deste aparelho.</div>`:''}
    ${msg?`<div class="err-box">${esc(msg)}</div>`:''}
    <button class="btn pri" id="bEntrarConv">🔓 Entrar</button>`);
  $('#bEntrarConv',body).onclick=async e=>{
    const b=e.target; b.disabled=true; b.textContent='Entrando…';
    try{
      await Cloud.resgatarConvite(token);
      renderCloudBtn(); renderValoresBtn(); renderTabs(); await refresh();
      formNovaSenha(null,null,true);
    }catch(err){ telaConvite(token, err.message||String(err)); }
  };
}
function mostrarCredencial(nome, email, senha){
  const link=location.origin+location.pathname;
  const msg=`Olá, ${nome}! Seu acesso ao BM Sistemas (frota):\n\n🔗 ${link}\n📧 Login: ${email}\n🔑 Senha provisória: ${senha}\n\nNo primeiro acesso o app pede para você criar a sua senha. Não repasse esta mensagem.`;
  const body=abrir('Acesso criado ✔', `
    <div class="block pdf-ok"><b>${esc(nome)}</b><br>Login: <b>${esc(email)}</b><br>Senha provisória: <b style="font-size:1.25em;letter-spacing:1px">${esc(senha)}</b></div>
    <p class="note">Esta senha só aparece agora. Mande para a pessoa e feche esta tela. Se perder, gere outra em 🔑 Nova senha provisória.</p>
    <div class="stack">
      <button class="btn pri" id="bWa">💬 Enviar pelo WhatsApp</button>
      <button class="btn ghost" id="bCopia">📋 Copiar mensagem</button>
      <button class="btn ghost" id="bVoltaAc">↩️ Voltar para acessos</button>
    </div>`);
  $('#bWa',body).onclick=()=>window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank');
  $('#bCopia',body).onclick=async()=>{ try{ await navigator.clipboard.writeText(msg); toast('Mensagem copiada ✔'); }catch(_){ toast('Não deu para copiar — anote a senha'); } };
  $('#bVoltaAc',body).onclick=()=>formAcessos();
}
function formEsqueci(emailPre, msg){
  const body=abrir('Recuperar senha', `
    <p class="note">Enviamos um e-mail com um link para <b>criar uma nova senha</b>. Abra o link neste celular ou no computador — ele volta para o app.</p>
    ${msg?`<div class="err-box">${esc(msg)}</div>`:''}
    <form id="fRec">
      <label class="f"><span>E-mail da conta</span><input class="in" type="email" name="email" required value="${esc(emailPre||'')}" placeholder="bruno_menegalli@hotmail.com"></label>
      <button class="btn pri" type="submit">📧 Enviar link</button>
    </form>`);
  $('#fRec',body).onsubmit=async e=>{
    e.preventDefault(); const f=e.target; const btn=f.querySelector('button[type=submit]'); btn.disabled=true; btn.textContent='Enviando…';
    try{
      await Cloud.requestRecovery(f.email.value);
      body.innerHTML=`<div class="block pdf-ok"><b>E-mail enviado</b><br>Se a conta existir, a mensagem chega em alguns minutos. Olhe também a pasta de spam. O link vale por um tempo limitado.</div>
        <button class="btn ghost" id="bBackLogin">Voltar ao login</button>`;
      $('#bBackLogin',body).onclick=()=>formLogin();
    }catch(err){ formEsqueci(f.email.value, 'Não foi possível enviar: '+(err.message||err)); }
  };
}
function formNovaSenha(msg, recoveryError, primeiro){
  const body=abrir(primeiro?'Crie a sua senha':'Criar nova senha', `
    <p class="note">${primeiro?'Você entrou com uma <b>senha provisória</b>. Crie agora a sua senha pessoal — só você vai saber.':'Defina a senha que você vai usar no celular e no computador para abrir o Controle de Frota.'}</p>
    ${recoveryError?`<div class="err-box">${esc(recoveryError)}</div>`:''}
    ${msg?`<div class="err-box">${esc(msg)}</div>`:''}
    ${Cloud.getUser()?`<form id="fNova">
      <label class="f"><span>Nova senha</span><input class="in" type="password" name="p1" required minlength="8" autocomplete="new-password" placeholder="mínimo 8 caracteres"></label>
      <label class="f"><span>Repita a nova senha</span><input class="in" type="password" name="p2" required minlength="8" autocomplete="new-password"></label>
      <button class="btn pri" type="submit">💾 Salvar e entrar</button>
    </form>`:`<p class="note">Este link é inválido ou já expirou. Peça um novo em <b>Esqueci a senha</b>.</p>
      <button class="btn pri" id="bBackLogin2">Voltar ao login</button>`}
  `);
  const back=$('#bBackLogin2',body); if(back) back.onclick=()=>{ Cloud.finishRecovery(); formLogin(); };
  const f=$('#fNova',body); if(!f) return;
  f.onsubmit=async e=>{
    e.preventDefault();
    if(f.p1.value!==f.p2.value){ formNovaSenha('As senhas não coincidem.',null,primeiro); return; }
    if(f.p1.value.length<8){ formNovaSenha('A senha deve ter pelo menos 8 caracteres.',null,primeiro); return; }
    const btn=f.querySelector('button[type=submit]'); btn.disabled=true;
    try{
      await Cloud.changePassword(f.p1.value);
      Cloud.finishRecovery();
      fechar(); toast('Senha criada ✔ Sincronizando…');
      renderCloudBtn(); renderTabs();
      await Cloud.syncNow(); await refresh(); mostrarBanner(); notificar();
    }catch(err){ formNovaSenha('Não foi possível salvar: '+(err.message||err),null,primeiro); }
  };
}
function formSenha(msg){
  const body=abrir('Alterar senha da nuvem', `
    <p class="note">A nova senha vale em todos os aparelhos no próximo login.</p>
    ${msg?`<div class="err-box">${esc(msg)}</div>`:''}
    <form id="fSenha">
      <label class="f"><span>Nova senha</span><input class="in" type="password" name="p1" required minlength="8" autocomplete="new-password" placeholder="mínimo 8 caracteres"></label>
      <label class="f"><span>Repita a nova senha</span><input class="in" type="password" name="p2" required minlength="8" autocomplete="new-password"></label>
      <button class="btn pri" type="submit">💾 Salvar nova senha</button>
    </form>`);
  $('#fSenha',body).onsubmit=async e=>{
    e.preventDefault(); const f=e.target;
    if(f.p1.value!==f.p2.value){ formSenha('As senhas não coincidem.'); return; }
    if(f.p1.value.length<8){ formSenha('A senha deve ter pelo menos 8 caracteres.'); return; }
    const btn=f.querySelector('button[type=submit]'); btn.disabled=true;
    try{ await Cloud.changePassword(f.p1.value); fechar(); toast('Senha atualizada ✔'); }
    catch(err){ formSenha('Não foi possível alterar: '+(err?.message||err)); }
  };
}
const BLOB_FIELDS=['fotoMedidor','assinaturaMec','assinaturaResp','assinaturaAdm'];
async function exportar(){
  toast('Gerando backup…');
  const maqs=await getAll('maquinas'), revs=await getAll('revisoes');
  const enc=async b=>{ const r=await resolveBlob(b); return (r && typeof r!=='string') ? await blobToDataURL(r) : r; };
  const encR=async r=>{ const o={...r, fotosMaquina:await Promise.all((r.fotosMaquina||[]).map(enc))}; for(const k of BLOB_FIELDS) o[k]=await enc(r[k]); if(Array.isArray(r.arquivos)) o.arquivos=await Promise.all(r.arquivos.map(async a=>a?{...a, ref:await enc(a.ref)}:a)); return o; };
  const data={app:'controle-frota', versao:2, exportadoEm:new Date().toISOString(), osSeq:(await getOne('meta','osSeq'))?.v||0,
    maquinas: await Promise.all(maqs.map(async m=>({...m, foto:await enc(m.foto), docs:await Promise.all((m.docs||[]).map(async d=>d.anexo?{...d, anexo:await enc(d.anexo)}:d)), arquivos:await Promise.all((m.arquivos||[]).map(async a=>({...a, ref:await enc(a.ref)})))}))),
    revisoes: await Promise.all(revs.map(encR))};
  const name=`bm-sistemas-frota-${hoje()}.json`;
  const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
  const file=new File([blob],name,{type:'application/json'});
  try{ if(navigator.canShare && navigator.canShare({files:[file]}) && confirm('Compartilhar o backup (WhatsApp, Drive, e-mail…)?\n\nCancelar = apenas baixar o arquivo.')){ await navigator.share({files:[file], title:'Backup BM Sistemas'}); return; } }catch(e){ if(e.name==='AbortError') return; }
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000); toast('Backup baixado: '+name,4000);
}
async function importar(file){
  if(!souAdmin()){ alert('Só o administrador pode importar.'); return; }
  let data; try{ data=JSON.parse(await file.text()); }catch(e){ alert('Arquivo inválido.'); return; }
  if(data.app!=='controle-frota'){ alert('Este arquivo não é um backup do Controle de Frota.'); return; }
  const nuvem = !!(window.Cloud && Cloud.isEnabled && Cloud.isEnabled() && Cloud.getUser && Cloud.getUser());
  const temCusto = (data.revisoes||[]).some(r=>r.custo!=null||r.maoObra!=null);
  if(nuvem && temCusto && !valoresLiberados()){
    alert('Este arquivo tem custos. Antes de importar, toque em "Mostrar valores" e digite o PIN, para os valores irem junto para a nuvem.'); return; }
  if(!confirm(`Importar ${data.maquinas?.length||0} equipamentos e ${data.revisoes?.length||0} registros (OS/revisões/recibos)?\nRegistros com o mesmo ID serão substituídos; os demais são mantidos.`)) return;
  toast('Importando…',8000);
  const dec=async v=> (typeof v==='string' && v.startsWith('data:')) ? await dataURLToBlob(v) : v;
  for(const m of data.maquinas||[]) await saveRecord('maquinas',{...m, foto:await dec(m.foto), docs:await Promise.all((m.docs||[]).map(async d=>d.anexo?{...d, anexo:await dec(d.anexo)}:d)), arquivos:await Promise.all((m.arquivos||[]).map(async a=>({...a, ref:await dec(a.ref)})))});
  let maxOS=(await getOne('meta','osSeq'))?.v||0;
  for(const r of data.revisoes||[]){ const o={...r, fotosMaquina:await Promise.all((r.fotosMaquina||[]).map(dec))}; for(const k of BLOB_FIELDS) o[k]=await dec(r[k]); if(Array.isArray(r.arquivos)) o.arquivos=await Promise.all(r.arquivos.map(async a=>a?{...a, ref:await dec(a.ref)}:a)); await saveRecord('revisoes',o); if(o.tipo==='os') maxOS=Math.max(maxOS,o.numero||0); }
  await put('meta',{k:'osSeq',v:Math.max(maxOS,data.osSeq||0)});
  await put('meta',{k:'seeded',v:true});
  await migrar();
  if(nuvem) try{ await Cloud.syncNow(); await Cloud.syncNow(); }catch(_){}  // 2ª rodada envia o que entrou na fila durante a 1ª
  fechar(); toast('Importado ✔'); await loadMaquinas(); await calcAlertas(); selecionar(atual && (atual.startsWith('__')||maquinas.some(x=>x.id===atual))?atual:'__home');
}
/* ---------- Instalar o app (v3.20.0) ---------- */
let deferredPrompt=null, _initOk=false;
const instalado=()=> (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone===true;
function aparelho(){
  const ua=navigator.userAgent||'';
  if(/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints>1)) return 'ipad';
  if(/iPhone|iPod/.test(ua)) return 'iphone';
  if(/Android/.test(ua)) return /Mobile/.test(ua) ? 'android' : 'tablet';
  if(/Windows/.test(ua)) return 'windows';
  if(/Macintosh/.test(ua)) return 'mac';
  return 'outro';
}
const NOME_APARELHO={iphone:'iPhone', ipad:'iPad', android:'celular Android', tablet:'tablet Android', windows:'computador Windows', mac:'Mac', outro:'este aparelho'};
const PASSOS_INSTALAR={
  iphone:`No <b>Safari</b>, toque em <b>Compartilhar</b> (quadrado com seta ⬆️, na barra de baixo) › <b>Adicionar à Tela de Início</b> › <b>Adicionar</b>.`,
  ipad:`No <b>Safari</b>, toque em <b>Compartilhar</b> (quadrado com seta ⬆️, no alto, ao lado do endereço) › <b>Adicionar à Tela de Início</b> › <b>Adicionar</b>.`,
  android:`No <b>Chrome</b>, toque no menu <b>⋮</b> › <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>) › <b>Instalar</b>. No navegador da Samsung: menu <b>≡</b> › <b>Adicionar página a</b> › <b>Tela inicial</b>.`,
  tablet:`No <b>Chrome</b>, toque no menu <b>⋮</b> (no alto, à direita) › <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>) › <b>Instalar</b>. No navegador da Samsung: menu <b>≡</b> › <b>Adicionar página a</b> › <b>Tela inicial</b>.`,
  windows:`No <b>Chrome</b> ou no <b>Edge</b>, clique no ícone de instalar que aparece na barra de endereço, à direita, ou procure <b>Instalar</b> no menu do navegador. O BM ganha ícone na área de trabalho e no menu Iniciar.`,
  mac:`No <b>Chrome</b> ou no <b>Edge</b>, clique no ícone de instalar na barra de endereço, à direita. No <b>Safari</b>: menu <b>Arquivo</b> › <b>Adicionar ao Dock</b>.`,
  outro:`Abra este endereço no <b>Chrome</b> ou no <b>Edge</b> e use a opção <b>Instalar</b> do navegador.`
};
const linkInstalar=()=> location.origin+location.pathname+'#instalar';
async function instalarAgora(){
  if(!deferredPrompt) return false;
  const p=deferredPrompt; deferredPrompt=null;
  try{ p.prompt(); const r=await p.userChoice; if(r && r.outcome==='accepted'){ fecharBarraInstalar(); toast('Instalando o BM ✔'); } }catch(_){}
  return true;
}
function instalar(){
  const ap=aparelho();
  const topo = instalado()
    ? `<div class="block">✔ O BM já está instalado e aberto como aplicativo neste aparelho.</div>`
    : deferredPrompt
      ? `<button class="btn pri" id="iAgora">📲 Instalar agora</button><p class="note">Um toque e o ícone do BM aparece na tela${ap==='windows'||ap==='mac'?', na área de trabalho e na lista de programas':''}.</p>`
      : `<div class="block"><small>Neste aparelho (${NOME_APARELHO[ap]})</small>${PASSOS_INSTALAR[ap]}</div>`;
  const outros=['iphone','ipad','android','tablet','windows','mac'].filter(k=>k!==ap).map(k=>`<p><b>${NOME_APARELHO[k][0].toUpperCase()+NOME_APARELHO[k].slice(1)}:</b> ${PASSOS_INSTALAR[k]}</p>`).join('');
  const body=abrir('Instalar o BM', `${topo}
    <h3 class="sec">Instalar em outro aparelho</h3>
    <div style="text-align:center">${qrSvg(linkInstalar())}</div>
    <p class="note" style="text-align:center">Aponte a câmera do celular ou do tablet para o QR code e toque no link. O BM abre já com o passo a passo daquele aparelho.</p>
    <div class="stack"><button class="btn ghost" id="iCopia">📋 Copiar o link de instalação</button></div>
    <details class="block"><summary><b>Passo a passo dos outros aparelhos</b></summary>${outros}</details>
    <details class="block"><summary><b>Deixar o BM fixo num aparelho do setor</b></summary>
      <p><b>Android:</b> ligue <b>Fixar app</b> (ou <b>Fixação de tela</b>) nas configurações de segurança e fixe o BM pela tela de apps recentes.</p>
      <p><b>iPhone e iPad:</b> Ajustes › Acessibilidade › <b>Acesso Guiado</b>; depois, com o BM aberto, toque 3 vezes no botão lateral.</p>
      <p><b>Windows:</b> Configurações › Contas › <b>Configurar um quiosque</b>.</p>
    </details>
    <p class="note">Depois de instalado, o BM abre como aplicativo, em tela cheia, e funciona mesmo sem internet. No iPhone e no iPad, faça o login dentro do app instalado.</p>`);
  if($('#iAgora',body)) $('#iAgora',body).onclick=async()=>{ await instalarAgora(); fechar(); };
  $('#iCopia',body).onclick=async()=>{ try{ await navigator.clipboard.writeText(linkInstalar()); toast('Link copiado ✔'); }catch(_){ prompt('Copie o link:', linkInstalar()); } };
}
function fecharBarraInstalar(){ const b=document.getElementById('instBar'); if(b) b.remove(); }
function ofertaInstalar(){
  if(!_initOk || instalado() || ASSINAR || document.getElementById('instBar')) return;
  try{ const off=+localStorage.getItem('bm.inst.off')||0; if(Date.now()-off < 30*864e5) return; }catch(_){}
  const ap=aparelho();
  if(!deferredPrompt && ap!=='iphone' && ap!=='ipad') return;
  const d=document.createElement('div'); d.id='instBar';
  d.style.cssText='position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom) + 14px);z-index:40;background:#0f1b2d;color:#fff;border-radius:12px;padding:10px 12px;display:flex;gap:10px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.35);font-size:15px;max-width:560px;margin:0 auto';
  d.innerHTML=`<img src="icons/icon-192.png" alt="" style="width:34px;height:34px;border-radius:8px"><span style="flex:1">Instale o BM na tela do ${esc(NOME_APARELHO[ap])}</span><button id="instSim" style="background:#f2b705;color:#111;border:0;border-radius:8px;padding:8px 12px;font-weight:700">Instalar</button><button id="instNao" aria-label="Agora não" style="background:transparent;color:#fff;border:0;font-size:18px;padding:4px 6px">✕</button>`;
  document.body.appendChild(d);
  d.querySelector('#instSim').onclick=async()=>{ if(!(await instalarAgora())) instalar(); };
  d.querySelector('#instNao').onclick=()=>{ try{ localStorage.setItem('bm.inst.off', String(Date.now())); }catch(_){} fecharBarraInstalar(); };
}
window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); deferredPrompt=e; ofertaInstalar(); });
window.addEventListener('appinstalled',()=>{ deferredPrompt=null; fecharBarraInstalar(); toast('BM instalado ✔'); });
const pedeInstalar=()=>{ if(!/[#&]instalar\b/.test(location.hash)) return false; try{ history.replaceState({},document.title,location.pathname+location.search); }catch(_){} instalar(); return true; };
function creditos(){
  abrir('Sobre', `<div class="block"><b>BM Sistemas — Controle de Frota</b> v${APP_VERSION}<br>Ordens de serviço com checklist, assinatura e PDF; revisões com fotos, horímetro/hodômetro, mecânico e custos; documentos e alertas de vencimento. Funciona offline.</div>
    <div class="block"><small>Onde ficam os dados</small>Com a <b>nuvem ligada</b> (login no app), os registros, fotos e assinaturas sincronizam entre o celular e o computador. Sem login, tudo continua só neste aparelho — faça <b>Exportar backup</b> com frequência.</div>
    <h3 class="sec">Créditos das fotos (Wikimedia Commons)</h3>
    <ul class="credits">${maquinas.filter(m=>m.credito&&m.credito.url).sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR')).map(m=>`<li><b>${esc(m.nome)}</b>${m.credito.aprox?' <span class="pill prox">aproximada</span>':''}: ${esc(m.credito.autor||'autor não informado')} — ${esc(m.credito.licenca||'')}. ${esc(m.credito.obs||'')} <a href="${esc(m.credito.url)}" target="_blank" rel="noopener">Ver original</a></li>`).join('')}${(()=>{ const pr=maquinas.filter(m=>typeof m.foto==='string'&&/-bm\.(jpe?g|png)$/.test(m.foto)).map(m=>`<b>${esc(m.nome)}</b>`); return pr.length?`<li>${pr.join(', ')}: foto própria (BM Sistemas).</li>`:''; })()}</ul>
    <p class="note">As fotos do Wikimedia Commons são <b>ilustrativas</b> e foram redimensionadas: mostram o mesmo modelo, não o equipamento da frota. As marcadas como <b>aproximada</b> são de modelo ou fabricante parecido. Troque pela foto real no ✎ de cada equipamento. Licenças CC BY / CC BY-SA exigem atribuição.</p>
    <p class="note">PDF gerado com jsPDF (licença MIT), incluído no app para funcionar offline.</p>`);
}

/* ---------- init ---------- */
$('#btnMenu').onclick=menu;
$('#tabs').addEventListener('wheel',e=>{ const t=e.currentTarget; if(getComputedStyle(t).flexDirection!=='row') return; if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){ t.scrollLeft+=e.deltaY; e.preventDefault(); } },{passive:false});
$('#btnCloud').onclick=()=>{ if(!window.Cloud||!Cloud.isEnabled()) return; if(Cloud.getUser()) Cloud.syncNow(); else formLogin(); };
$('#btnValores').onclick=()=>{ if(!(window.Cloud&&Cloud.isAdmin&&Cloud.isAdmin())) return; if(valoresLiberados()){ Cloud.lockValores(); toast('Valores ocultos'); } else formDesbloquearValores(); };
(async()=>{
  try{ await seed(); await migrar(); await loadMaquinas(); await calcAlertas(); }catch(e){ $('#main').innerHTML=`<div class="wrap"><div class="empty">Não foi possível abrir o banco de dados do navegador.<br>${esc(e)}</div></div>`; return; }
  const abreEq=()=>{ const e=(location.hash.match(/[#&]eq=([A-Za-z0-9_.~%-]+)/)||[])[1]; if(!e) return false;
    try{ localStorage.setItem('frota.atual',decodeURIComponent(e)); history.replaceState({},document.title,location.pathname+location.search); }catch(_){} return true; };
  abreEq();   // QR da etiqueta do equipamento
  window.addEventListener('hashchange',()=>{ const t=(location.hash.match(/[#&]assinar=([A-Za-z0-9_-]{32,64})/)||[])[1]; if(t && t!==ASSINAR) location.reload(); });
  window.addEventListener('hashchange',()=>{ if(abreEq()){ atual=localStorage.getItem('frota.atual'); renderTabs(); renderMain(); } });
  const saved=localStorage.getItem('frota.atual');
  atual = (saved==='__home'||saved==='__alertas'||saved==='__docs'||saved==='__fab'||saved==='__almox'||saved==='__vendas'||maquinas.some(m=>m.id===saved)) ? saved : '__home';
  const cloud = window.Cloud ? await Cloud.init({
    getAll, getOne, put, del,
    onStatus:()=>renderCloudBtn(),
    onSyncApplied:async()=>{ if(!Cloud.isEnabled()||Cloud.getUser()) await refresh(); },
    onPasswordRecovery:()=>{ renderCloudBtn(); renderValoresBtn(); $('#tabs').innerHTML=''; renderLoginScreen(); formNovaSenha(); },
    onValoresLocked:()=>{ renderValoresBtn(); refresh(); },
    onArquivosPerdidos:(lista)=>{ const v=lista.length>1; alert(`Não consegui enviar ${v?'estes arquivos':'este arquivo'}:\n\n• ${lista.join('\n• ')}\n\nO lançamento foi salvo sem ${v?'eles':'ele'}. Anexe de novo, por favor.`); refresh(); },
    onPermissaoNegada:(n)=>{ toast(`${n} alteraç${n>1?'ões':'ão'} não permitida${n>1?'s':''}: só o administrador altera registros já lançados.`,5000); refresh(); },
    onAuthChanged:async(sess)=>{ renderCloudBtn(); renderValoresBtn(); if(Cloud.isRecovery()){ $('#tabs').innerHTML=''; renderLoginScreen(); formNovaSenha(); return; } if(sess){ await Cloud.syncNow(); await refresh(); mostrarBanner(); if(Cloud.precisaTrocarSenha()) formNovaSenha(null,null,true); } else if(Cloud.isEnabled() && !ASSINAR){ renderLoginScreen(); } }
  }) : {enabled:false};
  renderCloudBtn(); renderValoresBtn();
  const conv=(location.hash.match(/[#&]convite=([A-Za-z0-9_-]+)/)||[])[1];
  if(conv){ try{ history.replaceState({},document.title,location.pathname+location.search); }catch(_){} }
  if(ASSINAR){
    $('#tabs').innerHTML=''; telaAssinatura(ASSINAR);
  }else if(cloud.enabled && conv){
    $('#tabs').innerHTML=''; if(!cloud.session) renderLoginScreen(); else { renderTabs(); renderMain(); }
    telaConvite(conv);
  }else if(cloud.enabled && cloud.recovery){
    $('#tabs').innerHTML=''; renderLoginScreen(); formNovaSenha(null, cloud.recoveryError);
  }else if(cloud.enabled && !cloud.session){
    $('#tabs').innerHTML=''; renderLoginScreen(); formLogin();
  }else{
    renderTabs(); renderMain(); mostrarBanner();
    if(cloud.enabled) Cloud.syncNow();
    notificar();
    if(cloud.enabled && Cloud.precisaTrocarSenha && Cloud.precisaTrocarSenha()) formNovaSenha(null,null,true);
  }
  if(navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{});
  verificarVersao(); document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') verificarVersao(); });
  _initOk=true;
  if(!pedeInstalar()){
    // iPhone/iPad sem o app: o login feito no Safari não passa para o app instalado, então mostra primeiro como instalar (uma vez por sessão)
    const ap=aparelho(); let off=0; try{ off=+localStorage.getItem('bm.inst.off')||0; }catch(_){}
    const iosNovo=(ap==='iphone'||ap==='ipad') && !instalado() && cloud.enabled && !cloud.session && !ASSINAR && !conv;
    if(iosNovo && Date.now()-off>30*864e5 && !sessionStorage.getItem('bm.inst.ios')){ try{ sessionStorage.setItem('bm.inst.ios','1'); }catch(_){} instalar(); }
    ofertaInstalar();
  }
  window.addEventListener('hashchange',pedeInstalar);
})();
/* Aviso de versão nova: compara com version.txt do servidor (sem cache) */
let _avisoVersao=false;
async function verificarVersao(){
  try{
    const v=(await (await fetch('version.txt?t='+Date.now(),{cache:'no-store'})).text()).trim();
    if(!v || v===APP_VERSION || _avisoVersao) return;
    _avisoVersao=true;
    const d=document.createElement('div'); d.className='upd-bar';
    d.style.cssText='position:fixed;left:12px;right:12px;bottom:14px;z-index:9999;background:#14284b;color:#fff;border-radius:12px;padding:12px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.35);font-size:15px';
    d.innerHTML=`<span style="flex:1">🔄 Nova versão disponível (${v})</span><button style="background:#f2b705;color:#111;border:0;border-radius:8px;padding:8px 12px;font-weight:700">Atualizar</button>`;
    d.querySelector('button').onclick=async()=>{ try{ const reg=await navigator.serviceWorker?.getRegistration(); await reg?.update(); const ks=await caches.keys(); await Promise.all(ks.map(k=>caches.delete(k))); }catch(_){} location.reload(); };
    document.body.appendChild(d);
  }catch(_){}
}
