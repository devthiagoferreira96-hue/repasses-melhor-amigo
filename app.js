{
'use strict';
/* ===================== utilidades ===================== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = c => c == null ? '—' : (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const RN = c => c != null && c < 0 ? `<span class="neg">${R(c)}</span>` : R(c);
const PCT = p => p == null ? '—' : (+p).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
const centIn = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');
const pad = Core.pad;
const hoje = () => { const d = new Date(); return Core.iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const fd = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—';
const fdt = ts => ts ? new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MESC = MES.map(m => m.slice(0, 3));
const val = id => ($('#' + id)?.value ?? '');
const setv = (id, v) => { const e = $('#' + id); if (e) e.value = v ?? ''; };
const sumBy = (l, f) => l.reduce((a, x) => a + (f(x) || 0), 0);
const TIPO = { plantonista: 'Plantonista', thvet: 'TH VET', recepcao: 'Recepcionista volante', outro: 'Outro prestador' };
const REGRA = { percentual: 'Porcentagem', anestesia: 'Anestesia', internacao: 'Internação', manual: 'Repasse manual', desconto: 'Desconto (exame na clínica)', diaria: 'Valor por dia' };
const RESUMO = { anestesia: 'Anestesias', consulta: 'Consultas', procedimento: 'Procedimentos', vacinacao: 'Vacinações', internacao: 'Internações', encaminhado: 'Encaminhados', radiologia: 'Radiologia', ultrassom: 'Ultrassonografia', ortopedia: 'Ortopedia', neurologia: 'Neurologia', exame: 'Exames descontados', diaria: 'Dias trabalhados', outro: 'Outros' };
const sitBadge = s => s ? `<span class="bd ${s}">${esc(Core.SITUACAO[s])}</span>` : '<span class="bd neutro">Sem valores</span>';
const perTxt = p => p ? `${fd(p.de)} a ${fd(p.ate)}` : '—';
const tipoAc = p => p?.tipo === 'inicio' ? 'Fechamento do dia ' + (+p.key.slice(8)) : 'Fechamento do dia ' + (+String(p?.key || '').slice(8));

function toast(t, bad) { const e = $('#toast'); e.textContent = t; e.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => e.className = 'toast', 4000); }
function opts(sel, list, all) {
  const el = typeof sel === 'string' ? $(sel) : sel; if (!el) return;
  const v = el.value;
  el.innerHTML = (all != null ? `<option value="">${esc(all)}</option>` : '') + list.map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join('');
  if ([...el.options].some(o => o.value === v)) el.value = v;
}
function labelize(root = document) {
  for (const t of root.querySelectorAll('table.stack')) {
    const hs = [...(t.tHead?.rows[0]?.cells || [])].map(c => c.textContent);
    for (const r of [...t.tBodies].flatMap(b => [...b.rows]).concat(t.tFoot ? [...t.tFoot.rows] : [])) {
      let i = 0; for (const c of r.cells) { if (!c.dataset.l) c.dataset.l = hs[i] || ''; i += c.colSpan; }
    }
  }
}

/* ===================== estado ===================== */
const D = { P: {}, C: {}, S: {}, Pg: {}, F: {}, H: {} };
const COLS = { prestadores: 'P', categorias: 'C', servicos: 'S', pagamentos: 'Pg', fechamentos: 'F', historico: 'H' };
let CFG = { corte: 15, dia1: 1, dia2: 15, formas: ['Pix', 'Dinheiro', 'Transferência bancária', 'Cartão'] };
let db = null, U = null, dl = null, AS = null, me = '', isAdmin = false, canW = true, cfgLoaded = false;
const loaded = new Set();
let ver = 0, memo = {};
const ready = () => db && loaded.size === Object.keys(COLS).length + 1;

const prests = (tipo, ativos) => Object.values(D.P).filter(p => (!tipo || p.tipo === tipo) && (!ativos || p.ativo !== false)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
const cats = g => Object.values(D.C).filter(c => !g || c.grupo === g).sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99) || a.nome.localeCompare(b.nome, 'pt-BR'));
const pName = id => D.P[id]?.nome || '(prestador removido)';
const servs = () => Object.values(D.S);
const pags = () => Object.values(D.Pg);

/* Mapas derivados: devido e pago por acerto+prestador. */
function M() {
  if (memo.v === ver) return memo;
  const dev = {}, pag = {}, per = {}, keys = new Set();
  for (const s of servs()) {
    const k = s.periodo + '|' + s.prestadorId;
    dev[k] = (dev[k] || 0) + (s.repasse || 0); keys.add(s.periodo);
    if (!per[s.periodo]) per[s.periodo] = { key: s.periodo, de: s.perDe, ate: s.perAte, tipo: s.perTipo };
  }
  for (const p of pags()) { keys.add(p.key); if (p.estornado) continue; const k = p.key + '|' + p.prestadorId; pag[k] = (pag[k] || 0) + p.valor; }
  memo = { v: ver, dev, pag, per, keys };
  return memo;
}
const periodo = key => M().per[key] || Core.periodoPorChave(key, CFG) || { key, de: key, ate: key, tipo: '' };
const fechado = key => D.F[key]?.status === 'fechado';
function grupo(key, pid) {
  const m = M(), k = key + '|' + pid, devido = m.dev[k] || 0, pago = m.pag[k] || 0, p = periodo(key);
  return { devido, pago, saldo: devido - pago, sit: Core.situacao({ devido, pago, hoje: hoje(), ate: p.ate, acerto: key, fechado: fechado(key) }) };
}
// Parte paga de uma lista de serviços, distribuindo o que foi pago em cada acerto na proporção dos valores.
function alocar(l) {
  // Cada prestador, em cada acerto, é uma conta separada: se a conta de um fica negativa
  // (exames descontados maiores que o repasse), isso vira "a receber" e não abate a dos outros.
  const g = {};
  for (const s of l) { const k = s.periodo + '|' + s.prestadorId; g[k] = (g[k] || 0) + (s.repasse || 0); }
  let previsto = 0, pago = 0, pendente = 0, receber = 0; const m = M();
  for (const k in g) {
    const v = g[k];
    if (v < 0) { receber += -v; continue; }
    const dev = m.dev[k] || 0, pg = m.pag[k] || 0;
    const p = dev > 0 ? Math.round(v * Math.min(1, pg / dev)) : 0;
    previsto += v; pago += p; pendente += Math.max(0, v - p);
  }
  return { previsto, pago, pendente, receber };
}
// Soma contas de prestadores (devido/pago) sem deixar uma negativa abater as outras
function somaContas(gs) {
  let devido = 0, pago = 0, falta = 0, receber = 0;
  for (const g of gs) { if (g.devido < 0) receber += -g.devido; else devido += g.devido; pago += g.pago; falta += Math.max(0, g.devido - g.pago); }
  return { devido, pago, falta, receber };
}
const porGrupo = (l, gr) => alocar(l.filter(s => s.grupo === gr));
function pagoPorServico(l) { // para gráficos por prestador
  const out = {}; const by = {};
  for (const s of l) (by[s.prestadorId] = by[s.prestadorId] || []).push(s);
  for (const pid in by) out[pid] = alocar(by[pid]);
  return out;
}

/* ===================== banco ===================== */
let salvando = 0;
document.addEventListener('submit', e => { if (salvando > 0) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
async function w(fn, ok) {
  if (!navigator.onLine) { toast('Sem internet: nada foi salvo. Tente de novo quando a conexão voltar.', true); return false; }
  salvando++; $$('form button[type=submit]').forEach(b => b.dataset.trava = b.disabled ? '' : '1');
  $$('form button[type=submit]').forEach(b => b.disabled = true);
  try { await fn(); if (ok) toast(ok); return true; }
  catch (e) { console.error(e); toast('Não foi possível salvar: ' + (e?.message || 'sem permissão ou sem conexão'), true); return false; }
  finally { salvando--; if (!salvando) $$('form button[type=submit]').forEach(b => { if (b.dataset.trava) b.disabled = false; delete b.dataset.trava; }); }
}
const put = (c, id, o) => db.doc(`${c}/${id}`).set(o);
const upd = (c, id, o) => db.doc(`${c}/${id}`).update(o);
const rm = (c, id) => db.doc(`${c}/${id}`).delete();
const log = (acao, txt, ref) => put('historico', nid(), { ts: Date.now(), uid: me, acao, txt, ref: ref || null }).catch(() => {});
const clean = o => { const c = { ...o }; delete c.id; return c; };

/* ===================== modais ===================== */
let confRes = null;
function abrir(id) {
  const m = $('#' + id); m.hidden = false; document.body.classList.add('modal-open');
  setTimeout(() => { if (!m.contains(document.activeElement)) m.querySelector('input:not([type=hidden]):not([readonly]):not([type=radio]),select,textarea')?.focus(); }, 40);
}
function fechar(id) {
  $('#' + id).hidden = true;
  if (id === 'mConf' && confRes) { confRes({ ok: false }); confRes = null; }
  if (!$$('.modal:not([hidden])').length) document.body.classList.remove('modal-open');
}
function confirmar(t, x, { ok = 'Confirmar', motivo = false, perigo = false, motivoLbl = 'Motivo (fica registrado no histórico)' } = {}) {
  $('#cf-t').textContent = t; $('#cf-x').textContent = x; $('#cf-mot-row').hidden = !motivo; $('#cf-mot').value = ''; $('#cf-mot-l').textContent = motivoLbl; $('#cf-err').textContent = '';
  $('#cf-ok').textContent = ok; $('#cf-ok').className = 'btn ' + (perigo ? 'danger' : 'primary');
  if (confRes) confRes({ ok: false });
  abrir('mConf'); return new Promise(r => confRes = r);
}
$('#cf-form').addEventListener('submit', e => {
  e.preventDefault();
  const m = $('#cf-mot').value.trim();
  if (!$('#cf-mot-row').hidden && !m) { $('#cf-err').textContent = 'Escreva o motivo para continuar.'; return; }
  const r = confRes; confRes = null; fechar('mConf'); r?.({ ok: true, motivo: m });
});
function detalhe(t, html, botoes = '') { $('#dt-t').textContent = t; $('#dt-b').innerHTML = html; $('#dt-f').innerHTML = botoes + '<button type="button" class="btn ghost" data-close>Fechar</button>'; labelize($('#dt-b')); abrir('mDet'); }
document.addEventListener('click', e => {
  const c = e.target.closest('[data-close]'); if (c) { fechar(c.closest('.modal').id); return; }
  if (e.target.classList?.contains('modal')) fechar(e.target.id);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const m = $$('.modal:not([hidden])').pop(); if (m) fechar(m.id); } });

/* ===================== páginas (estrutura) ===================== */
const ROUTES = { dashboard: 'Dashboard', plantonistas: 'Plantonistas', 'th-vet': 'TH VET', recepcao: 'Recepção Volante', acertos: 'Acertos Quinzenais', historico: 'Histórico de Pagamentos', relatorios: 'Relatórios', prestadores: 'Prestadores', configuracoes: 'Configurações' };
let route = 'dashboard';
const mesAtual = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1 }; };
const iniMes = () => { const { y, m } = mesAtual(); return Core.iso(y, m, 1); };
const fimMes = () => { const { y, m } = mesAtual(); return Core.iso(y, m, Core.ultimoDia(y, m)); };
const SIT_OPTS = '<option value="">Todas</option><option value="aguardando">Aguardando acerto</option><option value="fechado">Fechado</option><option value="parcial">Parcialmente pago</option><option value="pago">Pago</option><option value="atraso">Em atraso</option>';

$('#pg-dashboard').innerHTML = `
<div class="filters">
  <label>Mês<select id="d-mes"><option value="0">Ano inteiro</option>${MES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></label>
  <label>Ano<select id="d-ano"></select></label>
  <label>Prestador<select id="d-prest"></select></label>
  <label>Tipo de serviço<select id="d-cat"></select></label>
</div>
<div class="hero" id="d-hero"></div>
<div class="kpis" id="d-kpis"></div>
<div class="grid g2 sec">
  <div class="card"><h3>Último acerto: quem já recebeu</h3><ul class="plist" id="d-rec"></ul></div>
  <div class="card"><h3>Último acerto: quem ainda não recebeu</h3><ul class="plist" id="d-nrec"></ul></div>
</div>
<div class="grid g2 sec">
  <div class="card"><h3>Produção mensal (valor cobrado)</h3><div class="chart"><canvas id="c-prod"></canvas></div></div>
  <div class="card"><h3>Repasses por prestador</h3><div class="chart"><canvas id="c-rep"></canvas></div></div>
  <div class="card"><h3>Recebido x pendente por prestador</h3><div class="chart"><canvas id="c-comp"></canvas></div></div>
  <div class="card"><h3>Valores retidos pela clínica</h3><div class="chart"><canvas id="c-ret"></canvas></div></div>
</div>
<div class="card sec"><h3>Evolução financeira dos últimos 12 meses</h3><div class="chart"><canvas id="c-evo"></canvas></div></div>`;

$('#pg-plantonistas').innerHTML = `
<div class="pagehead">
  <div class="tabs"><button class="on" data-tab="pl-serv">Serviços</button><button data-tab="pl-prof">Profissionais</button></div>
  <div class="acts w"><button class="btn ghost" data-newprest="plantonista">+ Cadastrar plantonista</button><button class="btn primary big" data-newserv>+ NOVO SERVIÇO</button></div>
</div>
<div id="pl-serv" class="tabpane">
  <div class="filters">
    <label>De<input type="date" id="pl-de"></label><label>Até<input type="date" id="pl-ate"></label>
    <label>Profissional<select id="pl-prest"></select></label>
    <label>Categoria<select id="pl-cat"></select></label>
    <label>Status do pagamento<select id="pl-st">${SIT_OPTS}</select></label>
    <label class="grow">Buscar<input type="search" id="pl-q" placeholder="Paciente, descrição ou código"></label>
  </div>
  <div class="card flush"><div class="scroll"><table class="stack" id="pl-tab"></table></div></div>
</div>
<div id="pl-prof" class="tabpane" hidden><div class="card flush"><div class="scroll"><table class="stack" id="pl-ptab"></table></div></div></div>`;

$('#pg-th-vet').innerHTML = `
<div class="pagehead">
  <p class="muted" style="margin:0">Radiologia, ultrassonografia e ortopedia. O repasse é digitado em cada procedimento.</p>
  <div class="acts w"><button class="btn primary big" data-newth>+ ADICIONAR PROCEDIMENTO</button></div>
</div>
<div id="th-banner"></div>
<div id="th-resumo" style="margin-bottom:16px"></div>
<div class="filters">
  <label>De<input type="date" id="th-de"></label><label>Até<input type="date" id="th-ate"></label>
  <label>Serviço<select id="th-fcat"></select></label>
  <label>Status do pagamento<select id="th-st">${SIT_OPTS}</select></label>
  <label class="grow">Buscar<input type="search" id="th-q" placeholder="Paciente ou procedimento"></label>
</div>
<div class="card flush"><div class="scroll"><table class="stack" id="th-tab"></table></div></div>`;

$('#pg-acertos').innerHTML = `
<div class="pagehead">
  <div class="acts"><button class="btn" id="ac-d1">Fechamento do dia 1</button><button class="btn" id="ac-d15">Fechamento do dia 15</button><button class="btn ghost" id="ac-prox">Ir para o próximo acerto</button></div>
</div>
<div id="ac-banner"></div>
<div class="grid actop" id="ac-top">
  <div class="card"><div class="calhead"><button class="ib" id="cal-prev" aria-label="Mês anterior">‹</button><b id="cal-t"></b><button class="ib" id="cal-next" aria-label="Próximo mês">›</button></div><div class="cal" id="cal"></div>
    <div class="legend"><span><i style="background:var(--tq)"></i>Dia de acerto</span><span><i style="background:var(--ok)"></i>Pago</span><span><i style="background:#d49a00"></i>Parcial</span><span><i style="background:var(--bd)"></i>Em atraso</span></div></div>
  <div class="card" id="ac-sum"></div>
</div>
<div class="sec"><h2 id="ac-dem-t">Demonstrativo por prestador</h2><div class="pcards" id="ac-cards"></div></div>
<div class="sec"><h2>Todos os fechamentos</h2><div class="card flush"><div class="scroll"><table class="stack" id="ac-hist"></table></div></div></div>`;

$('#pg-historico').innerHTML = `
<div class="pagehead"><div class="tabs"><button class="on" data-tab="hp-pag">Pagamentos</button><button data-tab="hp-log">Histórico de alterações</button></div></div>
<div id="hp-pag" class="tabpane">
  <div class="filters">
    <label>Prestador<select id="hp-prest"></select></label>
    <label>Data de<input type="date" id="hp-de"></label><label>Data até<input type="date" id="hp-ate"></label>
    <label>Mês<select id="hp-mes"><option value="0">Todos</option>${MES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></label>
    <label>Ano<select id="hp-ano"></select></label>
    <label>Status<select id="hp-st"><option value="">Todos</option><option value="pago">Pago</option><option value="parcial">Parcialmente pago</option><option value="estornado">Estornado</option></select></label>
  </div>
  <div class="card flush"><div class="scroll"><table class="stack" id="hp-tab"></table></div></div>
</div>
<div id="hp-log" class="tabpane" hidden>
  <div class="filters"><label class="grow">Buscar no histórico<input type="search" id="lg-q" placeholder="Paciente, prestador, ação…"></label></div>
  <div class="card"><ul class="log" id="lg-list" style="list-style:none;margin:0;padding:0"></ul></div>
</div>`;

const REPS = [
  ['ind', 'Produção individual por plantonista', 'Serviços e repasses de uma profissional'],
  ['geral', 'Produção geral das plantonistas', 'Todas as plantonistas lado a lado'],
  ['th', 'Produção da TH VET', 'Radiologia, ultrassom e ortopedia'],
  ['rep', 'Repasses por prestador', 'Devido, pago e pendente'],
  ['pagos', 'Pagamentos realizados', 'Pela data do pagamento'],
  ['pend', 'Pagamentos pendentes', 'Saldos em aberto por acerto'],
  ['fech', 'Fechamentos quinzenais', 'Acertos dos dias 1 e 15'],
  ['fat', 'Faturamento dos serviços', 'Valor cobrado por categoria'],
  ['ret', 'Valores retidos pela clínica', 'O que ficou para a clínica'],
  ['mensal', 'Financeiro mensal consolidado', 'Mês a mês, tudo junto']
];
let repSel = 'mensal';
$('#pg-relatorios').innerHTML = `
<div class="repgrid" id="rp-pick">${REPS.map(([k, t, s], i) => `<button class="repbtn" data-rep="${k}"><i>${i + 1}</i><span>${t}<small>${s}</small></span></button>`).join('')}</div>
<div class="filters">
  <label>De<input type="date" id="rp-de"></label><label>Até<input type="date" id="rp-ate"></label>
  <label>Prestador<select id="rp-prest"></select></label>
  <label>Categoria<select id="rp-cat"></select></label>
</div>
<div class="pagehead"><h2 id="rp-t" style="font-size:20px"></h2><div class="acts"><button class="btn" id="rp-xls">Exportar Excel</button><button class="btn" id="rp-pdf">Exportar PDF</button><button class="btn primary" id="rp-print">Imprimir demonstrativo</button></div></div>
<p class="muted small" id="rp-sub" style="margin-top:-8px"></p>
<div class="card flush"><div class="scroll"><table class="stack" id="rp-tab"></table></div></div>`;

$('#pg-prestadores').innerHTML = `
<div class="pagehead">
  <div class="filters" style="margin:0;flex:1"><label>Tipo<select id="pp-tipo"><option value="">Todos</option><option value="plantonista">Plantonistas</option><option value="thvet">TH VET</option><option value="recepcao">Recepção volante</option><option value="outro">Outros</option></select></label><label>Status<select id="pp-st"><option value="">Todos</option><option value="1">Ativos</option><option value="0">Inativos</option></select></label></div>
  <div class="acts w"><button class="btn primary big" data-newprest="">+ NOVO PRESTADOR</button></div>
</div>
<div class="card flush"><div class="scroll"><table class="stack" id="pp-tab"></table></div></div>`;

$('#pg-configuracoes').innerHTML = `
<div id="cf-banner"></div>
<div class="sec" style="margin-top:0"><h2>Categorias e regras de repasse <button class="btn sm primary adm" data-newcat>+ Nova categoria</button></h2>
  <p class="muted small" style="margin-top:-6px">Porcentagens, valores fixos e regras da internação. Uma mudança aqui vale só para os próximos lançamentos.</p>
  <div class="grid g2"><div class="card flush"><div class="scroll"><table class="stack" id="cf-cat-pl"></table></div></div><div class="card flush"><div class="scroll"><table class="stack" id="cf-cat-th"></table></div></div><div class="card flush"><div class="scroll"><table class="stack" id="cf-cat-rc"></table></div></div></div>
</div>
<div class="grid g2 sec">
  <div class="card"><h3>Datas dos acertos</h3>
    <div class="cfgrow"><label>Serviços até o dia (corte)<input id="cf-corte" inputmode="numeric"></label><label>Dia do 1º acerto (mês seguinte)<input id="cf-dia1" inputmode="numeric"></label><label>Dia do 2º acerto (mesmo mês)<input id="cf-dia2" inputmode="numeric"></label></div>
    <p class="small muted" id="cf-datas-txt"></p>
    <button class="btn primary adm" id="cf-datas-ok">Salvar datas</button></div>
  <div class="card"><h3>Formas de pagamento</h3><div class="chips" id="cf-formas"></div>
    <div class="cfgrow" style="margin-top:12px"><label>Nova forma<input id="cf-forma-n" placeholder="Ex.: Boleto"></label><button class="btn adm" id="cf-forma-add">Adicionar</button></div></div>
</div>
<div class="sec adm"><h2>Usuários do sistema <button class="btn sm primary" id="us-novo">+ Novo usuário</button></h2><div class="card flush"><div class="scroll"><table class="stack" id="cf-users"></table></div></div></div>
<div class="sec"><h2>Prestadores <button class="btn sm primary" data-newprest="">+ Cadastrar prestador</button></h2><div class="card flush"><div class="scroll"><table class="stack" id="cf-prest"></table></div></div></div>
<div class="grid g2 sec">
  <div class="card"><h3>Acesso e proteção de dados</h3><div id="cf-acesso" class="small"></div></div>
  <div class="card"><h3>Backup e exportação</h3><p class="small muted" style="margin-top:0">Baixe uma cópia completa dos dados. Guarde em local seguro: tem dados financeiros e pessoais.</p><div class="acts"><button class="btn" id="bk-xls">Baixar tudo em Excel</button><button class="btn" id="bk-json">Baixar backup (JSON)</button></div></div>
</div>`;

/* abas */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  const pg = b.closest('.page');
  b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  pg.querySelectorAll('.tabpane').forEach(p => p.hidden = p.id !== b.dataset.tab);
  render();
});

/* valores iniciais dos filtros */
(() => {
  const { y, m } = mesAtual();
  setv('d-mes', m);
  for (const p of ['pl', 'th', 'rp']) { setv(p + '-de', iniMes()); setv(p + '-ate', fimMes()); }
  setv('rp-de', Core.iso(y, 1, 1));
})();
function anos(sel) {
  const ys = new Set([new Date().getFullYear()]);
  for (const s of servs()) ys.add(+s.data.slice(0, 4));
  for (const p of pags()) ys.add(+p.data.slice(0, 4));
  const el = $(sel), v = el.value || String(new Date().getFullYear());
  el.innerHTML = [...ys].sort((a, b) => b - a).map(y => `<option>${y}</option>`).join('');
  el.value = [...el.options].some(o => o.value === v) ? v : String(new Date().getFullYear());
}
$('#hp-ano').innerHTML = `<option value="">Todos</option>`;

/* ===================== navegação ===================== */
function go() {
  const h = location.hash.slice(1);
  route = ROUTES[h] ? h : 'dashboard';
  $$('.page').forEach(p => p.hidden = !ready() || p.id !== 'pg-' + route);
  $$('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + route));
  $('#ptitle').textContent = ROUTES[route];
  document.body.classList.remove('nav-open');
  render();
}
addEventListener('hashchange', go);
$('#menu').onclick = () => document.body.classList.toggle('nav-open');
document.addEventListener('click', e => { if (document.body.classList.contains('nav-open') && !e.target.closest('#side,#menu')) document.body.classList.remove('nav-open'); });

let rq = 0;
function render() {
  if (rq) return;
  rq = requestAnimationFrame(() => {
    rq = 0; if (!ready()) return;
    $('#loading').hidden = true;
    $$('.page').forEach(p => p.hidden = p.id !== 'pg-' + route);
    document.body.classList.toggle('ro', !canW);
    $$('[data-newserv],[data-newth],[data-newprest],#ac-sum .btn.w').forEach(b => b.hidden = !canW);
    $$('.adm').forEach(b => b.hidden = !isAdmin);
    try { PAGES[route]?.(); } catch (e) { console.error(e); toast('Erro ao montar a tela: ' + e.message, true); }
    labelize($('#pg-' + route));
  });
}
const input = (ids, fn = render) => ids.forEach(i => $('#' + i)?.addEventListener('input', fn));
input(['d-mes', 'd-ano', 'd-prest', 'd-cat', 'pl-de', 'pl-ate', 'pl-prest', 'pl-cat', 'pl-st', 'pl-q', 'th-de', 'th-ate', 'th-fcat', 'th-st', 'th-q', 'hp-prest', 'hp-de', 'hp-ate', 'hp-mes', 'hp-ano', 'hp-st', 'lg-q', 'rp-de', 'rp-ate', 'rp-prest', 'rp-cat', 'pp-tipo', 'pp-st']);

/* ===================== filtros de serviço ===================== */
function filtrar({ grupo, de, ate, ano, mes, prest, cat, st, q } = {}) {
  q = (q || '').trim().toLowerCase();
  return servs().filter(s => {
    if (grupo && s.grupo !== grupo) return false;
    if (de && s.data < de) return false;
    if (ate && s.data > ate) return false;
    if (ano && +s.data.slice(0, 4) !== +ano) return false;
    if (+mes && +s.data.slice(5, 7) !== +mes) return false;
    if (prest && s.prestadorId !== prest) return false;
    if (cat && s.categoriaId !== cat) return false;
    if (st && grupo_(s).sit !== st) return false;
    if (q && !`${s.paciente} ${s.descricao || ''} ${s.codigo || ''} ${s.categoriaNome}`.toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => b.data.localeCompare(a.data) || (b.createdAt || 0) - (a.createdAt || 0));
}
const grupo_ = s => grupo(s.periodo, s.prestadorId);
const regraTxt = s => {
  if (s.regra === 'diaria') return 'Dia trabalhado';
  if (s.regra === 'desconto') return `Exame rodado na clínica · desconta ${R(s.precoExame ?? -s.repasse)} do repasse`;
  if (s.regra === 'internacao') return `${s.codigo || ''} · ${R(s.valorFixo)} + ${s.animais} × ${R(s.valorPorAnimal)}${s.ajusteManual ? ' · ajustado' : ''}`;
  if (s.regra === 'anestesia') return s.insumosProprios ? 'Insumos da plantonista' : 'Negociado' + (s.negociacao === 'valor' ? ' (valor)' : '');
  if (s.regra === 'manual') return s.excedeAutorizado ? 'Excedente autorizado' : '';
  return s.ajusteManual ? 'Ajustado manualmente' : '';
};
function acoesAtend(g) {
  const s = g[0], tr = fechado(s.periodo);
  if (g.length === 1) return acoesServ(s);
  return `<button class="ib" data-act="ver" data-id="${esc(s.id)}" title="Detalhes">Ver</button>` +
    (canW && !tr ? `<button class="ib" data-act="edit" data-id="${esc(s.id)}">Editar</button>${isAdmin ? `<button class="ib del" data-act="delat" data-id="${esc(s.id)}">Excluir</button>` : ''}` : (tr ? '<small>Período fechado</small>' : ''));
}
function acoesServ(s) {
  const tr = fechado(s.periodo);
  return `<button class="ib" data-act="ver" data-id="${esc(s.id)}" title="Detalhes">Ver</button>` +
    (canW && !tr ? `<button class="ib" data-act="edit" data-id="${esc(s.id)}">Editar</button>${isAdmin ? `<button class="ib del" data-act="del" data-id="${esc(s.id)}">Excluir</button>` : ''}` : (tr ? '<small>Período fechado</small>' : ''));
}

/* ===================== DASHBOARD ===================== */
const CH = {};
function chart(id, cfg) {
  if (!window.Chart) return;
  CH[id]?.destroy();
  const ink = getComputedStyle(document.body).color;
  Chart.defaults.color = ink; Chart.defaults.font.family = 'Manrope, system-ui, sans-serif'; Chart.defaults.borderColor = 'rgba(120,150,160,.18)';
  cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: cfg.data.datasets.length > 1, position: 'bottom' }, tooltip: { callbacks: { label: c => `${c.dataset.label ? c.dataset.label + ': ' : ''}${R(Math.round((c.parsed.x != null && cfg.options?.indexAxis === 'y' ? c.parsed.x : c.parsed.y) * 100))}` } } }, scales: {} }, cfg.options || {});
  const money = { ticks: { callback: v => 'R$ ' + (+v).toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }) } };
  if (cfg.type !== 'doughnut') { if (cfg.options.indexAxis === 'y') cfg.options.scales = { x: { ...money, stacked: !!cfg.stacked, beginAtZero: true }, y: { stacked: !!cfg.stacked } }; else cfg.options.scales = { y: { ...money, stacked: !!cfg.stacked, beginAtZero: true }, x: { stacked: !!cfg.stacked } }; }
  delete cfg.stacked;
  CH[id] = new Chart($('#' + id), cfg);
}
const TQ = '#0a9fb0', TQ2 = '#8fd8e0', OK = '#1a8a4b', WR = '#e0a100';
function meses(n, y, m, f) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1), yy = d.getFullYear(), mm = d.getMonth() + 1;
    const l = filtrar({ ano: yy, mes: mm, prest: f.prest, cat: f.cat });
    out.push({ lb: MESC[mm - 1] + '/' + String(yy).slice(2), v: sumBy(l, s => s.valor), r: sumBy(l, s => s.repasse), c: sumBy(l, s => s.clinica), n: l.length });
  }
  return out;
}
function rDashboard() {
  anos('#d-ano');
  opts('#d-prest', prests().map(p => [p.id, p.nome + (p.ativo === false ? ' (inativo)' : '')]), 'Todos');
  opts('#d-cat', cats().map(c => [c.id, (c.grupo === 'thvet' ? 'TH VET · ' : '') + c.nome]), 'Todos');
  const f = { mes: val('d-mes'), ano: val('d-ano'), prest: val('d-prest'), cat: val('d-cat') };
  const l = filtrar(f), a = alocar(l);
  const pend = l => alocar(l).pendente;
  const perTxtF = (+f.mes ? MES[f.mes - 1] + ' de ' : 'Ano de ') + f.ano;
  const k = [
    ['Serviços realizados', R(sumBy(l, s => s.valor)), 'tq', `Valor cobrado · ${perTxtF}`],
    ['Repasses previstos', R(a.previsto), '', 'Total a repassar'],
    ['Repasses já pagos', R(a.pago), 'ok', ''],
    ['Repasses pendentes', R(a.pendente), a.pendente > 0 ? 'wr' : '', a.receber ? `A receber de prestadores: ${R(a.receber)}` : ''],
    ['Devido às plantonistas', R(pend(l.filter(s => s.grupo === 'plantonista'))), '', 'Pendente'],
    ['Devido à TH VET', R(pend(l.filter(s => s.grupo === 'thvet'))), '', 'Pendente'],
    ['Ficou para a clínica', R(sumBy(l, s => s.clinica)), 'ok', ''],
    ['Procedimentos realizados', l.length.toLocaleString('pt-BR'), '', 'Quantidade de lançamentos']
  ];
  $('#d-kpis').innerHTML = k.map(([t, v, c, s]) => `<div class="kpi ${c}"><span>${t}</span><b>${v}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('');

  // próximo acerto
  const N = Core.proximoAcerto(hoje(), CFG), pN = periodo(N.key);
  const pids = prests().map(p => p.id);
  const gs = pids.map(pid => ({ pid, ...grupo(N.key, pid) })).filter(g => g.devido > 0 || g.pago > 0);
  const dias = Math.round((new Date(N.key + 'T12:00') - new Date(hoje() + 'T12:00')) / 864e5);
  let atrasado = 0;
  for (const kk of M().keys) if (kk < N.key) for (const pid of pids) { const g = grupo(kk, pid); if (g.saldo > 0) atrasado += g.saldo; }
  $('#d-hero').innerHTML = `
    <div><div class="lbl">Próximo acerto · ${tipoAc(N)}</div><div class="date">${fd(N.key)}</div>
      <span class="cd">${dias === 0 ? 'É hoje' : dias === 1 ? 'Falta 1 dia' : `Faltam ${dias} dias`}</span>
      <p style="margin:12px 0 0;opacity:.95">Serviços de ${perTxt(pN)}</p>
      <a class="btn" href="#acertos">Abrir acertos</a></div>
    <div class="facts">
      <div><span>Previsto para pagar</span><b>${R(sumBy(gs, g => Math.max(0, g.saldo)))}</b></div>
      <div><span>Prestadores com valores</span><b>${gs.filter(g => g.saldo > 0).length}</b></div>
      <div><span>Já pago neste acerto</span><b>${R(sumBy(gs, g => g.pago))}</b></div>
      <div><span>Em atraso de acertos anteriores</span><b>${R(atrasado)}</b></div>
    </div>`;
  // último acerto (quem já recebeu)
  const U0 = Core.acertoAnterior(N, CFG); const last = N.key === hoje() ? N : U0;
  const gl = pids.map(pid => ({ pid, ...grupo(last.key, pid) })).filter(g => g.devido > 0 || g.pago > 0);
  const li = (g, ok) => `<li><span>${esc(pName(g.pid))}</span><b>${ok ? R(g.pago) : R(g.saldo)}</b></li>`;
  const rec = gl.filter(g => g.saldo <= 0), nrec = gl.filter(g => g.saldo > 0);
  $('#d-rec').innerHTML = (rec.length ? rec.map(g => li(g, 1)).join('') : '<li class="muted">Ninguém recebeu ainda.</li>') + `<li class="muted small">Acerto de ${fd(last.key)} · serviços de ${perTxt(periodo(last.key))}</li>`;
  $('#d-nrec').innerHTML = (nrec.length ? nrec.map(g => li(g, 0)).join('') : '<li class="muted">Nenhum saldo pendente.</li>') + `<li class="muted small">Valores mostram o saldo que falta pagar.</li>`;

  // gráficos
  const ay = +f.ano, am = +f.mes || (ay === mesAtual().y ? mesAtual().m : 12);
  const m6 = meses(6, ay, am, f), m12 = meses(12, ay, am, f);
  chart('c-prod', { type: 'bar', data: { labels: m6.map(x => x.lb), datasets: [{ label: 'Valor cobrado', data: m6.map(x => x.v / 100), backgroundColor: TQ, borderRadius: 6 }] } });
  const pp = pagoPorServico(l);
  const ord = Object.keys(pp).sort((x, y) => pp[y].previsto - pp[x].previsto);
  const nomes = ord.map(id => pName(id));
  chart('c-rep', { type: 'bar', options: { indexAxis: 'y' }, data: { labels: nomes, datasets: [{ label: 'Repasse', data: ord.map(id => pp[id].previsto / 100), backgroundColor: TQ, borderRadius: 6 }] } });
  chart('c-comp', { type: 'bar', stacked: true, options: { indexAxis: 'y' }, data: { labels: nomes, datasets: [{ label: 'Recebido', data: ord.map(id => pp[id].pago / 100), backgroundColor: OK, borderRadius: 4 }, { label: 'Pendente', data: ord.map(id => pp[id].pendente / 100), backgroundColor: WR, borderRadius: 4 }] } });
  chart('c-ret', { type: 'bar', data: { labels: m6.map(x => x.lb), datasets: [{ label: 'Clínica', data: m6.map(x => x.c / 100), backgroundColor: OK, borderRadius: 6 }] } });
  chart('c-evo', { type: 'line', data: { labels: m12.map(x => x.lb), datasets: [{ label: 'Faturado', data: m12.map(x => x.v / 100), borderColor: TQ, backgroundColor: TQ, tension: .3 }, { label: 'Repasses', data: m12.map(x => x.r / 100), borderColor: WR, backgroundColor: WR, tension: .3 }, { label: 'Clínica', data: m12.map(x => x.c / 100), borderColor: OK, backgroundColor: OK, tension: .3 }] } });
}

/* ===================== PLANTONISTAS ===================== */
function totFoot(l, cols) { return `<tfoot><tr>${cols}</tr></tfoot>`; }
function rPlantonistas() {
  opts('#pl-prest', prests('plantonista').map(p => [p.id, p.nome + (p.ativo === false ? ' (inativa)' : '')]), 'Todas');
  opts('#pl-cat', cats('plantonista').map(c => [c.id, c.nome]), 'Todas');
  if (!$('#pl-serv').hidden) {
    const l = filtrar({ grupo: 'plantonista', de: val('pl-de'), ate: val('pl-ate'), prest: val('pl-prest'), cat: val('pl-cat'), st: val('pl-st'), q: val('pl-q') });
    // Um lançamento (atendimento) por linha, com todos os serviços dentro dele e os valores somados
    const grupos = [], porChave = {};
    for (const x of l) { const k = x.atendimentoId || x.id; if (!porChave[k]) grupos.push(porChave[k] = []); porChave[k].push(x); }
    grupos.forEach(g => g.sort((a, b) => (a.itemOrdem ?? 0) - (b.itemOrdem ?? 0)));
    const somaV = g => g.some(x => x.valor != null) ? sumBy(g, x => x.valor) : null;
    const somaC = g => g.some(x => x.clinica != null) ? sumBy(g, x => x.clinica) : null;
    const linha = g => {
      const s = g[0], um = g.length === 1;
      const lista = `<ul class="svlist">${g.map(x => `<li><span><b>${esc(x.categoriaNome)}</b>${x.descricao ? ` · ${esc(x.descricao)}` : ''}${regraTxt(x) ? `<small>${esc(regraTxt(x))}</small>` : ''}</span>${um ? '' : x.regra === 'desconto' ? `<span class="svv">desconto = <b>${RN(x.repasse)}</b></span>` : `<span class="svv">${R(x.valor)} × ${PCT(x.percentual)} = <b>${RN(x.repasse)}</b></span>`}</li>`).join('')}</ul>`;
      return `<tr><td>${fd(s.data)}</td><td><b>${esc(s.paciente)}</b>${s.obs ? `<small>${esc(s.obs)}</small>` : ''}${um ? '' : `<small>${g.length} serviços neste lançamento</small>`}</td><td>${esc(pName(s.prestadorId))}</td><td>${lista}</td><td class="n">${R(somaV(g))}</td><td class="n">${um ? PCT(s.percentual) : '—'}</td><td class="n"><b>${RN(sumBy(g, x => x.repasse))}</b></td><td class="n">${R(somaC(g))}</td><td>${sitBadge(grupo_(s).sit)}</td><td class="act">${acoesAtend(g)}</td></tr>`;
    };
    $('#pl-tab').innerHTML = `<thead><tr><th>Data</th><th>Paciente</th><th>Plantonista</th><th>Serviços</th><th class="n">Valor total</th><th class="n">%</th><th class="n">Repasse</th><th class="n">Clínica</th><th>Status</th><th></th></tr></thead>
    <tbody>${grupos.length ? grupos.map(linha).join('') : `<tr><td colspan="10" class="empty">Nenhum lançamento neste filtro.${canW ? ' Clique em <b>+ NOVO SERVIÇO</b> para lançar.' : ''}</td></tr>`}</tbody>
    <tfoot><tr><td colspan="4">Lançamentos: ${grupos.length} · Serviços: ${l.length}</td><td class="n">${R(sumBy(l, s => s.valor))}</td><td></td><td class="n">${R(sumBy(l, s => s.repasse))}</td><td class="n">${R(sumBy(l, s => s.clinica))}</td><td colspan="2"></td></tr></tfoot>`;
  } else tabelaProf('#pl-ptab', 'plantonista');
}
function resumoPrest(pid) {
  const l = servs().filter(s => s.prestadorId === pid);
  const keys = [...new Set(l.map(s => s.periodo).concat(pags().filter(p => p.prestadorId === pid).map(p => p.key)))];
  const sc = somaContas(keys.map(k => grupo(k, pid)));
  // rep/saldo mantidos para o histórico e o PDF; cada acerto é uma conta separada
  return { n: l.length, valor: sumBy(l, s => s.valor), rep: sc.devido - sc.receber, pago: sc.pago, saldo: sc.falta - sc.receber, devido: sc.devido, falta: sc.falta, receber: sc.receber, l };
}
function faltaTxt(r) {
  if (r.falta > 0) return `<b class="wrc">${R(r.falta)}</b>${r.receber > 0 ? `<small>e deve ${R(r.receber)} à clínica</small>` : ''}`;
  if (r.receber > 0) return `<span class="bd atraso">Deve ${R(r.receber)} à clínica</span>`;
  if (r.devido > 0) return '<span class="bd pago">Tudo pago</span>';
  return '<span class="muted">—</span>';
}
function tabelaProf(sel, tipo, filtro) {
  let l = prests(tipo);
  if (filtro) l = l.filter(filtro);
  $(sel).innerHTML = `<thead><tr><th>Nome</th><th>Tipo</th><th>Status</th><th class="n" title="Quanto a clínica ainda deve a este prestador, somando todos os acertos">Falta pagar</th><th class="n" title="Tudo o que o prestador tem a receber pelos serviços lançados">Total a receber</th><th class="n" title="Pagamentos já registrados">Já pago</th><th class="n" title="Quantidade de serviços lançados">Serviços</th><th class="n" title="Valor cobrado dos clientes nesses serviços">Cobrado dos clientes</th><th></th></tr></thead><tbody>${l.length ? l.map(p => {
    const r = resumoPrest(p.id);
    return `<tr><td><b>${esc(p.nome)}</b>${p.tel ? `<small>${esc(p.tel)}</small>` : ''}</td><td>${TIPO[p.tipo] || '—'}</td><td>${p.ativo === false ? '<span class="bd est" style="text-decoration:none">Inativo</span>' : '<span class="bd pago">Ativo</span>'}</td><td class="n">${faltaTxt(r)}</td><td class="n">${R(r.devido)}</td><td class="n">${R(r.pago)}</td><td class="n">${r.n}</td><td class="n">${p.tipo === 'recepcao' ? '<span class="muted">—</span>' : R(r.valor)}</td>
    <td class="act"><button class="ib" data-act="phist" data-id="${esc(p.id)}">Histórico</button>${canW ? `<button class="ib" data-act="pedit" data-id="${esc(p.id)}">Editar</button><button class="ib" data-act="ptog" data-id="${esc(p.id)}">${p.ativo === false ? 'Ativar' : 'Desativar'}</button>` : ''}${isAdmin && !r.n && !pags().some(x => x.prestadorId === p.id) ? `<button class="ib del" data-act="pdel" data-id="${esc(p.id)}">Excluir</button>` : ''}</td></tr>`;
  }).join('') : `<tr><td colspan="9" class="empty">Nenhum prestador cadastrado.</td></tr>`}</tbody>`;
  const t = $(sel); if (t && !t.parentElement.previousElementSibling?.classList?.contains('ajuda')) t.parentElement.insertAdjacentHTML('beforebegin', '<p class="ajuda"><b>Falta pagar</b> = Total a receber − Já pago, somando todos os acertos. Enquanto nenhum pagamento for registrado em <b>Acertos Quinzenais</b>, ele fica igual ao total a receber.</p>');
}

/* ===================== TH VET ===================== */
function rTh() {
  const th = prests('thvet');
  $('#th-banner').innerHTML = th.length ? '' : `<div class="banner">Cadastre a TH VET como prestador para lançar procedimentos. <button class="btn sm" data-newprest="thvet">Cadastrar TH VET</button></div>`;
  opts('#th-fcat', cats('thvet').map(c => [c.id, c.nome]), 'Todos');
  const l = filtrar({ grupo: 'thvet', de: val('th-de'), ate: val('th-ate'), cat: val('th-fcat'), st: val('th-st'), q: val('th-q') });
  const pagar = sumBy(l.filter(s => s.repasse > 0), s => s.repasse);
  const receber = -sumBy(l.filter(s => s.repasse < 0), s => s.repasse);
  const liq = pagar - receber, a = alocar(l), falta = liq - a.pago;
  const tipos = [['radiologia', 'Radiologia'], ['ultrassom', 'Ultrassonografia'], ['ortopedia', 'Ortopedia'], ['neurologia', 'Neurologia'], ['exame', 'Exames rodados na clínica']].map(([k, t]) => {
    const x = l.filter(s => s.resumo === k);
    return x.length ? `<span>${t}: <b>${x.length}</b> · ${k === 'exame' ? 'desconto ' + R(-sumBy(x, s => s.repasse)) : 'cobrado ' + R(sumBy(x, s => s.valor))}</span>` : '';
  }).join('');
  $('#th-resumo').innerHTML = `
    <div class="thres">
      <div class="thbox"><span>A clínica tem a pagar à TH VET</span><b>${R(pagar)}</b><small>Repasse dos procedimentos</small></div>
      <div class="thop">−</div>
      <div class="thbox rec"><span>A clínica tem a receber da TH VET</span><b>${R(receber)}</b><small>Exames da TH VET rodados na clínica</small></div>
      <div class="thop">=</div>
      <div class="thbox tot ${liq < 0 ? 'neg' : ''}"><span>${liq < 0 ? 'Saldo: a TH VET deve à clínica' : 'Saldo: a clínica paga à TH VET'}</span><b>${R(Math.abs(liq))}</b><small>${liq > 0 ? `Já pago ${R(a.pago)} · falta pagar ${R(Math.max(0, falta))}` : liq < 0 ? 'Desconte no próximo acerto' : 'Nada a acertar'}</small></div>
    </div>
    <div class="thsub"><span>Procedimentos: <b>${l.filter(s => s.regra !== 'desconto').length}</b></span><span>Cobrado dos clientes: <b>${R(sumBy(l, s => s.valor))}</b></span><span>Ficou para a clínica: <b>${R(sumBy(l, s => s.clinica))}</b></span></div>
    ${tipos ? `<div class="thsub tipos">${tipos}</div>` : ''}
    <p class="muted small" style="margin:8px 0 0">Valores do período e dos filtros escolhidos abaixo.</p>`;
  const pg_ = s => s.repasse > 0 ? `<b>${R(s.repasse)}</b>` : '—', rc_ = s => s.repasse < 0 ? `<b class="okc">${R(-s.repasse)}</b>` : '—';
  $('#th-tab').innerHTML = `<thead><tr><th>Data</th><th>Paciente</th><th>Serviço</th><th>Procedimento</th><th class="n">Cobrado do cliente</th><th class="n">A pagar à TH VET</th><th class="n">A receber da TH VET</th><th class="n">Fica para a clínica</th><th>Status</th><th></th></tr></thead>
  <tbody>${l.length ? l.map(s => `<tr><td>${fd(s.data)}</td><td>${esc(s.paciente)}</td><td>${esc(s.categoriaNome)}${th.length > 1 ? `<small>${esc(pName(s.prestadorId))}</small>` : ''}</td><td>${esc(s.descricao || '—')}${regraTxt(s) && s.regra !== 'desconto' ? `<small>${esc(regraTxt(s))}</small>` : ''}</td><td class="n">${s.regra === 'desconto' ? '—' : R(s.valor)}</td><td class="n">${pg_(s)}</td><td class="n">${rc_(s)}</td><td class="n">${R(s.clinica)}</td><td>${sitBadge(grupo_(s).sit)}</td><td class="act">${acoesServ(s)}</td></tr>`).join('') : `<tr><td colspan="10" class="empty">Nenhum procedimento neste filtro.</td></tr>`}</tbody>
  <tfoot><tr><td colspan="4">${l.length} lançamento(s)</td><td class="n">${R(sumBy(l, s => s.valor))}</td><td class="n">${R(pagar)}</td><td class="n">${R(receber)}</td><td class="n">${R(sumBy(l, s => s.clinica))}</td><td colspan="2"></td></tr></tfoot>`;
}

/* ===================== ACERTOS ===================== */
let acKey = null, calY = 0, calM = 0;
function selAc(key) { acKey = key; const [y, m] = key.split('-').map(Number); calY = y; calM = m; render(); }
$('#cal-prev').onclick = () => { calM--; if (calM < 1) { calM = 12; calY--; } render(); };
$('#cal-next').onclick = () => { calM++; if (calM > 12) { calM = 1; calY++; } render(); };
$('#ac-prox').onclick = () => selAc(Core.proximoAcerto(hoje(), CFG).key);
const proxTipo = t => { let p = Core.proximoAcerto(hoje(), CFG); for (let i = 0; i < 3 && p.tipo !== t; i++) p = Core.acertoSeguinte(p, CFG); return p.key; };
$('#ac-d1').onclick = () => selAc(proxTipo('inicio'));
$('#ac-d15').onclick = () => selAc(proxTipo('meio'));
document.addEventListener('keydown', e => { const d = e.target.closest?.('[data-ac]'); if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); d.click(); } });
document.addEventListener('click', e => { const d = e.target.closest('[data-ac]'); if (d) { selAc(d.dataset.ac); if (route !== 'acertos') location.hash = 'acertos'; } });

function gruposDo(key) {
  const ids = new Set(servs().filter(s => s.periodo === key).map(s => s.prestadorId));
  pags().filter(p => p.key === key).forEach(p => ids.add(p.prestadorId));
  return [...ids].map(pid => ({ pid, ...grupo(key, pid) })).sort((a, b) => (D.P[a.pid]?.tipo || '').localeCompare(D.P[b.pid]?.tipo || '') * -1 || pName(a.pid).localeCompare(pName(b.pid), 'pt-BR'));
}
function sitAcerto(key) {
  const gs = gruposDo(key).filter(g => g.sit);
  if (!gs.length) return '';
  if (gs.every(g => g.sit === 'pago')) return 'pago';
  if (gs.some(g => g.sit === 'atraso')) return 'atraso';
  if (gs.some(g => g.sit === 'parcial' || g.sit === 'pago')) return 'parcial';
  return '';
}
function rAcertos() {
  if (!acKey) selAc(Core.proximoAcerto(hoje(), CFG).key);
  const p = periodo(acKey), gs = gruposDo(acKey), F = D.F[acKey];
  // calendário
  $('#cal-t').textContent = `${MES[calM - 1]} de ${calY}`;
  const first = new Date(calY, calM - 1, 1), start = (first.getDay() + 6) % 7, ult = Core.ultimoDia(calY, calM);
  const pays = Object.fromEntries(Core.acertosNoMes(calY, calM, CFG).map(x => [x.key, x]));
  let h = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => `<div class="h">${x}</div>`).join('');
  for (let i = 0; i < start; i++) h += '<div class="d o"></div>';
  for (let d = 1; d <= ult; d++) {
    const k = Core.iso(calY, calM, d), pay = pays[k];
    h += pay ? `<div class="d pay ${sitAcerto(k)} ${k === acKey ? 'sel' : ''} ${k === hoje() ? 't' : ''}" data-ac="${k}" role="button" tabindex="0" title="Acerto de ${fd(k)}">${d}</div>` : `<div class="d ${k === hoje() ? 't' : ''}">${d}</div>`;
  }
  $('#cal').innerHTML = h;
  // resumo
  const sc = somaContas(gs), dev = sc.devido, pago = sc.pago;
  const dias = Math.round((new Date(acKey + 'T12:00') - new Date(hoje() + 'T12:00')) / 864e5);
  const rodando = hoje() <= p.ate;
  $('#ac-sum').innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start">
      <div><small class="muted" style="font-weight:700">${tipoAc(p)}${acKey === Core.proximoAcerto(hoje(), CFG).key ? ' · próximo acerto' : ''}</small><h2 style="font-size:28px;font-weight:800;margin:2px 0">Acerto de ${fd(acKey)}</h2>
      <div class="muted">Período de referência: <b style="color:var(--ink)">${perTxt(p)}</b> · ${dias > 0 ? `faltam ${dias} dia(s)` : dias === 0 ? 'é hoje' : `foi há ${-dias} dia(s)`}</div></div>
      <div class="acts"><button class="ib" data-ac="${Core.acertoAnterior(p, CFG).key}" aria-label="Acerto anterior">‹ Anterior</button><button class="ib" data-ac="${Core.acertoSeguinte(p, CFG).key}" aria-label="Próximo acerto">Seguinte ›</button></div>
    </div>
    <div class="kpis" style="margin:14px 0">
      <div class="kpi ${sc.falta > 0 ? 'wr' : ''}"><span>Saldo pendente</span><b>${R(sc.falta)}</b>${sc.receber ? `<small>A receber de prestadores: ${R(sc.receber)}</small>` : ''}</div>
      <div class="kpi tq"><span>Devido</span><b>${R(dev)}</b></div>
      <div class="kpi ok"><span>Pago</span><b>${R(pago)}</b></div>
      <div class="kpi"><span>Prestadores</span><b style="font-size:15px;line-height:1.3">${gs.map(g => esc(pName(g.pid))).join(', ') || '—'}</b></div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
      ${F?.status === 'fechado' ? `<span class="bd fechado">Período fechado em ${fdt(F.fechadoEm)}</span>${isAdmin ? '<button class="btn sm" id="ac-reabrir">Reabrir período</button>' : '<small class="muted">Só o administrador reabre.</small>'}` :
      `<span class="bd neutro">${rodando ? 'Período em andamento' : 'Período aberto'}</span>${isAdmin ? `<button class="btn sm primary" id="ac-fechar">Fechar período</button>` : ''}`}
      ${F?.reabertoEm ? `<small class="muted">Reaberto em ${fdt(F.reabertoEm)}: ${esc(F.motivo || '')}</small>` : ''}
      <button class="btn sm ghost" id="ac-pdf">Demonstrativo geral (PDF)</button>
    </div>`;
  $('#ac-fechar') && ($('#ac-fechar').onclick = () => fecharPeriodo(acKey));
  $('#ac-reabrir') && ($('#ac-reabrir').onclick = () => reabrirPeriodo(acKey));
  $('#ac-pdf').onclick = () => pdfAcerto(acKey);
  // pendências antigas
  let atr = [];
  for (const k of [...M().keys].filter(k => k < acKey).sort()) for (const g of gruposDo(k)) if (g.saldo > 0) atr.push([k, g]);
  $('#ac-banner').innerHTML = atr.length ? `<div class="banner">Há ${atr.length} saldo(s) em aberto de acertos anteriores, somando ${R(sumBy(atr, x => x[1].saldo))}: ${atr.slice(0, 4).map(([k, g]) => `<button class="btn sm" data-ac="${k}">${esc(pName(g.pid))} · ${fd(k)}</button>`).join(' ')}</div>` : '';
  // cartões
  $('#ac-dem-t').textContent = `Demonstrativo por prestador · ${perTxt(p)}`;
  $('#ac-cards').innerHTML = gs.length ? gs.map(g => cardPrest(acKey, g)).join('') : `<div class="card muted">Nenhum serviço lançado neste período.</div>`;
  // histórico de fechamentos
  const keys = [...M().keys].sort().reverse();
  $('#ac-hist').innerHTML = `<thead><tr><th>Acerto</th><th>Tipo</th><th>Período</th><th>Prestadores</th><th class="n">Saldo</th><th class="n">Devido</th><th class="n">Pago</th><th>Fechamento</th><th></th></tr></thead><tbody>${keys.length ? keys.map(k => {
    const g = gruposDo(k), pp = periodo(k), sc = somaContas(g), d = sc.devido, pg = sc.pago;
    return `<tr><td><b>${fd(k)}</b></td><td>${tipoAc(pp)}</td><td>${perTxt(pp)}</td><td><ul class="pnomes">${g.map(x => `<li><span>${esc(pName(x.pid))}</span><span class="muted">${x.saldo > 0 ? 'falta ' + R(x.saldo) : x.saldo < 0 ? (x.devido < 0 ? 'deve ' + R(-x.saldo) : 'pago a mais ' + R(-x.saldo)) : 'quitado'}</span></li>`).join('')}</ul></td><td class="n"><b>${R(sc.falta)}</b>${sc.receber ? `<small>a receber ${R(sc.receber)}</small>` : ''}</td><td class="n">${R(d)}</td><td class="n">${R(pg)}</td><td>${fechado(k) ? '<span class="bd fechado">Fechado</span>' : '<span class="bd neutro">Aberto</span>'} ${sitAcerto(k) ? sitBadge(sitAcerto(k)) : ''}</td><td class="act"><button class="ib" data-ac="${k}">Abrir</button></td></tr>`;
  }).join('') : '<tr><td colspan="9" class="empty">Nenhum fechamento ainda.</td></tr>'}</tbody>`;
}
function porResumo(l) {
  const r = {};
  for (const s of l) { const k = s.resumo || 'outro'; (r[k] = r[k] || { n: 0, v: 0 }); r[k].n += s.meia ? 0.5 : 1; r[k].v += s.repasse || 0; }
  return r;
}
function cardPrest(key, g) {
  const p = D.P[g.pid], l = servs().filter(s => s.periodo === key && s.prestadorId === g.pid);
  const isTh = p?.tipo === 'thvet';
  const res = porResumo(l);
  const ordem = isTh ? ['radiologia', 'ultrassom', 'ortopedia', 'neurologia', 'exame', 'outro'] : ['diaria', 'anestesia', 'consulta', 'procedimento', 'vacinacao', 'internacao', 'encaminhado', 'exame', 'outro'];
  const porCat = {};
  for (const s of l) { (porCat[s.categoriaNome] = porCat[s.categoriaNome] || { n: 0, v: 0 }); porCat[s.categoriaNome].n++; porCat[s.categoriaNome].v += s.repasse; }
  return `<article class="pcard">
    <header><div><small>${TIPO[p?.tipo] || 'Prestador'}</small><b>${esc(pName(g.pid))}</b></div>${sitBadge(g.sit)}</header>
    <div class="body">
      <div class="counts">${ordem.filter(k => res[k] || (!['outro', 'exame', 'diaria'].includes(k) && p?.tipo !== 'recepcao')).map(k => `<span>${RESUMO[k]}: ${isTh ? R(res[k]?.v || 0) : (res[k]?.n || 0).toLocaleString('pt-BR')}</span>`).join('')}</div>
      <table><thead><tr><th>Categoria</th><th class="n">Qtd</th><th class="n">Repasse</th></tr></thead><tbody>${Object.entries(porCat).map(([n, x]) => `<tr><td>${esc(n)}</td><td class="n">${x.n}</td><td class="n">${R(x.v)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Sem serviços neste período.</td></tr>'}</tbody></table>
      <div class="money"><div><span>Saldo</span><b style="color:${g.saldo > 0 ? 'var(--wr)' : 'inherit'}">${R(g.saldo)}</b></div><div><span>Devido</span><b>${R(g.devido)}</b></div><div><span>Pago</span><b style="color:var(--ok)">${R(g.pago)}</b></div></div>
    </div>
    <footer>${canW && g.saldo > 0 ? `<button class="btn primary sm" data-act="pagar" data-key="${key}" data-id="${esc(g.pid)}">REGISTRAR PAGAMENTO</button>` : ''}<button class="btn sm" data-act="acserv" data-key="${key}" data-id="${esc(g.pid)}">Serviços</button><button class="btn sm" data-act="acpags" data-key="${key}" data-id="${esc(g.pid)}">Pagamentos</button><button class="btn sm ghost" data-act="acpdf" data-key="${key}" data-id="${esc(g.pid)}">PDF</button></footer>
  </article>`;
}
async function fecharPeriodo(key) {
  const p = periodo(key), gs = gruposDo(key);
  const aviso = hoje() <= p.ate ? ' Atenção: o período ainda não terminou.' : '';
  const r = await confirmar('Fechar período', `Fechar o acerto de ${fd(key)} (serviços de ${perTxt(p)}). Depois de fechado, ninguém consegue lançar, editar ou excluir serviços desse período sem reabrir.${aviso}`, { ok: 'Fechar período' });
  if (!r.ok) return;
  const snap = Object.fromEntries(gs.map(g => [g.pid, g.devido]));
  if (await w(() => put('fechamentos', key, { status: 'fechado', fechadoEm: Date.now(), fechadoPor: me, snapshot: snap, de: p.de, ate: p.ate, reabertoEm: D.F[key]?.reabertoEm || null, motivo: D.F[key]?.motivo || null }), 'Período fechado'))
    log('Fechou período', `Acerto ${fd(key)} · ${perTxt(p)} · total ${R(sumBy(gs, g => g.devido))}`, key);
}
async function reabrirPeriodo(key) {
  if (!isAdmin) return toast('Só o administrador pode reabrir um período.', true);
  const r = await confirmar('Reabrir período', `O acerto de ${fd(key)} volta a aceitar lançamentos e alterações.`, { ok: 'Reabrir', motivo: true, perigo: true });
  if (!r.ok) return;
  if (await w(() => upd('fechamentos', key, { status: 'aberto', reabertoEm: Date.now(), reabertoPor: me, motivo: r.motivo }), 'Período reaberto'))
    log('Reabriu período', `Acerto ${fd(key)} · motivo: ${r.motivo}`, key);
}

/* ===================== HISTÓRICO ===================== */
function linhasPag() {
  // saldo restante depois de cada pagamento, na ordem em que foram feitos
  const by = {};
  for (const p of pags()) (by[p.key + '|' + p.prestadorId] = by[p.key + '|' + p.prestadorId] || []).push(p);
  const out = [];
  for (const k in by) {
    const [key, pid] = k.split('|'); const dev = M().dev[k] || 0; let acc = 0;
    for (const p of by[k].sort((a, b) => a.data.localeCompare(b.data) || a.createdAt - b.createdAt)) {
      if (!p.estornado) acc += p.valor;
      out.push({ p, key, pid, devido: dev, saldo: dev - acc, st: p.estornado ? 'estornado' : (dev - acc <= 0 ? 'pago' : 'parcial') });
    }
  }
  return out.sort((a, b) => b.p.data.localeCompare(a.p.data) || b.p.createdAt - a.p.createdAt);
}
function rHistorico() {
  opts('#hp-prest', prests().map(p => [p.id, p.nome]), 'Todos');
  const ys = [...new Set(pags().map(p => p.data.slice(0, 4)))].sort().reverse();
  opts('#hp-ano', ys.map(y => [y, y]), 'Todos');
  if (!$('#hp-pag').hidden) {
    const f = { pid: val('hp-prest'), de: val('hp-de'), ate: val('hp-ate'), mes: +val('hp-mes'), ano: val('hp-ano'), st: val('hp-st') };
    const l = linhasPag().filter(x => (!f.pid || x.pid === f.pid) && (!f.de || x.p.data >= f.de) && (!f.ate || x.p.data <= f.ate) && (!f.mes || +x.p.data.slice(5, 7) === f.mes) && (!f.ano || x.p.data.startsWith(f.ano)) && (!f.st || x.st === f.st));
    const bd = { pago: '<span class="bd pago">Pago</span>', parcial: '<span class="bd parcial">Parcialmente pago</span>', estornado: '<span class="bd est">Estornado</span>' };
    $('#hp-tab').innerHTML = `<thead><tr><th>Data</th><th>Prestador</th><th>Período de referência</th><th class="n">Valor devido</th><th class="n">Valor pago</th><th class="n">Saldo restante</th><th>Forma</th><th>Status</th><th>Comprovante</th><th></th></tr></thead>
    <tbody>${l.length ? l.map(x => `<tr><td>${fd(x.p.data)}</td><td><b>${esc(pName(x.pid))}</b></td><td>${perTxt(periodo(x.key))}<small>Acerto ${fd(x.key)}</small></td><td class="n">${R(x.devido)}</td><td class="n"><b>${R(x.p.valor)}</b></td><td class="n">${R(x.saldo)}</td><td>${esc(x.p.forma)}</td><td>${bd[x.st]}</td><td>${x.p.comprovante ? `<button class="ib" data-act="comp" data-id="${esc(x.p.id)}">Ver</button>` : '—'}</td>
      <td class="act"><button class="ib" data-act="pgver" data-id="${esc(x.p.id)}">Detalhes</button><button class="ib" data-act="recibo" data-id="${esc(x.p.id)}">Recibo</button>${isAdmin && !x.p.estornado ? `<button class="ib del" data-act="estornar" data-id="${esc(x.p.id)}">Estornar</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="10" class="empty">Nenhum pagamento neste filtro.</td></tr>'}</tbody>
    <tfoot><tr><td colspan="4">${l.length} pagamento(s)</td><td class="n">${R(sumBy(l.filter(x => !x.p.estornado), x => x.p.valor))}</td><td colspan="5"></td></tr></tfoot>`;
  } else {
    const q = val('lg-q').trim().toLowerCase();
    const l = Object.values(D.H).filter(h => !q || `${h.acao} ${h.txt}`.toLowerCase().includes(q)).sort((a, b) => b.ts - a.ts).slice(0, 400);
    $('#lg-list').innerHTML = l.length ? l.map(h => `<li><span class="muted">${fdt(h.ts)}<br><b data-uid="${esc(h.uid || '')}">—</b></span><span><b>${esc(h.acao)}</b><br>${esc(h.txt)}</span></li>`).join('') : '<li class="muted">Nada registrado ainda.</li>';
    nomes();
  }
}
async function nomes() {
  const els = $$('[data-uid]'); const ids = [...new Set(els.map(e => e.dataset.uid).filter(Boolean))];
  if (!U?.profiles || !ids.length) { els.forEach(e => e.textContent = e.dataset.uid ? 'Usuário' : 'Sistema'); return; }
  try { const ps = await U.profiles(ids); els.forEach(e => e.textContent = ps?.[e.dataset.uid]?.name || (e.dataset.uid === me ? 'Você' : 'Usuário')); } catch { els.forEach(e => e.textContent = 'Usuário'); }
}

/* ===================== RELATÓRIOS ===================== */
document.addEventListener('click', e => { const b = e.target.closest('[data-rep]'); if (b) { repSel = b.dataset.rep; render(); } });
function gruposNoIntervalo(de, ate, pid) {
  const out = [];
  for (const k of [...M().keys].sort()) {
    const p = periodo(k); if ((de && p.ate < de) || (ate && p.de > ate)) continue;
    for (const g of gruposDo(k)) if (!pid || g.pid === pid) out.push({ key: k, per: p, ...g });
  }
  return out;
}
function relatorio() {
  const de = val('rp-de'), ate = val('rp-ate'), pid = val('rp-prest'), cat = val('rp-cat');
  const base = filtrar({ de, ate, prest: pid, cat });
  const sub = `Período: ${fd(de)} a ${fd(ate)}${pid ? ' · ' + pName(pid) : ''}${cat ? ' · ' + (D.C[cat]?.nome || '') : ''}`;
  const M$ = { money: 1 };
  const agrupa = (l, f) => { const g = {}; for (const s of l) { const k = f(s); (g[k] = g[k] || []).push(s); } return g; };
  switch (repSel) {
    case 'ind': {
      const p = D.P[pid];
      if (!p || p.tipo !== 'plantonista') return { titulo: 'Produção individual por plantonista', sub, msg: 'Escolha uma plantonista no filtro "Prestador".' };
      const l = base.filter(s => s.grupo === 'plantonista').sort((a, b) => a.data.localeCompare(b.data));
      return { titulo: 'Produção individual · ' + p.nome, sub, cols: [{ t: 'Data' }, { t: 'Paciente' }, { t: 'Serviço' }, { t: 'Valor total', ...M$ }, { t: '%' }, { t: 'Repasse', ...M$ }, { t: 'Clínica', ...M$ }, { t: 'Status' }],
        rows: l.map(s => [fd(s.data), s.paciente, s.categoriaNome, s.valor, PCT(s.percentual), s.repasse, s.clinica, Core.SITUACAO[grupo_(s).sit] || '']),
        foot: [`${l.length} serviço(s)`, '', '', sumBy(l, s => s.valor), '', sumBy(l, s => s.repasse), sumBy(l, s => s.clinica), ''] };
    }
    case 'geral': {
      const g = agrupa(base.filter(s => s.grupo === 'plantonista'), s => s.prestadorId);
      const rows = Object.entries(g).map(([id, l]) => { const a = alocar(l); return [pName(id), l.length, sumBy(l, s => s.valor), a.previsto, a.pago, a.pendente, sumBy(l, s => s.clinica)]; }).sort((a, b) => b[3] - a[3]);
      return { titulo: 'Produção geral das plantonistas', sub, cols: [{ t: 'Plantonista' }, { t: 'Serviços' }, { t: 'Valor cobrado', ...M$ }, { t: 'Repasse', ...M$ }, { t: 'Pago', ...M$ }, { t: 'Pendente', ...M$ }, { t: 'Clínica', ...M$ }], rows, foot: ['Total', ...[1, 2, 3, 4, 5, 6].map(i => sumBy(rows, r => r[i]))] };
    }
    case 'th': {
      const l = (D.P[pid] && D.P[pid].tipo !== 'thvet' ? filtrar({ de, ate, cat }) : base).filter(s => s.grupo === 'thvet');
      const g = agrupa(l, s => s.categoriaNome);
      const rows = Object.entries(g).map(([n, x]) => [n, x.length, sumBy(x, s => s.valor), sumBy(x, s => s.repasse), sumBy(x, s => s.clinica)]);
      return { titulo: 'Produção da TH VET', sub, cols: [{ t: 'Tipo de serviço' }, { t: 'Procedimentos' }, { t: 'Valor cobrado', ...M$ }, { t: 'Repasse TH VET', ...M$ }, { t: 'Clínica', ...M$ }], rows, foot: ['Total', ...[1, 2, 3, 4].map(i => sumBy(rows, r => r[i]))],
        extra: { cols: [{ t: 'Data' }, { t: 'Paciente' }, { t: 'Serviço' }, { t: 'Procedimento' }, { t: 'Valor', ...M$ }, { t: 'Repasse', ...M$ }, { t: 'Clínica', ...M$ }], rows: l.sort((a, b) => a.data.localeCompare(b.data)).map(s => [fd(s.data), s.paciente, s.categoriaNome, s.descricao || '', s.valor, s.repasse, s.clinica]) } };
    }
    case 'rep': {
      const g = agrupa(base, s => s.prestadorId);
      const rows = Object.entries(g).map(([id, l]) => { const a = alocar(l); return [pName(id), TIPO[D.P[id]?.tipo] || '', l.length, a.previsto, a.pago, a.pendente]; }).sort((a, b) => b[3] - a[3]);
      return { titulo: 'Repasses por prestador', sub, cols: [{ t: 'Prestador' }, { t: 'Tipo' }, { t: 'Serviços' }, { t: 'Repasse devido', ...M$ }, { t: 'Pago', ...M$ }, { t: 'Pendente', ...M$ }], rows, foot: ['Total', '', sumBy(rows, r => r[2]), sumBy(rows, r => r[3]), sumBy(rows, r => r[4]), sumBy(rows, r => r[5])] };
    }
    case 'pagos': {
      const l = pags().filter(p => !p.estornado && (!de || p.data >= de) && (!ate || p.data <= ate) && (!pid || p.prestadorId === pid)).sort((a, b) => a.data.localeCompare(b.data));
      return { titulo: 'Pagamentos realizados', sub: sub + ' (pela data do pagamento)', cols: [{ t: 'Data' }, { t: 'Prestador' }, { t: 'Período de referência' }, { t: 'Valor pago', ...M$ }, { t: 'Forma' }, { t: 'Observações' }], rows: l.map(p => [fd(p.data), pName(p.prestadorId), perTxt(periodo(p.key)), p.valor, p.forma, p.obs || '']), foot: [`${l.length} pagamento(s)`, '', '', sumBy(l, p => p.valor), '', ''] };
    }
    case 'pend': {
      const l = gruposNoIntervalo(de, ate, pid).filter(g => g.saldo > 0);
      return { titulo: 'Pagamentos pendentes', sub, cols: [{ t: 'Acerto' }, { t: 'Período' }, { t: 'Prestador' }, { t: 'Devido', ...M$ }, { t: 'Pago', ...M$ }, { t: 'Saldo', ...M$ }, { t: 'Situação' }], rows: l.map(g => [fd(g.key), perTxt(g.per), pName(g.pid), g.devido, g.pago, g.saldo, Core.SITUACAO[g.sit] || '']), foot: ['Total', '', '', sumBy(l, g => g.devido), sumBy(l, g => g.pago), sumBy(l, g => g.saldo), ''] };
    }
    case 'fech': {
      const by = {}; for (const g of gruposNoIntervalo(de, ate, pid)) (by[g.key] = by[g.key] || []).push(g);
      const rows = Object.entries(by).map(([k, l]) => { const sc = somaContas(l); return [fd(k), tipoAc(periodo(k)), perTxt(periodo(k)), l.map(g => pName(g.pid)).join(', '), sc.falta, sc.devido, sc.pago, sc.receber, fechado(k) ? 'Fechado' : 'Aberto']; });
      return { titulo: 'Fechamentos quinzenais', sub, cols: [{ t: 'Acerto' }, { t: 'Tipo' }, { t: 'Período' }, { t: 'Prestadores' }, { t: 'Saldo', ...M$ }, { t: 'Devido', ...M$ }, { t: 'Pago', ...M$ }, { t: 'A receber de prestadores', ...M$ }, { t: 'Fechamento' }], rows, foot: ['Total', '', '', '', sumBy(rows, r => r[4]), sumBy(rows, r => r[5]), sumBy(rows, r => r[6]), sumBy(rows, r => r[7]), ''] };
    }
    case 'fat': {
      const g = agrupa(base, s => s.categoriaId);
      const rows = Object.entries(g).map(([id, l]) => [l[0].categoriaNome, l[0].grupo === 'thvet' ? 'TH VET' : 'Plantonistas', l.length, sumBy(l, s => s.valor)]).sort((a, b) => b[3] - a[3]);
      return { titulo: 'Faturamento dos serviços', sub, cols: [{ t: 'Categoria' }, { t: 'Módulo' }, { t: 'Quantidade' }, { t: 'Valor cobrado', ...M$ }], rows, foot: ['Total', '', sumBy(rows, r => r[2]), sumBy(rows, r => r[3])] };
    }
    case 'ret': {
      const g = agrupa(base, s => s.categoriaId);
      const rows = Object.entries(g).map(([id, l]) => { const v = sumBy(l, s => s.valor), c = sumBy(l, s => s.clinica); return [l[0].categoriaNome, l.length, v, sumBy(l, s => s.repasse), c, v ? PCT(Math.round(c / v * 10000) / 100) : '—']; }).sort((a, b) => b[4] - a[4]);
      const v = sumBy(rows, r => r[2]), c = sumBy(rows, r => r[4]);
      return { titulo: 'Valores retidos pela clínica', sub, cols: [{ t: 'Categoria' }, { t: 'Quantidade' }, { t: 'Valor cobrado', ...M$ }, { t: 'Repasse', ...M$ }, { t: 'Clínica', ...M$ }, { t: '% retido' }], rows, foot: ['Total', sumBy(rows, r => r[1]), v, sumBy(rows, r => r[3]), c, v ? PCT(Math.round(c / v * 10000) / 100) : '—'] };
    }
    default: {
      const g = agrupa(base, s => s.data.slice(0, 7));
      const rows = Object.keys(g).sort().map(k => { const l = g[k], a = alocar(l); return [MES[+k.slice(5) - 1] + '/' + k.slice(0, 4), l.length, sumBy(l, s => s.valor), porGrupo(l, 'plantonista').previsto, porGrupo(l, 'thvet').previsto, porGrupo(l, 'recepcao').previsto, a.pago, a.pendente, a.receber, sumBy(l, s => s.clinica)]; });
      return { titulo: 'Relatório financeiro mensal consolidado', sub: sub + ' · Cada prestador é calculado separado em cada acerto: quando os exames descontados de um passam do repasse dele, a diferença vai para "A receber de prestadores" e não diminui o que é devido aos outros.', cols: [{ t: 'Mês' }, { t: 'Serviços' }, { t: 'Faturado', ...M$ }, { t: 'Repasse plantonistas', ...M$ }, { t: 'Repasse TH VET', ...M$ }, { t: 'Recepção volante', ...M$ }, { t: 'Repasses pagos', ...M$ }, { t: 'Falta pagar', ...M$ }, { t: 'A receber de prestadores', ...M$ }, { t: 'Clínica', ...M$ }], rows, foot: ['Total', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => sumBy(rows, r => r[i]))] };
    }
  }
}
const cel = (c, v) => c.money ? R(v) : esc(v);
function tabelaRel(r) {
  return `<thead><tr>${r.cols.map(c => `<th class="${c.money ? 'n' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead><tbody>${r.rows.length ? r.rows.map(x => `<tr>${x.map((v, i) => `<td class="${r.cols[i].money ? 'n' : ''}">${cel(r.cols[i], v)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${r.cols.length}" class="empty">Nada neste período.</td></tr>`}</tbody>${r.foot ? `<tfoot><tr>${r.foot.map((v, i) => `<td class="${r.cols[i].money ? 'n' : ''}">${cel(r.cols[i], v)}</td>`).join('')}</tr></tfoot>` : ''}`;
}
function rRelatorios() {
  $$('#rp-pick .repbtn').forEach(b => b.classList.toggle('on', b.dataset.rep === repSel));
  opts('#rp-prest', prests().map(p => [p.id, `${p.nome} (${TIPO[p.tipo]})`]), 'Todos');
  opts('#rp-cat', cats().map(c => [c.id, (c.grupo === 'thvet' ? 'TH VET · ' : '') + c.nome]), 'Todas');
  const r = relatorio();
  $('#rp-t').textContent = r.titulo; $('#rp-sub').textContent = r.sub;
  $('#rp-tab').innerHTML = r.msg ? `<tbody><tr><td class="empty">${esc(r.msg)}</td></tr></tbody>` : tabelaRel(r);
  ['rp-xls', 'rp-pdf', 'rp-print'].forEach(i => $('#' + i).disabled = !!r.msg);
}

/* ===================== PRESTADORES / CONFIG ===================== */
function rPrestadores() {
  const t = val('pp-tipo'), st = val('pp-st');
  tabelaProf('#pp-tab', t || null, p => !st || (st === '1' ? p.ativo !== false : p.ativo === false));
}
let cfgSig = '';
function rConfig() {
  $('#cf-banner').innerHTML = isAdmin ? '' : '<div class="banner info">Você pode consultar as configurações. Só o administrador altera regras, datas e formas de pagamento.</div>';
  const valorRegra = c => c.regra === 'percentual' ? PCT(c.pct) : c.regra === 'anestesia' ? '100% com insumos próprios; senão negociado' : c.regra === 'internacao' ? `${R(c.fixo)} + ${R(c.porAnimal)} por animal` : c.regra === 'desconto' ? `Desconta ${R(c.fixo)} do repasse` : c.regra === 'diaria' ? `${R(c.fixo)} por dia trabalhado` : c.fixo != null ? `Sugere cobrar ${R(c.fixo)}${c.repassePadrao != null ? ` e repassar ${R(c.repassePadrao)}` : ''} (pode mudar em cada lançamento)` : 'Informado em cada lançamento';
  const tab = g => `<thead><tr><th>${g === 'plantonista' ? 'Plantonistas' : g === 'thvet' ? 'TH VET' : 'Recepção volante'}</th><th>Regra</th><th>Repasse</th><th></th></tr></thead><tbody>${cats(g).map(c => `<tr><td><b>${esc(c.nome)}</b>${c.ativo === false ? '<small>Inativa</small>' : ''}</td><td>${REGRA[c.regra]}</td><td>${esc(valorRegra(c))}</td><td class="act">${isAdmin ? `<button class="ib" data-act="cedit" data-id="${esc(c.id)}">Editar</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nenhuma categoria.</td></tr>'}</tbody>`;
  $('#cf-cat-pl').innerHTML = tab('plantonista'); $('#cf-cat-th').innerHTML = tab('thvet'); $('#cf-cat-rc').innerHTML = tab('recepcao');
  const sig = JSON.stringify([CFG.corte, CFG.dia1, CFG.dia2]);
  if (sig !== cfgSig && !$('#cf-corte').matches(':focus,:focus-within') && document.activeElement?.id?.startsWith?.('cf-') !== true) { cfgSig = sig; setv('cf-corte', CFG.corte); setv('cf-dia1', CFG.dia1); setv('cf-dia2', CFG.dia2); }
  $('#cf-datas-txt').textContent = `Hoje: serviços do dia 1 ao dia ${CFG.corte} são pagos no dia ${CFG.dia2} do mesmo mês; do dia ${CFG.corte + 1} ao fim do mês, no dia ${CFG.dia1} do mês seguinte. Serviços já lançados mantêm o período em que entraram.`;
  ['cf-corte', 'cf-dia1', 'cf-dia2', 'cf-forma-n'].forEach(i => $('#' + i).readOnly = !isAdmin);
  $('#cf-formas').innerHTML = CFG.formas.map((f, i) => `<span class="chip">${esc(f)}${isAdmin ? `<button data-delforma="${i}" aria-label="Remover ${esc(f)}">×</button>` : ''}</span>`).join('');
  tabelaProf('#cf-prest', null);
  if (isAdmin) listarUsuarios();
  $('#cf-acesso').innerHTML = `<p style="margin-top:0">Cada pessoa entra com e-mail e senha cadastrados pelo administrador. Ninguém consegue criar conta sozinho. Seu acesso: <b>${isAdmin ? 'Administrador' : canW ? 'Operador' : 'Somente leitura'}</b>.</p>
  <ul style="padding-left:18px;margin:0;display:grid;gap:6px"><li><b>Administrador</b>: tudo, inclusive cadastrar usuários,, inclusive regras, fechamento e reabertura de períodos, estornos e exclusões.</li><li><b>Operador</b> (colaborador): lança serviços e registra pagamentos.</li><li><b>Somente leitura</b>: consulta telas e relatórios.</li></ul>
  <p>As regras de acesso valem dentro do banco de dados, não só na tela. Cada lançamento, pagamento e alteração fica no histórico com data, hora e quem fez. CPF, telefone e e-mail são opcionais: preencha só o necessário.</p>`;
}
$('#cf-datas-ok').onclick = async () => {
  const c = +val('cf-corte'), d1 = +val('cf-dia1'), d2 = +val('cf-dia2');
  if (![c, d1, d2].every(n => Number.isInteger(n) && n >= 1 && n <= 28)) return toast('Use dias de 1 a 28.', true);
  const r = await confirmar('Salvar datas dos acertos', `Novos serviços: do dia 1 ao ${c} pagos no dia ${d2}; do ${c + 1} ao fim do mês pagos no dia ${d1} do mês seguinte. Serviços já lançados não mudam.`, { ok: 'Salvar' });
  if (!r.ok) return;
  if (await w(() => put('config', 'geral', { ...CFG, corte: c, dia1: d1, dia2: d2 }), 'Datas salvas')) log('Alterou datas dos acertos', `corte ${c}, dia ${d1} e dia ${d2}`);
};
$('#cf-forma-add').onclick = async () => {
  const f = val('cf-forma-n').trim(); if (!f) return;
  if (CFG.formas.some(x => x.toLowerCase() === f.toLowerCase())) return toast('Essa forma já existe.', true);
  if (await w(() => put('config', 'geral', { ...CFG, formas: [...CFG.formas, f] }), 'Forma adicionada')) { setv('cf-forma-n', ''); log('Adicionou forma de pagamento', f); }
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-delforma]'); if (!b) return;
  const f = CFG.formas[+b.dataset.delforma];
  if (CFG.formas.length <= 1) return toast('Mantenha pelo menos uma forma de pagamento.', true);
  if (await w(() => put('config', 'geral', { ...CFG, formas: CFG.formas.filter((_, i) => i !== +b.dataset.delforma) }), 'Forma removida')) log('Removeu forma de pagamento', f);
});

/* ===================== RECEPÇÃO VOLANTE (dias trabalhados) ===================== */
let recY = mesAtual().y, recM = mesAtual().m, recPid = '';
$('#pg-recepcao').innerHTML = `
<div class="pagehead">
  <div class="filters" style="margin:0;flex:1"><label>Recepcionista<select id="rc-prest"></select></label></div>
  <div class="acts w"><button class="btn ghost" data-newprest="recepcao">+ Cadastrar recepcionista</button></div>
</div>
<div id="rc-banner"></div>
<div class="grid rcgrid">
  <div class="card">
    <div class="calhead"><button class="ib" id="rc-prev" aria-label="Mês anterior">‹</button><b id="rc-t" style="font-size:17px"></b><button class="ib" id="rc-next" aria-label="Próximo mês">›</button></div>
    <p class="muted small" style="margin:0 0 10px">Toque no dia em que ela trabalhou e escolha diária inteira ou meia diária. Tocar de novo deixa trocar; desmarcar é com o administrador.</p>
    <div class="bigcal" id="rc-cal"></div>
    <div class="legend"><span><i style="background:var(--tq)"></i>Diária inteira</span><span><i style="background:repeating-linear-gradient(135deg,var(--tq) 0 4px,#7fd3dd 4px 8px)"></i>Meia diária</span><span><i style="background:var(--ok)"></i>Já pago</span><span><i style="background:var(--bd)"></i>Em atraso</span><span><i style="background:var(--line)"></i>Período fechado</span></div>
  </div>
  <div class="grid" style="align-content:start">
    <div class="kpis" id="rc-kpis"></div>
    <div class="card"><h3>Acertos deste mês</h3><div id="rc-acertos"></div></div>
    <div class="card"><h3>Dias trabalhados no mês</h3><ul class="plist" id="rc-lista"></ul></div>
  </div>
</div>`;
$('#rc-prev').onclick = () => { recM--; if (recM < 1) { recM = 12; recY--; } render(); };
$('#rc-next').onclick = () => { recM++; if (recM > 12) { recM = 1; recY++; } render(); };
$('#rc-prest').addEventListener('input', () => { recPid = val('rc-prest'); render(); });
const idDia = (pid, data) => `rec-${pid}-${data}`;
const catDiaria = () => cats('recepcao').find(c => c.regra === 'diaria' && c.ativo !== false);

function rRecepcao() {
  const ps = prests('recepcao');
  if (!recPid || !D.P[recPid]) recPid = (ps.find(p => p.ativo !== false) || ps[0])?.id || '';
  opts('#rc-prest', ps.map(p => [p.id, p.nome + (p.ativo === false ? ' (inativa)' : '')]));
  setv('rc-prest', recPid);
  const cat = catDiaria();
  $('#rc-banner').innerHTML = !ps.length ? `<div class="banner">Cadastre a recepcionista volante para começar. <button class="btn sm" data-newprest="recepcao">Cadastrar recepcionista</button></div>`
    : !cat ? '<div class="banner">A categoria "Diária de recepção" não está ativa. O administrador ativa em Configurações.</div>' : '';
  $('#rc-t').textContent = `${MES[recM - 1]} de ${recY}`;
  const dias = {};
  for (const s of servs()) if (s.prestadorId === recPid && s.regra === 'diaria') dias[s.data] = s;
  const first = new Date(recY, recM - 1, 1), start = first.getDay(), ult = Core.ultimoDia(recY, recM), hj = hoje();
  let h = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'].map((x, i) => `<div class="h ${i === 0 || i === 6 ? 'fds' : ''}">${x}</div>`).join('');
  for (let i = 0; i < start; i++) h += '<div class="d o"></div>';
  for (let d = 1; d <= ult; d++) {
    const k = Core.iso(recY, recM, d), s = dias[k], fut = k > hj, per = s ? s.periodo : Core.periodoDaData(k, CFG).key, tr = fechado(per);
    const sit = s ? grupo_(s).sit : '';
    const cls = ['d', s ? 'on' : '', s?.meia ? 'meia' : '', s && sit ? 's-' + sit : '', fut ? 'fut' : '', tr ? 'tr' : '', k === hj ? 't' : '', (new Date(recY, recM - 1, d).getDay() % 6 === 0) ? 'fds' : ''].join(' ');
    const dis = fut || tr || !recPid || !cat || !canW;
    h += `<button type="button" class="${cls}" data-dia="${k}" ${dis && !s ? 'disabled' : ''} aria-pressed="${!!s}" aria-label="${d} de ${MES[recM - 1]}${s ? (s.meia ? ', meia diária, ' : ', diária inteira, ') + R(s.repasse) : ''}"><span>${d}</span>${s ? `<small>${s.meia ? '½ · ' : ''}${R(s.repasse)}</small>` : ''}</button>`;
  }
  $('#rc-cal').innerHTML = h;
  const doMes = Object.values(dias).filter(s => s.data.startsWith(`${recY}-${pad(recM)}`)).sort((a, b) => a.data.localeCompare(b.data));
  const pp = alocar(doMes);
  const meias = doMes.filter(s => s.meia).length, inteiros = doMes.length - meias;
  $('#rc-kpis').innerHTML = [['Dias trabalhados', meias ? `${inteiros} inteiro${inteiros === 1 ? '' : 's'} + ${meias} meio${meias === 1 ? '' : 's'}` : doMes.length, 'tq'], ['Total do mês', R(pp.previsto), ''], ['Já pago', R(pp.pago), 'ok'], ['Falta pagar', R(pp.pendente), pp.pendente > 0 ? 'wr' : '']].map(([t, v, c]) => `<div class="kpi ${c}"><span>${t}</span><b>${v}</b></div>`).join('');
  $('#rc-acertos').innerHTML = recPid ? Core.periodosDoMes(recY, recM, CFG).map(p => {
    const l = doMes.filter(s => s.periodo === p.key), g = grupo(p.key, recPid);
    return `<div class="rcac"><div><b>Acerto de ${fd(p.key)}</b><small>${perTxt(p)} · ${l.length} dia(s)</small></div><div style="text-align:right"><b>${R(sumBy(l, s => s.repasse))}</b><div>${g.devido || g.pago ? sitBadge(g.sit) : '<span class="bd neutro">Sem dias</span>'}</div></div>${canW && g.saldo > 0 ? `<button class="btn sm primary" data-act="pagar" data-key="${p.key}" data-id="${esc(recPid)}">Registrar pagamento</button>` : ''}</div>`;
  }).join('') : '<p class="muted">Nenhuma recepcionista cadastrada.</p>';
  $('#rc-lista').innerHTML = doMes.length ? doMes.map(s => `<li><span>${fd(s.data)} · ${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(s.data + 'T12:00').getDay()]} · ${s.meia ? 'meia diária' : 'diária inteira'}</span><b>${R(s.repasse)}</b></li>`).join('') : '<li class="muted">Nenhum dia marcado neste mês.</li>';
}

// Dia no calendário: abre a escolha entre diária inteira e meia diária
let diaSel = null;
const valorDia = (fixo, meia) => meia ? Math.round(fixo / 2) : fixo;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-dia]'); if (!b || route !== 'recepcao') return;
  const data = b.dataset.dia, pid = recPid, s = servs().find(x => x.prestadorId === pid && x.regra === 'diaria' && x.data === data);
  if (!canW) return toast('Seu acesso é somente leitura.', true);
  if (!pid) return toast('Cadastre ou escolha a recepcionista.', true);
  const cat = catDiaria();
  if (!s && !cat) return toast('A categoria "Diária de recepção" não está ativa.', true);
  if (!s && data > hoje()) return toast('Só dá para marcar dias que já aconteceram.', true);
  const per = s ? s.periodo : Core.periodoDaData(data, CFG).key;
  if (fechado(per)) return toast('Este dia está num período fechado. O administrador precisa reabrir o acerto.', true);
  const fixo = s?.regraPadrao?.fixo ?? cat.fixo;
  diaSel = { data, pid, s, fixo };
  $('#dia-t').textContent = `${fd(data)} · ${pName(pid)}`;
  $('#dia-x').textContent = s ? `Marcado como ${s.meia ? 'meia diária' : 'diária inteira'} (${R(s.repasse)}). Toque na outra opção para trocar.` : 'Quanto ela trabalhou neste dia?';
  $('#dia-v1').textContent = R(valorDia(fixo, false)); $('#dia-v2').textContent = R(valorDia(fixo, true));
  $$('.diaop').forEach(o => o.classList.toggle('on', !!s && (o.dataset.tipo === 'meia') === !!s.meia));
  $('#dia-rm').hidden = !s; $('#dia-err').textContent = '';
  abrir('mDia');
});
$$('.diaop').forEach(op => op.addEventListener('click', async () => {
  if (!diaSel || salvando) return;
  const { data, pid, s, fixo } = diaSel, meia = op.dataset.tipo === 'meia';
  if (s && !!s.meia === meia) { fechar('mDia'); return; }
  const cat = catDiaria() || D.C[s?.categoriaId];
  const p = s ? { key: s.periodo, de: s.perDe, ate: s.perAte, tipo: s.perTipo } : Core.periodoDaData(data, CFG);
  const agora = Date.now(), v = valorDia(fixo, meia);
  const o = { ...(s ? clean(s) : { createdAt: agora, createdBy: me }), data, prestadorId: pid, grupo: 'recepcao', categoriaId: s?.categoriaId || cat.id, categoriaNome: s?.categoriaNome || cat.nome, regra: 'diaria', resumo: 'diaria', paciente: '—',
    descricao: meia ? 'Meio período na recepção' : 'Dia trabalhado na recepção', meia, valor: null, percentual: null, repasse: v, clinica: null, regraPadrao: { pct: null, fixo, porAnimal: null }, obs: s?.obs || '',
    periodo: p.key, perDe: p.de, perAte: p.ate, perTipo: p.tipo, updatedAt: agora, updatedBy: me };
  if (!s && p.key < hoje()) o.retroativo = true;
  const id = s?.id || idDia(pid, data);
  const tipo = meia ? 'meia diária' : 'diária inteira';
  if (await w(() => put('servicos', id, o), `${fd(data)}: ${tipo}, ${R(v)}`)) {
    log(s ? 'Alterou dia de recepção' : 'Marcou dia de recepção', `${pName(pid)} · ${fd(data)} · ${tipo} · ${R(v)}${s ? ` (antes ${R(s.repasse)})` : ''}${o.retroativo ? ' · lançamento retroativo' : ''}`, id);
    fechar('mDia');
  }
}));
$('#dia-rm').onclick = async () => {
  if (!diaSel?.s) return;
  const { data, pid, s } = diaSel;
  if (!isAdmin) { $('#dia-err').textContent = 'Só o administrador pode desmarcar um dia. Peça para ele, se foi marcado por engano.'; return; }
  fechar('mDia');
  const g = grupo_(s);
  const aviso = g.pago > 0 ? ` Já existe pagamento registrado neste acerto (${R(g.pago)}); o saldo será recalculado.` : '';
  const r = await confirmar('Desmarcar dia', `Desmarcar ${fd(data)} de ${pName(pid)}? Sai ${R(s.repasse)} do valor a pagar.${aviso}`, { ok: 'Desmarcar', perigo: true });
  if (!r.ok) return;
  if (await w(() => rm('servicos', s.id), 'Dia desmarcado')) log('Desmarcou dia de recepção', `${pName(pid)} · ${fd(data)} · ${s.meia ? 'meia diária' : 'diária inteira'} · ${R(s.repasse)}`, s.id);
};

const PAGES = { dashboard: rDashboard, plantonistas: rPlantonistas, 'th-vet': rTh, recepcao: rRecepcao, acertos: rAcertos, historico: rHistorico, relatorios: rRelatorios, prestadores: rPrestadores, configuracoes: rConfig };

/* ===================== FORMULÁRIO: ATENDIMENTO DAS PLANTONISTAS (vários serviços) ===================== */
let svOld = null, svOlds = [], svSeq = 0;
const itensDe = s => s?.atendimentoId ? servs().filter(x => x.atendimentoId === s.atendimentoId).sort((a, b) => (a.itemOrdem ?? 0) - (b.itemOrdem ?? 0)) : (s ? [s] : []);
function novoServico(s) {
  const ps = prests('plantonista', true);
  if (!ps.length && !s) { toast('Cadastre uma plantonista primeiro.', true); novoPrest('plantonista'); return; }
  svOlds = itensDe(s); svOld = svOlds[0] || null;
  $('#sv-title').textContent = s ? 'Editar atendimento' : 'Novo atendimento';
  opts('#sv-prest', ps.concat(s && D.P[s.prestadorId]?.ativo === false ? [D.P[s.prestadorId]] : []).map(p => [p.id, p.nome]));
  setv('sv-data', s?.data || hoje()); if (s) setv('sv-prest', s.prestadorId);
  setv('sv-pac', s?.paciente); setv('sv-obs', s?.obs);
  $('#sv-itens').innerHTML = '';
  if (svOlds.length) svOlds.forEach(x => addItem(x)); else addItem(null);
  $('#sv-err').textContent = ''; $('#sv-mais').hidden = !!s;
  svTotais(); abrir('mServ');
}
function addItem(old) {
  const n = ++svSeq, el = document.createElement('div');
  el.className = 'item'; el._old = old;
  el.innerHTML = `
    <div class="ih"><b data-o="tit">Serviço</b><button type="button" class="ib del" data-rm>Remover</button></div>
    <div class="fg">
      <label class="full">Categoria do serviço<select data-k="cat"></select></label>
      <label class="full">Descrição (opcional)<input data-k="desc" autocomplete="off" placeholder="Ex.: hemograma, antibiótico, V10"></label>
      <label data-r="valor"><span data-l="valor">Valor cobrado (R$)</span><input data-k="valor" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
      <label data-r="pct">Porcentagem de repasse (%)<input data-k="pct" inputmode="decimal" readonly><small data-l="pcth"></small></label>
      <div class="full ask" data-r="anest">
        <p><b>Todos os insumos utilizados são da plantonista?</b></p>
        <div class="seg"><label><input type="radio" name="ins-${n}" data-k="ins" value="sim"> Sim</label><label><input type="radio" name="ins-${n}" data-k="ins" value="nao"> Não</label></div>
        <div class="fg" data-r="neg">
          <label>Combinado por<select data-k="negtipo"><option value="pct">Porcentagem negociada</option><option value="valor">Valor negociado (R$)</option></select></label>
          <label data-r="negpct">Porcentagem negociada (%)<input data-k="negpct" inputmode="decimal" placeholder="0"></label>
          <label data-r="negval">Valor negociado (R$)<input data-k="negval" inputmode="decimal" placeholder="0,00"></label>
        </div>
      </div>
      <div class="full ask" data-r="int">
        <p class="small muted" data-o="cod"></p>
        <div class="fg">
          <label>Quantidade de animais<input data-k="animais" inputmode="numeric" value="1"></label>
          <label>Diárias (só para registro)<input data-k="diarias" inputmode="numeric" placeholder="Não altera o repasse"></label>
          <label>Valor fixo (R$)<input data-k="fixo" readonly></label>
          <label>Adicional por animal (R$)<input data-k="porani" readonly></label>
        </div>
        <p class="small muted" style="margin:0">Repasse = valor fixo + (animais × adicional), uma única vez por internação.</p>
      </div>
      <label data-r="repaj">Valor do repasse ajustado (R$)<input data-k="repaj" inputmode="decimal" placeholder="0,00"></label>
      <label class="full chk" data-r="aj"><input type="checkbox" data-k="aj"> Ajustar manualmente (situação excepcional)</label>
      <label class="full" data-r="just"><span data-l="just">Justificativa</span><textarea data-k="just" rows="2"></textarea></label>
      <div class="mini full"><span>Repasse: <b data-o="rep">—</b></span><span>Clínica: <b data-o="cli">—</b></span></div>
    </div>`;
  const k = x => el.querySelector(`[data-k="${x}"]`);
  opts(k('cat'), cats('plantonista').filter(c => c.ativo !== false || c.id === old?.categoriaId).map(c => [c.id, c.nome]), 'Selecione a categoria…');
  if (old) {
    k('cat').value = old.categoriaId; k('desc').value = old.descricao || ''; k('valor').value = centIn(old.regra === 'desconto' ? old.precoExame : old.valor);
    if (old.insumosProprios === true) el.querySelector('[data-k="ins"][value="sim"]').checked = true;
    if (old.insumosProprios === false) el.querySelector('[data-k="ins"][value="nao"]').checked = true;
    k('negtipo').value = old.negociacao === 'valor' ? 'valor' : 'pct';
    k('negpct').value = old.negociacao === 'percentual' ? String(old.percentual).replace('.', ',') : '';
    k('negval').value = old.negociacao === 'valor' ? centIn(old.repasse) : '';
    k('animais').value = old.animais || 1; k('diarias').value = old.diarias || '';
    k('aj').checked = !!old.ajusteManual; k('just').value = old.justificativa || '';
    k('pct').value = old.percentual != null ? String(old.percentual).replace('.', ',') : '';
    k('repaj').value = old.ajusteManual && old.regra === 'internacao' ? centIn(old.repasse) : '';
  }
  el.addEventListener('input', e => { if (e.target.dataset.k === 'cat') return; itemCalc(el); svTotais(); });
  el.addEventListener('change', e => {
    const kk = e.target.dataset.k;
    if (kk === 'cat') { if (D.C[e.target.value]?.regra === 'desconto' || el._desconto) k('valor').value = ''; el._desconto = D.C[e.target.value]?.regra === 'desconto'; ['negpct', 'negval', 'repaj', 'just', 'pct'].forEach(x => k(x).value = ''); k('aj').checked = false; el.querySelectorAll('[data-k="ins"]').forEach(r => r.checked = false); }
    if (kk === 'aj' && !k('aj').checked) k('repaj').value = '';
    itemCalc(el); svTotais();
  });
  el.querySelector('[data-rm]').onclick = () => {
    if ($$('#sv-itens .item').length <= 1) return toast('O atendimento precisa de pelo menos um serviço.', true);
    el.remove(); svTotais();
  };
  $('#sv-itens').append(el);
  itemCalc(el); svTotais();
  return el;
}
$('#sv-add').onclick = () => { const el = addItem(null); el.querySelector('[data-k="cat"]').focus(); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };

function itemBase(el, c) { const o = el._old; return o && o.categoriaId === c.id && o.regraPadrao ? { ...c, ...o.regraPadrao } : c; }
function itemEntrada(el) {
  const k = x => el.querySelector(`[data-k="${x}"]`), c = D.C[k('cat').value];
  if (!c) return { c: null };
  const b = itemBase(el, c), ins = el.querySelector('[data-k="ins"]:checked')?.value;
  return {
    c, b, e: {
      regra: c.regra, valor: Core.toCent(k('valor').value), desconto: Core.toCent(k('valor').value), pct: b.pct, ajuste: k('aj').checked, pctAjuste: Core.toPct(k('pct').value),
      insumos: ins === 'sim' ? true : ins === 'nao' ? false : null, neg: k('negtipo').value === 'valor' ? 'valor' : 'pct', negPct: Core.toPct(k('negpct').value), negValor: Core.toCent(k('negval').value),
      animais: /^\d+$/.test(k('animais').value.trim()) ? +k('animais').value.trim() : null, fixo: b.fixo, porAnimal: b.porAnimal, repAjuste: Core.toCent(k('repaj').value)
    }
  };
}
function itemCalc(el) {
  const k = x => el.querySelector(`[data-k="${x}"]`), q = (a, x) => el.querySelector(`[data-${a}="${x}"]`);
  const show = (x, v) => { const n = q('r', x); if (n) n.hidden = !v; };
  const { c, b, e } = itemEntrada(el), reg = c?.regra;
  show('valor', !!c); show('anest', reg === 'anestesia');
  if (reg === 'desconto' && !k('valor').value && b.fixo) k('valor').value = centIn(b.fixo); show('neg', reg === 'anestesia' && e.insumos === false);
  show('negpct', e?.neg !== 'valor'); show('negval', e?.neg === 'valor');
  show('int', reg === 'internacao');
  show('pct', reg === 'percentual' || (reg === 'anestesia' && e.insumos === true));
  show('aj', reg === 'percentual' || reg === 'internacao');
  show('repaj', reg === 'internacao' && e.ajuste);
  show('just', ((reg === 'percentual' || reg === 'internacao') && e.ajuste) || (reg === 'anestesia' && e.insumos === false));
  q('l', 'valor').textContent = reg === 'internacao' ? 'Valor cobrado do cliente (R$, opcional)' : reg === 'desconto' ? 'Valor do exame a descontar da plantonista (R$)' : 'Valor cobrado (R$)';
  q('l', 'just').textContent = reg === 'anestesia' ? 'Justificativa ou acordo (opcional)' : 'Justificativa do ajuste (obrigatória)';
  const pe = k('pct');
  if (reg === 'percentual') { pe.readOnly = !e.ajuste; if (!e.ajuste) pe.value = String(b.pct).replace('.', ','); q('l', 'pcth').textContent = `Padrão da categoria: ${PCT(b.pct)}${e.ajuste ? ' · ajuste manual ligado' : ''}`; }
  if (reg === 'anestesia' && e.insumos === true) { pe.readOnly = true; pe.value = '100'; q('l', 'pcth').textContent = 'Insumos da plantonista: repasse de 100%.'; }
  if (reg === 'internacao') {
    k('fixo').value = centIn(b.fixo); k('porani').value = centIn(b.porAnimal);
    q('o', 'cod').textContent = el._old?.codigo ? `Internação ${el._old.codigo}` : 'Um código próprio (INT-ano-número) será gerado ao salvar.';
    if (e.ajuste && !k('repaj').value) k('repaj').value = centIn((b.fixo || 0) + (b.porAnimal || 0) * (e.animais || 1));
  }
  const r = c ? Core.calcular(e) : { repasse: null, clinica: null };
  q('o', 'rep').textContent = R(r.repasse);
  q('o', 'cli').textContent = r.clinica == null ? (reg === 'internacao' ? 'informe o valor cobrado' : '—') : R(r.clinica);
  return { c, b, e, r };
}
function svTotais() {
  const els = $$('#sv-itens .item');
  els.forEach((el, i) => { el.querySelector('[data-o="tit"]').textContent = `Serviço ${i + 1}`; el.querySelector('[data-rm]').hidden = els.length <= 1; });
  $('#sv-qtd').textContent = els.length > 1 ? `· ${els.length} serviços` : '';
  let v = 0, rep = 0, cli = 0, semValor = 0, okRep = true;
  for (const el of els) {
    const { r } = itemCalc(el);
    if (r.repasse == null) okRep = false; else rep += r.repasse;
    if (r.valor != null) v += r.valor;
    if (r.clinica == null) semValor++; else cli += r.clinica;
  }
  $('#sv-tval').textContent = R(v); $('#sv-rep').textContent = okRep ? R(rep) : '—'; $('#sv-cli').textContent = R(cli);
  const avisos = [];
  if (els.some(el => { const x = itemCalc(el); return x.c?.regra !== 'desconto' && (x.r.clinica ?? 0) < 0; })) avisos.push('Atenção: em algum serviço o repasse ficou maior que o valor cobrado.');
  if (semValor && okRep) avisos.push('Internação sem valor cobrado não entra no total da clínica.');
  $('#sv-warn').textContent = avisos.join(' ');
}

function travaPeriodo(data) {
  const p = Core.periodoDaData(data, CFG);
  const key = svOld && svOld.data === data ? svOld.periodo : p.key;
  if (fechado(key)) return `O período de ${perTxt(periodo(key))} (acerto ${fd(key)}) está fechado. Peça ao administrador para reabrir em Acertos Quinzenais.`;
  return '';
}
function duplicado(o, ignorar) {
  return servs().find(s => !ignorar.has(s.id) && s.prestadorId === o.prestadorId && s.data === o.data && s.categoriaId === o.categoriaId && s.paciente.trim().toLowerCase() === o.paciente.trim().toLowerCase() && s.valor === o.valor);
}
function codigosInternacao(data, qtd) {
  const y = data.slice(0, 4), out = [];
  let n = servs().filter(s => s.codigo?.startsWith(`INT-${y}-`)).reduce((m, s) => Math.max(m, +s.codigo.split('-')[2] || 0), 0) + 1;
  while (out.length < qtd) { const id = `INT-${y}-${String(n).padStart(4, '0')}`; n++; if (!D.S[id.toLowerCase()]) out.push(id); }
  return out;
}
async function codigoInternacao(data) { return codigosInternacao(data, 1)[0]; }
async function salvarBase(o, old, okMsg, logTxt) { // usado pela TH VET (um procedimento por vez)
  if (old) o = { ...clean(old), ...o, updatedAt: Date.now(), updatedBy: me };
  else o = { ...o, createdAt: Date.now(), createdBy: me, updatedAt: Date.now(), updatedBy: me };
  const p = old && old.data === o.data ? { key: old.periodo, de: old.perDe, ate: old.perAte, tipo: old.perTipo } : Core.periodoDaData(o.data, CFG);
  Object.assign(o, { periodo: p.key, perDe: p.de, perAte: p.ate, perTipo: p.tipo });
  if (!old && p.key < hoje()) o.retroativo = true;
  let id = old?.id;
  if (!id) { if (o.regra === 'internacao') { o.codigo = await codigoInternacao(o.data); id = o.codigo.toLowerCase(); } else id = nid(); }
  const ok = await w(() => put('servicos', id, o), okMsg);
  if (ok) log(old ? 'Editou lançamento' : 'Lançou serviço', logTxt(o) + (o.retroativo && !old ? ' · lançamento retroativo' : ''), id);
  return ok;
}
async function svSalvar(e) {
  e.preventDefault();
  const mais = e.submitter?.id === 'sv-mais';
  const err = t => { $('#sv-err').textContent = t; return false; };
  const olds = svOlds;
  if (olds.some(o => D.S[o.id] == null)) return err('Este atendimento foi alterado ou excluído por outra pessoa. Feche e abra de novo.');
  const data = val('sv-data'), pid = val('sv-prest'), pac = val('sv-pac').trim();
  if (!data) return err('Informe a data do atendimento.');
  if (!pid) return err('Escolha a plantonista responsável.');
  if (!pac) return err('Informe o nome do paciente.');
  const els = $$('#sv-itens .item');
  const itens = [];
  for (const [i, el] of els.entries()) {
    const pre = els.length > 1 ? `Serviço ${i + 1}: ` : '';
    const { c, b, e: en, r } = itemCalc(el), k = x => el.querySelector(`[data-k="${x}"]`);
    if (!c) return err(pre + 'escolha a categoria.');
    if (k('valor').value.trim() && en.valor == null) return err(pre + 'valor cobrado inválido. Use números, ex.: 150,00');
    if (r.erro) return err(pre + r.erro.charAt(0).toLowerCase() + r.erro.slice(1));
    if (c.regra === 'percentual' && en.ajuste && en.pctAjuste === b.pct) return err(pre + 'o ajuste manual está ligado mas a porcentagem é a padrão. Desligue o ajuste ou mude a porcentagem.');
    const just = k('just').value.trim();
    if ((c.regra === 'percentual' || c.regra === 'internacao') && en.ajuste && !just) return err(pre + 'escreva a justificativa do ajuste manual.');
    const old = el._old?.id && D.S[el._old.id] ? D.S[el._old.id] : null;
    itens.push({ old, o: {
      categoriaId: c.id, categoriaNome: c.nome, regra: c.regra, resumo: c.resumo || 'outro', descricao: k('desc').value.trim(),
      valor: c.regra === 'desconto' ? 0 : en.valor, precoExame: c.regra === 'desconto' ? en.desconto : null, percentual: r.pct, repasse: r.repasse, clinica: c.regra === 'internacao' && en.valor == null ? null : r.clinica,
      ajusteManual: (c.regra === 'percentual' || c.regra === 'internacao') && en.ajuste, justificativa: just,
      insumosProprios: c.regra === 'anestesia' ? en.insumos : null, negociacao: c.regra === 'anestesia' && en.insumos === false ? (en.neg === 'valor' ? 'valor' : 'percentual') : null,
      animais: c.regra === 'internacao' ? en.animais : null, diarias: c.regra === 'internacao' && /^\d+$/.test(k('diarias').value.trim()) ? +k('diarias').value.trim() : null,
      valorFixo: c.regra === 'internacao' ? b.fixo : null, valorPorAnimal: c.regra === 'internacao' ? b.porAnimal : null,
      regraPadrao: { pct: b.pct ?? null, fixo: b.fixo ?? null, porAnimal: b.porAnimal ?? null }
    } });
  }
  const trava = travaPeriodo(data); if (trava) return err(trava);
  const ignorar = new Set(olds.map(o => o.id));
  for (const it of itens) {
    const dup = duplicado({ ...it.o, prestadorId: pid, data, paciente: pac }, ignorar);
    if (dup) { const q = await confirmar('Possível lançamento duplicado', `Já existe ${dup.categoriaNome} de ${dup.paciente} em ${fd(dup.data)} com o mesmo valor para esta plantonista. Salvar mesmo assim?`, { ok: 'Salvar mesmo assim' }); if (!q.ok) return; break; }
  }
  const remover = olds.filter(o => !itens.some(it => it.old?.id === o.id)).map(o => o.id);
  if (remover.length && !isAdmin) return err('Só o administrador pode remover um serviço já salvo. Peça para ele, ou deixe o serviço como está.');
  const atendimentoId = olds[0]?.atendimentoId || (olds[0] ? 'at-' + olds[0].id : 'at-' + nid());
  const agora = Date.now();
  const novasInt = codigosInternacao(data, itens.filter(it => !it.old && it.o.regra === 'internacao').length);
  const linhas = itens.map((it, i) => {
    const old = it.old;
    const p = old && old.data === data ? { key: old.periodo, de: old.perDe, ate: old.perAte, tipo: old.perTipo } : Core.periodoDaData(data, CFG);
    const o = { ...(old ? clean(old) : { createdAt: agora, createdBy: me }), ...it.o, data, prestadorId: pid, paciente: pac, obs: val('sv-obs').trim(), grupo: 'plantonista',
      atendimentoId, itemOrdem: i, periodo: p.key, perDe: p.de, perAte: p.ate, perTipo: p.tipo, updatedAt: agora, updatedBy: me };
    if (!old && p.key < hoje()) o.retroativo = true;
    let id = old?.id;
    if (!id) { if (o.regra === 'internacao') { o.codigo = novasInt.shift(); id = o.codigo.toLowerCase(); } else id = nid(); }
    if (old && old.regra === 'internacao' && o.regra !== 'internacao') delete o.codigo;
    return { id, data: o };
  });
  $('#sv-ok').disabled = $('#sv-mais').disabled = true;
  const total = linhas.reduce((a, l) => a + (l.data.repasse || 0), 0);
  const ok = await w(() => Backend.db.lote('servicos', linhas, remover), olds.length ? 'Atendimento atualizado' : (linhas.length > 1 ? `Atendimento lançado com ${linhas.length} serviços` : 'Serviço lançado'));
  $('#sv-ok').disabled = $('#sv-mais').disabled = false;
  if (!ok) return;
  log(olds.length ? 'Editou atendimento' : 'Lançou atendimento', `${pName(pid)} · ${pac} · ${linhas.map(l => `${l.data.categoriaNome} ${R(l.data.repasse)}`).join(' + ')} · repasse total ${R(total)}${remover.length ? ` · removeu ${remover.length} serviço(s)` : ''}${linhas.some(l => l.data.retroativo) && !olds.length ? ' · lançamento retroativo' : ''}`, atendimentoId);
  if (mais) { const keep = { d: data, p: pid }; novoServico(); setv('sv-data', keep.d); setv('sv-prest', keep.p); }
  else fechar('mServ');
}
$('#sv-form').addEventListener('submit', svSalvar);

/* ===================== FORMULÁRIO: TH VET ===================== */
let thOld = null;
function novoTh(s) {
  const ps = prests('thvet', true);
  if (!ps.length && !s) { toast('Cadastre a TH VET como prestador primeiro.', true); novoPrest('thvet'); return; }
  thOld = s || null;
  $('#th-title').textContent = s ? 'Editar procedimento — TH VET' : 'Adicionar procedimento — TH VET';
  opts('#th-prest', ps.concat(s && D.P[s.prestadorId]?.ativo === false ? [D.P[s.prestadorId]] : []).map(p => [p.id, p.nome]));
  $('#th-prest-row').hidden = ps.length <= 1;
  opts('#th-cat', cats('thvet').filter(c => c.ativo !== false || c.id === s?.categoriaId).map(c => [c.id, c.nome]), 'Selecione…');
  thCatAnt = s ? D.C[s.categoriaId] : null;
  setv('th-id', s?.id); setv('th-data', s?.data || hoje()); if (s) setv('th-prest', s.prestadorId); setv('th-pac', s?.paciente); setv('th-cat', s?.categoriaId || ''); setv('th-proc', s?.descricao);
  setv('th-valor', centIn(s?.regra === 'desconto' ? s.precoExame : s?.valor)); setv('th-rep', s?.regra === 'desconto' ? '' : centIn(s?.repasse)); $('#th-aut').checked = !!s?.excedeAutorizado; setv('th-just', s?.justificativa); setv('th-obs', s?.obs);
  $('#th-err').textContent = ''; $('#th-mais').hidden = !!s;
  thCalc(); abrir('mTh');
}
function thCalc() {
  const c = D.C[val('th-cat')], desc = c?.regra === 'desconto';
  $('#th-rep-row').hidden = desc;
  $('#th-valor-lbl').textContent = desc ? 'Valor do exame a descontar da TH VET (R$)' : 'Valor total cobrado do cliente (R$)';
  $('#th-proc-lbl').textContent = desc ? 'Exame' : 'Nome do procedimento';
  const v = Core.toCent(val('th-valor')), rp = desc ? (v == null ? null : -v) : Core.toCent(val('th-rep'));
  $('#th-r').textContent = R(rp); $('#th-cli').textContent = desc ? R(v) : v != null && rp != null ? R(v - rp) : '—';
  $('#th-exc').hidden = desc || !(v != null && rp != null && rp > v);
  return { v, rp, desc, c };
}
['th-valor', 'th-rep'].forEach(i => $('#' + i).addEventListener('input', thCalc));
let thCatAnt = null;
$('#th-cat').addEventListener('change', () => {
  const c = D.C[val('th-cat')], ant = thCatAnt; thCatAnt = c;
  if (c?.regra === 'desconto') { setv('th-valor', centIn(c.fixo)); setv('th-rep', ''); if (!val('th-proc').trim()) setv('th-proc', c.nome); }
  else if (c?.fixo != null) { setv('th-valor', centIn(c.fixo)); setv('th-rep', centIn(c.repassePadrao)); if (!val('th-proc').trim()) setv('th-proc', c.nome); }
  else if (ant && (ant.regra === 'desconto' || ant.fixo != null)) { setv('th-valor', ''); setv('th-rep', ''); }
  thCalc();
});
$('#th-form').addEventListener('submit', async e => {
  e.preventDefault();
  const mais = e.submitter?.id === 'th-mais';
  const err = t => { $('#th-err').textContent = t; };
  const { v, rp, desc } = thCalc(), c = D.C[val('th-cat')], old = thOld;
  if (!val('th-data')) return err('Informe a data do procedimento.');
  if (!val('th-prest')) return err('Escolha o prestador.');
  if (!val('th-pac').trim()) return err('Informe o nome do paciente.');
  if (!c) return err('Escolha o tipo de serviço.');
  if (!val('th-proc').trim()) return err('Informe o nome do procedimento.');
  if (desc && !(v > 0)) return err('Informe o valor do exame a descontar.');
  if (v == null || v < 0) return err('Informe o valor total cobrado do cliente.');
  if (!desc && (rp == null || rp < 0)) return err('Informe o valor do repasse para a TH VET.');
  const exc = !desc && rp > v;
  if (exc && (!$('#th-aut').checked || !val('th-just').trim())) return err('O repasse passa do valor cobrado: marque "situação excepcional autorizada" e escreva a justificativa.');
  const trava = (() => { svOld = old; return travaPeriodo(val('th-data')); })(); svOld = null; if (trava) return err(trava);
  const r = desc ? Core.calcular({ regra: 'desconto', desconto: v }) : Core.calcular({ regra: 'manual', valor: v, repManual: rp });
  const o = { data: val('th-data'), prestadorId: val('th-prest'), grupo: 'thvet', categoriaId: c.id, categoriaNome: c.nome, regra: desc ? 'desconto' : 'manual', resumo: c.resumo || 'outro', paciente: val('th-pac').trim(), descricao: val('th-proc').trim(), valor: desc ? 0 : v, precoExame: desc ? v : null, percentual: null, repasse: r.repasse, clinica: r.clinica, excedeAutorizado: exc, justificativa: exc ? val('th-just').trim() : '', obs: val('th-obs').trim(), regraPadrao: { pct: null, fixo: null, porAnimal: null } };
  const dup = servs().find(s => s.id !== old?.id && s.grupo === 'thvet' && s.data === o.data && s.paciente.trim().toLowerCase() === o.paciente.toLowerCase() && s.descricao?.trim().toLowerCase() === o.descricao.toLowerCase() && s.valor === v);
  if (dup) { const q = await confirmar('Possível lançamento duplicado', `Já existe ${dup.descricao} de ${dup.paciente} em ${fd(dup.data)} com o mesmo valor. Lançar mesmo assim?`, { ok: 'Lançar mesmo assim' }); if (!q.ok) return; }
  const ok = await salvarBase(o, old, old ? 'Procedimento atualizado' : 'Procedimento adicionado', x => `TH VET · ${x.categoriaNome} · ${x.descricao} · ${x.paciente} · repasse ${R(x.repasse)}`);
  if (!ok) return;
  if (mais) { const d = val('th-data'), cc = val('th-cat'); novoTh(); setv('th-data', d); setv('th-cat', cc); } else fechar('mTh');
});

/* ===================== FORMULÁRIO: PRESTADOR ===================== */
function novoPrest(tipo, p) {
  setv('pr-id', p?.id); $('#pr-title').textContent = p ? 'Editar prestador' : 'Cadastrar prestador';
  setv('pr-nome', p?.nome); setv('pr-tipo', p?.tipo || tipo || 'plantonista'); setv('pr-ativo', p?.ativo === false ? '0' : '1');
  setv('pr-doc', p?.doc); setv('pr-tel', p?.tel); setv('pr-email', p?.email); setv('pr-obs', p?.obs); $('#pr-err').textContent = '';
  abrir('mPrest');
}
$('#pr-form').addEventListener('submit', async e => {
  e.preventDefault();
  const id = val('pr-id'), old = id ? D.P[id] : null, nome = val('pr-nome').trim().replace(/\s+/g, ' ');
  const err = t => { $('#pr-err').textContent = t; };
  if (nome.length < 2) return err('Informe o nome completo.');
  if (Object.values(D.P).some(p => p.id !== id && p.nome.toLowerCase() === nome.toLowerCase())) return err('Já existe um prestador com esse nome.');
  const em = val('pr-email').trim(); if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return err('E-mail inválido.');
  const doc = val('pr-doc').replace(/\D/g, ''); if (doc && doc.length !== 11 && doc.length !== 14) return err('CPF deve ter 11 números (ou CNPJ, 14).');
  const tipo = val('pr-tipo');
  if (old && old.tipo !== tipo && servs().some(s => s.prestadorId === id)) return err('Este prestador já tem lançamentos; o tipo não pode mudar.');
  const o = { ...(old ? clean(old) : { createdAt: Date.now(), createdBy: me }), nome, tipo, ativo: val('pr-ativo') === '1', doc, tel: val('pr-tel').trim(), email: em, obs: val('pr-obs').trim(), updatedAt: Date.now() };
  const nidp = id || nid();
  if (await w(() => put('prestadores', nidp, o), old ? 'Cadastro atualizado' : 'Prestador cadastrado')) { log(old ? 'Editou prestador' : 'Cadastrou prestador', `${nome} (${TIPO[tipo]})`, nidp); fechar('mPrest'); }
});
async function togPrest(id) {
  const p = D.P[id], at = p.ativo !== false;
  if (at) { const r = await confirmar('Desativar prestador', `${p.nome} deixa de aparecer nos novos lançamentos. O histórico continua guardado.`, { ok: 'Desativar' }); if (!r.ok) return; }
  if (await w(() => upd('prestadores', id, { ativo: !at, updatedAt: Date.now() }), at ? 'Prestador desativado' : 'Prestador ativado')) log(at ? 'Desativou prestador' : 'Ativou prestador', p.nome, id);
}
function histPrest(id) {
  const p = D.P[id], r = resumoPrest(id);
  const ks = [...new Set(r.l.map(s => s.periodo).concat(pags().filter(x => x.prestadorId === id).map(x => x.key)))].sort().reverse();
  const l = r.l.sort((a, b) => b.data.localeCompare(a.data)).slice(0, 300);
  detalhe(`Histórico financeiro · ${p.nome}`, `
    <div class="kpis" style="margin-bottom:14px"><div class="kpi ${r.falta > 0 ? 'wr' : ''}"><span>Falta pagar</span><b>${R(r.falta)}</b>${r.receber ? `<small>Deve ${R(r.receber)} à clínica</small>` : ''}</div><div class="kpi tq"><span>Total a receber</span><b>${R(r.devido)}</b></div><div class="kpi ok"><span>Já pago</span><b>${R(r.pago)}</b></div><div class="kpi"><span>Serviços</span><b>${r.n}</b></div><div class="kpi"><span>Cobrado dos clientes</span><b>${R(r.valor)}</b></div></div>
    <h3 style="margin:8px 0">Por acerto</h3><div class="scroll"><table class="stack"><thead><tr><th>Acerto</th><th>Período</th><th class="n">Devido</th><th class="n">Pago</th><th class="n">Saldo</th><th>Status</th></tr></thead><tbody>${ks.map(k => { const g = grupo(k, id); return `<tr><td><button class="ib" data-ac="${k}">${fd(k)}</button></td><td>${perTxt(periodo(k))}</td><td class="n">${R(g.devido)}</td><td class="n">${R(g.pago)}</td><td class="n">${R(g.saldo)}</td><td>${sitBadge(g.sit)}</td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">Sem movimentação.</td></tr>'}</tbody></table></div>
    <h3 style="margin:16px 0 8px">Serviços${r.n > 300 ? ' (últimos 300)' : ''}</h3><div class="scroll"><table class="stack"><thead><tr><th>Data</th><th>Paciente</th><th>Serviço</th><th class="n">Valor</th><th class="n">Repasse</th></tr></thead><tbody>${l.map(s => `<tr><td>${fd(s.data)}</td><td>${esc(s.paciente)}</td><td>${esc(s.categoriaNome)}${s.descricao ? `<small>${esc(s.descricao)}</small>` : ''}</td><td class="n">${R(s.valor)}</td><td class="n">${R(s.repasse)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nenhum serviço.</td></tr>'}</tbody></table></div>`,
    `<button class="btn" data-act="pdfprest" data-id="${esc(id)}">Baixar PDF</button>`);
}

/* ===================== FORMULÁRIO: PAGAMENTO ===================== */
function novoPag(key, pid) {
  const g = grupo(key, pid);
  setv('pg-pid', pid); setv('pg-key', key); setv('pg-nome', pName(pid)); setv('pg-per', `${perTxt(periodo(key))} · acerto de ${fd(key)}`);
  $('#pg-dev').textContent = R(g.devido); $('#pg-ja').textContent = R(g.pago); $('#pg-saldo').textContent = R(g.saldo);
  setv('pg-valor', centIn(Math.max(0, g.saldo))); setv('pg-data', hoje()); opts('#pg-forma', CFG.formas.map(f => [f, f])); setv('pg-obs', ''); setv('pg-just', '');
  $('#pg-file').value = ''; $('#pg-file').disabled = !AS; $('#pg-file-hint').textContent = AS ? 'Foto ou PDF do comprovante.' : 'Envio de comprovante indisponível para o seu acesso.';
  $('#pg-exc').hidden = true; $('#pg-err').textContent = ''; $('#pg-ok').disabled = false;
  abrir('mPag');
}
$('#pg-valor').addEventListener('input', () => { const g = grupo(val('pg-key'), val('pg-pid')), v = Core.toCent(val('pg-valor')); $('#pg-exc').hidden = !(v != null && v > g.saldo); });
$('#pg-form').addEventListener('submit', async e => {
  e.preventDefault();
  const key = val('pg-key'), pid = val('pg-pid'), g = grupo(key, pid), v = Core.toCent(val('pg-valor'));
  const err = t => { $('#pg-err').textContent = t; };
  if (v == null || v <= 0) return err('Informe o valor pago (maior que zero).');
  if (!val('pg-data')) return err('Informe a data do pagamento.');
  if (v > g.saldo && !val('pg-just').trim()) return err('O valor passa do saldo pendente. Escreva a justificativa.');
  $('#pg-ok').disabled = true;
  let comp = null; const f = $('#pg-file').files[0];
  if (f) {
    if (f.size > 32 * 1024 * 1024) { $('#pg-ok').disabled = false; return err('O comprovante passa de 32 MB.'); }
    try { $('#pg-err').textContent = 'Enviando comprovante…'; const up = await AS.upload(f); comp = { id: up.id, nome: f.name, tipo: up.contentType }; }
    catch (x) { $('#pg-ok').disabled = false; return err('Não foi possível enviar o comprovante: ' + (x?.message || 'erro')); }
  }
  const id = nid(), o = { key, prestadorId: pid, valor: v, data: val('pg-data'), forma: val('pg-forma'), obs: val('pg-obs').trim(), justificativa: val('pg-just').trim(), comprovante: comp, estornado: false, devidoNaHora: g.devido, createdAt: Date.now(), createdBy: me };
  const ok = await w(() => put('pagamentos', id, o), v >= g.saldo ? 'Pagamento registrado: prestador quitado neste acerto' : `Pagamento parcial registrado. Falta ${R(g.saldo - v)}.`);
  $('#pg-ok').disabled = false;
  if (ok) { log('Registrou pagamento', `${pName(pid)} · ${R(v)} (${o.forma}) · acerto ${fd(key)} · saldo restante ${R(g.saldo - v)}`, id); fechar('mPag'); }
});
async function abrirComprovante(id) {
  const p = D.Pg[id]; if (!p?.comprovante) return;
  const jan = window.open('', '_blank');
  try { const u = await Backend.linkComprovante(p.comprovante.id); if (jan) jan.location = u; else location.href = u; }
  catch (e) { jan?.close(); toast('Não foi possível abrir o comprovante: ' + e.message, true); }
}
async function estornar(id) {
  const p = D.Pg[id]; if (!isAdmin) return;
  const r = await confirmar('Estornar pagamento', `O pagamento de ${R(p.valor)} para ${pName(p.prestadorId)} em ${fd(p.data)} deixa de contar. O saldo do acerto volta a ficar pendente. O registro continua no histórico.`, { ok: 'Estornar', motivo: true, perigo: true });
  if (!r.ok) return;
  if (await w(() => upd('pagamentos', id, { estornado: true, estornoMotivo: r.motivo, estornadoEm: Date.now(), estornadoPor: me }), 'Pagamento estornado')) log('Estornou pagamento', `${pName(p.prestadorId)} · ${R(p.valor)} · motivo: ${r.motivo}`, id);
}

/* ===================== CATEGORIA ===================== */
function novaCat(c) {
  setv('ct-id', c?.id); $('#ct-title').textContent = c ? 'Editar categoria' : 'Nova categoria';
  setv('ct-nome', c?.nome); setv('ct-grupo', c?.grupo || 'plantonista'); setv('ct-regra', c?.regra || 'percentual');
  setv('ct-pct', c?.pct != null ? String(c.pct).replace('.', ',') : ''); setv('ct-fixo', centIn(c?.fixo)); setv('ct-ani', centIn(c?.porAnimal)); setv('ct-rep', centIn(c?.repassePadrao));
  setv('ct-resumo', c?.resumo || 'outro'); setv('ct-ativo', c?.ativo === false ? '0' : '1');
  $('#ct-grupo').disabled = $('#ct-regra').disabled = !!c && servs().some(s => s.categoriaId === c.id);
  $('#ct-err').textContent = ''; ctShow(); abrir('mCat');
}
function ctShow() { const r = val('ct-regra'); $('#ct-pct-row').hidden = r !== 'percentual'; $('#ct-fixo-row').hidden = !['internacao', 'desconto', 'diaria', 'manual'].includes(r); $('#ct-ani-row').hidden = r !== 'internacao'; $('#ct-rep-row').hidden = r !== 'manual'; $('#ct-fixo-lbl').textContent = r === 'desconto' ? 'Valor padrão do exame a descontar (R$)' : r === 'diaria' ? 'Valor por dia trabalhado (R$)' : r === 'manual' ? 'Valor padrão cobrado do cliente (R$, opcional)' : 'Valor fixo (R$)'; }
$('#ct-regra').addEventListener('input', ctShow);
$('#ct-form').addEventListener('submit', async e => {
  e.preventDefault();
  const id = val('ct-id'), old = id ? D.C[id] : null, r = val('ct-regra'), err = t => { $('#ct-err').textContent = t; };
  const nome = val('ct-nome').trim(); if (!nome) return err('Informe o nome.');
  const pct = Core.toPct(val('ct-pct')), fixo = Core.toCent(val('ct-fixo')), ani = Core.toCent(val('ct-ani'));
  if (r === 'percentual' && (pct == null || pct < 0 || pct > 100)) return err('Porcentagem de 0 a 100.');
  if (r === 'internacao' && (fixo == null || ani == null || fixo < 0 || ani < 0)) return err('Informe o valor fixo e o adicional por animal.');
  const repP = Core.toCent(val('ct-rep'));
  if (r === 'manual' && repP != null && fixo == null) return err('Para sugerir o repasse, informe também o valor padrão cobrado.');
  if (r === 'manual' && repP != null && fixo != null && repP > fixo) return err('O repasse padrão não pode passar do valor cobrado.');
  if (r === 'diaria' && !(fixo > 0)) return err('Informe o valor por dia trabalhado.');
  if (r === 'desconto' && !(fixo > 0)) return err('Informe o valor padrão do exame (pode ser mudado em cada lançamento).');
  const grupo = val('ct-grupo');
  const norm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const igual = Object.values(D.C).find(c => c.id !== id && c.grupo === grupo && norm(c.nome) === norm(nome));
  if (igual) return err(`Já existe a categoria "${igual.nome}" neste módulo${igual.ativo === false ? ' (inativa: edite e ative em vez de criar outra)' : ''}.`);
  if (grupo === 'thvet' && r !== 'manual' && r !== 'desconto' && !old) { const q = await confirmar('Regra da TH VET', 'O prompt pede repasse informado à mão para a TH VET. Usar outra regra mesmo assim?', { ok: 'Usar mesmo assim' }); if (!q.ok) return; }
  const o = { ...(old ? clean(old) : { ordem: 50 }), nome, grupo, regra: r, pct: r === 'percentual' ? pct : r === 'anestesia' ? 100 : null, fixo: ['internacao', 'desconto', 'diaria', 'manual'].includes(r) ? fixo : null, porAnimal: r === 'internacao' ? ani : null, repassePadrao: r === 'manual' ? repP : null, resumo: val('ct-resumo'), ativo: val('ct-ativo') === '1', updatedAt: Date.now() };
  const cid = id || nid();
  const antes = old ? `${old.pct ?? ''} ${old.fixo ?? ''} ${old.porAnimal ?? ''}` : '';
  if (await w(() => put('categorias', cid, o), 'Categoria salva')) { log(old ? 'Alterou regra de categoria' : 'Criou categoria', `${nome} · ${REGRA[r]}${r === 'percentual' ? ' ' + PCT(pct) : ''}${r === 'internacao' ? ` ${R(fixo)} + ${R(ani)}/animal` : ''}${r === 'manual' && fixo != null ? ` · padrão: cobra ${R(fixo)}${repP != null ? `, repassa ${R(repP)}` : ''}` : ''}${old ? ` (antes: ${antes.trim() || '—'})` : ''}`, cid); fechar('mCat'); }
});

/* ===================== detalhes / exclusão de serviço ===================== */
function verServ(id) {
  const s = D.S[id], g = grupo_(s);
  const linhas = [['Data', fd(s.data)], ['Prestador', pName(s.prestadorId)], ['Paciente', s.paciente], ['Categoria', s.categoriaNome], s.descricao && ['Procedimento / descrição', s.descricao], s.codigo && ['Código da internação', s.codigo],
    s.regra === 'internacao' && ['Cálculo', `${R(s.valorFixo)} + ${s.animais} animal(is) × ${R(s.valorPorAnimal)}${s.diarias ? ` · ${s.diarias} diária(s), sem adicional` : ''}`],
    s.regra === 'anestesia' && ['Insumos da plantonista?', s.insumosProprios ? 'Sim' : `Não · negociado por ${s.negociacao === 'valor' ? 'valor' : 'porcentagem'}`],
    ['Valor cobrado', R(s.valor)], s.percentual != null && ['Porcentagem aplicada', PCT(s.percentual)], ['Repasse', R(s.repasse)], ['Clínica', R(s.clinica)],
    s.regraPadrao?.pct != null && s.regra === 'percentual' && ['Regra no dia do lançamento', PCT(s.regraPadrao.pct)],
    (s.ajusteManual || s.excedeAutorizado) && ['Ajuste / exceção', s.justificativa || '—'], s.regra === 'anestesia' && s.justificativa && ['Acordo', s.justificativa],
    ['Acerto', `${fd(s.periodo)} · ${perTxt(periodo(s.periodo))}${fechado(s.periodo) ? ' · fechado' : ''}`], ['Status', Core.SITUACAO[g.sit] || '—'], s.retroativo && ['Observação', 'Lançado depois da data do acerto (retroativo)'],
    s.obs && ['Observações', s.obs], ['Lançado em', fdt(s.createdAt)], s.updatedAt !== s.createdAt && ['Última alteração', fdt(s.updatedAt)]].filter(Boolean);
  const hist = Object.values(D.H).filter(h => h.ref === id || (s.atendimentoId && h.ref === s.atendimentoId)).sort((a, b) => b.ts - a.ts);
  const its = itensDe(s);
  const blocoAt = its.length > 1 ? `<h3 style="margin:18px 0 6px">Serviços deste atendimento</h3><div class="scroll"><table class="stack"><thead><tr><th>Serviço</th><th class="n">Valor</th><th class="n">%</th><th class="n">Repasse</th><th class="n">Clínica</th></tr></thead><tbody>${its.map(x => `<tr${x.id === id ? ' style="font-weight:700"' : ''}><td>${esc(x.categoriaNome)}${x.descricao ? `<small>${esc(x.descricao)}</small>` : ''}</td><td class="n">${R(x.valor)}</td><td class="n">${PCT(x.percentual)}</td><td class="n">${R(x.repasse)}</td><td class="n">${R(x.clinica)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td class="n">${R(sumBy(its, x => x.valor))}</td><td></td><td class="n">${R(sumBy(its, x => x.repasse))}</td><td class="n">${R(sumBy(its, x => x.clinica))}</td></tr></tfoot></table></div>` : '';
  detalhe('Detalhes do lançamento', `<dl class="det">${linhas.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>${blocoAt}
    <h3 style="margin:18px 0 6px">Histórico deste lançamento</h3><ul class="log" style="list-style:none;margin:0;padding:0">${hist.map(h => `<li><span class="muted">${fdt(h.ts)}<br><b data-uid="${esc(h.uid || '')}">—</b></span><span><b>${esc(h.acao)}</b><br>${esc(h.txt)}</span></li>`).join('') || '<li class="muted">Sem registros.</li>'}</ul>`,
    canW && !fechado(s.periodo) ? `<button class="btn" data-act="edit" data-id="${esc(id)}">${its.length > 1 ? 'Editar atendimento' : 'Editar'}</button>` : '');
  nomes();
}
async function delAtend(id) {
  const s = D.S[id]; if (!s) return;
  const its = itensDe(s);
  if (its.length <= 1) return delServ(id);
  if (fechado(s.periodo)) return toast('Período fechado. Reabra o acerto para excluir.', true);
  const r = await confirmar('Excluir lançamento', `${fd(s.data)} · ${s.paciente} · ${its.length} serviços (${its.map(x => x.categoriaNome).join(', ')}) · repasse ${R(sumBy(its, x => x.repasse))}. O lançamento inteiro será apagado. Esta ação não pode ser desfeita.`, { ok: 'Excluir tudo', perigo: true, motivo: true });
  if (!r.ok) return;
  if (await w(() => Backend.db.lote('servicos', [], its.map(x => x.id)), 'Lançamento excluído')) { fechar('mDet'); log('Excluiu lançamento', `${pName(s.prestadorId)} · ${s.paciente} · ${fd(s.data)} · ${its.map(x => x.categoriaNome).join(' + ')} · repasse ${R(sumBy(its, x => x.repasse))} · motivo: ${r.motivo}`, s.atendimentoId); }
}
async function delServ(id) {
  const s = D.S[id]; if (!s) return;
  if (fechado(s.periodo)) return toast('Período fechado. Reabra o acerto para excluir.', true);
  const g = grupo_(s);
  const aviso = g.pago > 0 ? ` Já existe pagamento neste acerto (${R(g.pago)}); o saldo será recalculado.` : '';
  const r = await confirmar('Excluir lançamento', `${fd(s.data)} · ${s.paciente} · ${s.categoriaNome} · repasse ${R(s.repasse)}. Esta ação não pode ser desfeita.${aviso}`, { ok: 'Excluir', perigo: true, motivo: true });
  if (!r.ok) return;
  if (await w(() => rm('servicos', id), 'Lançamento excluído')) { fechar('mDet'); log('Excluiu lançamento', `${pName(s.prestadorId)} · ${s.categoriaNome} · ${s.paciente} · ${fd(s.data)} · repasse ${R(s.repasse)} · motivo: ${r.motivo}`, id); }
}
function verPag(id) {
  const p = D.Pg[id], g = grupo(p.key, p.prestadorId);
  const l = [['Prestador', pName(p.prestadorId)], ['Período de referência', `${perTxt(periodo(p.key))} · acerto ${fd(p.key)}`], ['Data do pagamento', fd(p.data)], ['Valor pago', R(p.valor)], ['Forma', p.forma], ['Devido no acerto (hoje)', R(g.devido)], ['Total pago no acerto', R(g.pago)], ['Saldo atual', R(g.saldo)], p.obs && ['Observações', p.obs], p.justificativa && ['Justificativa', p.justificativa], p.estornado && ['Estornado', `${fdt(p.estornadoEm)} · ${p.estornoMotivo}`], ['Registrado em', fdt(p.createdAt)]].filter(Boolean);
  detalhe('Detalhes do pagamento', `<dl class="det">${l.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}<dt>Comprovante</dt><dd>${p.comprovante ? `<button class="ib" data-act="comp" data-id="${esc(id)}">${esc(p.comprovante.nome || 'Abrir')}</button>` : 'Não anexado'}</dd><dt>Registrado por</dt><dd data-uid="${esc(p.createdBy || '')}">—</dd></dl>`, `<button class="btn" data-act="recibo" data-id="${esc(id)}">Recibo em PDF</button>`);
  nomes();
}
function listaAcerto(key, pid, tipo) {
  if (tipo === 'serv') {
    const l = servs().filter(s => s.periodo === key && s.prestadorId === pid).sort((a, b) => a.data.localeCompare(b.data));
    detalhe(`${pName(pid)} · serviços do acerto ${fd(key)}`, `<div class="scroll"><table class="stack"><thead><tr><th>Data</th><th>Paciente</th><th>Serviço</th><th class="n">Valor</th><th class="n">%</th><th class="n">Repasse</th><th></th></tr></thead><tbody>${l.map(s => `<tr><td>${fd(s.data)}</td><td>${esc(s.paciente)}</td><td>${esc(s.categoriaNome)}${s.descricao ? `<small>${esc(s.descricao)}</small>` : ''}</td><td class="n">${R(s.valor)}</td><td class="n">${PCT(s.percentual)}</td><td class="n">${R(s.repasse)}</td><td class="act"><button class="ib" data-act="ver" data-id="${esc(s.id)}">Ver</button></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">${l.length} lançamento(s)</td><td class="n">${R(sumBy(l, s => s.valor))}</td><td></td><td class="n">${R(sumBy(l, s => s.repasse))}</td><td></td></tr></tfoot></table></div>`);
  } else {
    const l = linhasPag().filter(x => x.key === key && x.pid === pid);
    detalhe(`${pName(pid)} · pagamentos do acerto ${fd(key)}`, l.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Data</th><th class="n">Valor</th><th>Forma</th><th class="n">Saldo depois</th><th>Status</th><th></th></tr></thead><tbody>${l.map(x => `<tr><td>${fd(x.p.data)}</td><td class="n">${R(x.p.valor)}</td><td>${esc(x.p.forma)}</td><td class="n">${R(x.saldo)}</td><td>${x.st === 'estornado' ? '<span class="bd est">Estornado</span>' : x.st === 'pago' ? '<span class="bd pago">Pago</span>' : '<span class="bd parcial">Parcial</span>'}</td><td class="act"><button class="ib" data-act="pgver" data-id="${esc(x.p.id)}">Detalhes</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhum pagamento registrado.</p>');
  }
}

/* ===================== ações (clique) ===================== */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act],[data-newserv],[data-newth],[data-newprest],[data-newcat]'); if (!b) return;
  if (b.hasAttribute('data-newserv')) return novoServico();
  if (b.hasAttribute('data-newth')) return novoTh();
  if (b.hasAttribute('data-newprest')) return novoPrest(b.dataset.newprest);
  if (b.hasAttribute('data-newcat')) return novaCat();
  const id = b.dataset.id, k = b.dataset.key;
  const A = {
    ver: () => verServ(id), edit: () => { fechar('mDet'); const s = D.S[id]; s.grupo === 'thvet' ? novoTh(s) : novoServico(s); }, del: () => delServ(id), delat: () => delAtend(id),
    phist: () => histPrest(id), pedit: () => novoPrest(null, D.P[id]), ptog: () => togPrest(id),
    pdel: async () => { const p = D.P[id]; const r = await confirmar('Excluir prestador', `Excluir ${p.nome}? Ele não tem lançamentos nem pagamentos.`, { ok: 'Excluir', perigo: true }); if (r.ok && await w(() => rm('prestadores', id), 'Prestador excluído')) log('Excluiu prestador', p.nome, id); },
    pagar: () => novoPag(k, id), acserv: () => listaAcerto(k, id, 'serv'), acpags: () => listaAcerto(k, id, 'pag'), acpdf: () => pdfDemonstrativo(k, id),
    pgver: () => verPag(id), comp: () => abrirComprovante(id), recibo: () => pdfRecibo(id), estornar: () => estornar(id), cedit: () => novaCat(D.C[id]), pdfprest: () => pdfPrestador(id)
  };
  A[b.dataset.act]?.();
});

/* ===================== exportação ===================== */
const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', AUTOT = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js', XLSXJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const loadJs = src => new Promise((ok, no) => { const ex = document.querySelector(`script[src="${src}"]`); if (ex) { ex.dataset.ok ? ok() : ex.addEventListener('load', ok); return; } const s = document.createElement('script'); s.src = src; s.onload = () => { s.dataset.ok = 1; ok(); }; s.onerror = () => no(new Error('Não foi possível carregar o gerador de arquivos.')); document.head.append(s); });
async function baixar(nome, data) {
  if (!dl) return toast('Download indisponível.', true);
  try { await dl.save({ filename: nome, data }); }
  catch (e) { if (e?.code !== 'declined') toast('Não foi possível baixar: ' + (e?.message || e?.code || 'erro'), true); }
}
const nomeArq = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, ' ');
async function novoPdf(titulo, sub, paisagem) {
  await loadJs(JSPDF); await loadJs(AUTOT);
  const doc = new window.jspdf.jsPDF({ orientation: paisagem ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(10, 159, 176); doc.rect(0, 0, W, 22, 'F');
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('Clínica Veterinária Melhor Amigo', 14, 10);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('Gestão de repasses dos prestadores', 14, 16);
  doc.text('Emitido em ' + new Date().toLocaleString('pt-BR'), W - 14, 16, { align: 'right' });
  doc.setTextColor(15, 47, 55); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(titulo, 14, 32);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(95, 118, 126); doc.text(doc.splitTextToSize(sub || '', W - 28), 14, 38);
  return doc;
}
const tbl = (doc, head, body, foot, startY, moneyCols = []) => doc.autoTable({ head: [head], body, foot: foot ? [foot] : undefined, startY, theme: 'grid', styles: { fontSize: 8, cellPadding: 1.8, lineColor: [220, 233, 236], textColor: [15, 47, 55] }, headStyles: { fillColor: [10, 159, 176], textColor: 255 }, footStyles: { fillColor: [227, 246, 248], textColor: [15, 47, 55], fontStyle: 'bold' }, columnStyles: Object.fromEntries(moneyCols.map(i => [i, { halign: 'right' }])), margin: { left: 14, right: 14 } });
const lastY = doc => doc.lastAutoTable?.finalY || 40;
async function relPdf(r, nome) {
  const doc = await novoPdf(r.titulo, r.sub, r.cols.length > 6);
  const m = r.cols.map((c, i) => c.money ? i : -1).filter(i => i >= 0);
  const f = (c, v) => c.money ? R(v) : String(v ?? '');
  tbl(doc, r.cols.map(c => c.t), r.rows.map(x => x.map((v, i) => f(r.cols[i], v))), r.foot?.map((v, i) => f(r.cols[i], v)), 46, m);
  if (r.extra) { const me2 = r.extra.cols.map((c, i) => c.money ? i : -1).filter(i => i >= 0); tbl(doc, r.extra.cols.map(c => c.t), r.extra.rows.map(x => x.map((v, i) => f(r.extra.cols[i], v))), null, lastY(doc) + 8, me2); }
  await baixar(nome + '.pdf', doc.output('blob'));
}
async function relXlsx(sheets, nome) {
  await loadJs(XLSXJS);
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const aoa = [[s.titulo], [s.sub || ''], [], s.cols.map(c => c.t), ...s.rows.map(x => x.map((v, i) => s.cols[i].money ? (v == null ? null : v / 100) : v)), ...(s.foot ? [s.foot.map((v, i) => s.cols[i].money ? (v == null ? null : v / 100) : v)] : [])];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const rg = XLSX.utils.decode_range(ws['!ref']);
    for (let rr = 4; rr <= rg.e.r; rr++) s.cols.forEach((c, ci) => { if (c.money) { const ref = XLSX.utils.encode_cell({ r: rr, c: ci }); if (ws[ref] && typeof ws[ref].v === 'number') ws[ref].z = '"R$" #,##0.00'; } });
    ws['!cols'] = s.cols.map(c => ({ wch: Math.max(12, c.t.length + 2, c.money ? 14 : 18) }));
    XLSX.utils.book_append_sheet(wb, ws, nomeArq(s.aba || s.titulo).slice(0, 31) || 'Dados');
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  await baixar(nome + '.xlsx', new Blob([out]));
}
const comCuidado = fn => async () => { try { await fn(); } catch (e) { console.error(e); toast(e.message || 'Erro ao gerar o arquivo', true); } };
$('#rp-pdf').onclick = comCuidado(async () => { const r = relatorio(); await relPdf(r, nomeArq(r.titulo) + ' ' + val('rp-de') + ' a ' + val('rp-ate')); });
$('#rp-print').onclick = comCuidado(async () => { const r = relatorio(); await relPdf(r, 'Demonstrativo ' + nomeArq(r.titulo) + ' ' + val('rp-de') + ' a ' + val('rp-ate')); toast('Abra o PDF e use Imprimir.'); });
$('#rp-xls').onclick = comCuidado(async () => { const r = relatorio(); const sh = [{ ...r, aba: 'Relatório' }]; if (r.extra) sh.push({ titulo: 'Detalhe', sub: r.sub, ...r.extra, aba: 'Detalhe' }); await relXlsx(sh, nomeArq(r.titulo) + ' ' + val('rp-de') + ' a ' + val('rp-ate')); });

async function pdfDemonstrativoDoc(doc, key, pid, y0) {
  const g = grupo(key, pid), l = servs().filter(s => s.periodo === key && s.prestadorId === pid).sort((a, b) => a.data.localeCompare(b.data));
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(15, 47, 55); doc.text(`${TIPO[D.P[pid]?.tipo] || 'Prestador'}: ${pName(pid)}`, 14, y0);
  const res = porResumo(l);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(Object.entries(res).map(([k, x]) => `${RESUMO[k]}: ${x.n} (${R(x.v)})`).join('   ·   ') || 'Sem serviços', 14, y0 + 6, { maxWidth: 180 });
  tbl(doc, ['Data', 'Paciente', 'Serviço', 'Valor', '%', 'Repasse', 'Clínica'], l.map(s => [fd(s.data), s.paciente, s.categoriaNome + (s.descricao ? ' · ' + s.descricao : ''), R(s.valor), PCT(s.percentual), R(s.repasse), R(s.clinica)]), [`${l.length} lançamento(s)`, '', '', R(sumBy(l, s => s.valor)), '', R(g.devido), R(sumBy(l, s => s.clinica))], y0 + 11, [3, 4, 5, 6]);
  const ps = linhasPag().filter(x => x.key === key && x.pid === pid && !x.p.estornado);
  if (ps.length) tbl(doc, ['Pagamento em', 'Forma', 'Valor pago', 'Saldo depois'], ps.reverse().map(x => [fd(x.p.data), x.p.forma, R(x.p.valor), R(x.saldo)]), null, lastY(doc) + 4, [2, 3]);
  let y = lastY(doc) + 7; doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text(`Total de repasses: ${R(g.devido)}    Pago: ${R(g.pago)}    Saldo: ${R(g.saldo)}    Situação: ${Core.SITUACAO[g.sit] || '—'}`, 14, y);
  return y + 10;
}
async function pdfDemonstrativo(key, pid) {
  await comCuidado(async () => {
    const doc = await novoPdf('Demonstrativo do acerto de ' + fd(key), `Período de referência: ${perTxt(periodo(key))} · ${tipoAc(periodo(key))}`);
    let y = await pdfDemonstrativoDoc(doc, key, pid, 48);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); y = Math.max(y + 18, 250); if (y > 280) { doc.addPage(); y = 40; }
    doc.line(14, y, 95, y); doc.line(115, y, 196, y); doc.text('Clínica Veterinária Melhor Amigo', 14, y + 5); doc.text(pName(pid), 115, y + 5);
    await baixar(`Demonstrativo ${nomeArq(pName(pid))} acerto ${key}.pdf`, doc.output('blob'));
  })();
}
async function pdfAcerto(key) {
  await comCuidado(async () => {
    const gs = gruposDo(key);
    const doc = await novoPdf('Acerto de ' + fd(key), `Período de referência: ${perTxt(periodo(key))} · ${tipoAc(periodo(key))} · ${fechado(key) ? 'Período fechado' : 'Período aberto'}`);
    tbl(doc, ['Prestador', 'Tipo', 'Devido', 'Pago', 'Saldo', 'Situação'], gs.map(g => [pName(g.pid), TIPO[D.P[g.pid]?.tipo] || '', R(g.devido), R(g.pago), R(g.saldo), Core.SITUACAO[g.sit] || '']), ['Total', '', R(somaContas(gs).devido), R(somaContas(gs).pago), R(somaContas(gs).falta), ''], 46, [2, 3, 4]);
    let y = lastY(doc) + 10;
    for (const g of gs) { if (y > 230) { doc.addPage(); y = 20; } y = await pdfDemonstrativoDoc(doc, key, g.pid, y); }
    await baixar(`Acerto ${key}.pdf`, doc.output('blob'));
  })();
}
async function pdfRecibo(id) {
  await comCuidado(async () => {
    const p = D.Pg[id], x = linhasPag().find(z => z.p.id === id);
    const doc = await novoPdf('Recibo de pagamento' + (p.estornado ? ' (ESTORNADO)' : ''), `Período de referência: ${perTxt(periodo(p.key))} · acerto de ${fd(p.key)}`);
    tbl(doc, ['Item', 'Informação'], [['Prestador', pName(p.prestadorId)], ['Data do pagamento', fd(p.data)], ['Valor pago', R(p.valor)], ['Forma de pagamento', p.forma], ['Valor devido no acerto', R(x?.devido)], ['Saldo restante após este pagamento', R(x?.saldo)], ['Observações', p.obs || '—']], null, 46);
    const y = lastY(doc) + 12; doc.setFontSize(10); doc.setTextColor(15, 47, 55);
    doc.text(doc.splitTextToSize(`Declaro que recebi de Clínica Veterinária Melhor Amigo a quantia de ${R(p.valor)}, referente aos serviços prestados no período de ${perTxt(periodo(p.key))}.`, 180), 14, y);
    doc.line(14, y + 35, 110, y + 35); doc.setFontSize(9); doc.text(pName(p.prestadorId), 14, y + 40);
    await baixar(`Recibo ${nomeArq(pName(p.prestadorId))} ${p.data}.pdf`, doc.output('blob'));
  })();
}
async function pdfPrestador(pid) {
  await comCuidado(async () => {
    const r = resumoPrest(pid);
    const doc = await novoPdf('Histórico financeiro · ' + pName(pid), `Falta pagar: ${R(r.falta)}${r.receber ? ` · Deve à clínica: ${R(r.receber)}` : ''} · Total a receber: ${R(r.devido)} · Já pago: ${R(r.pago)} · Serviços: ${r.n} · Cobrado dos clientes: ${R(r.valor)}`);
    const ks = [...new Set(r.l.map(s => s.periodo))].sort();
    tbl(doc, ['Acerto', 'Período', 'Devido', 'Pago', 'Saldo', 'Situação'], ks.map(k => { const g = grupo(k, pid); return [fd(k), perTxt(periodo(k)), R(g.devido), R(g.pago), R(g.saldo), Core.SITUACAO[g.sit] || '']; }), null, 46, [2, 3, 4]);
    tbl(doc, ['Data', 'Paciente', 'Serviço', 'Valor', 'Repasse'], r.l.sort((a, b) => a.data.localeCompare(b.data)).map(s => [fd(s.data), s.paciente, s.categoriaNome, R(s.valor), R(s.repasse)]), null, lastY(doc) + 8, [3, 4]);
    await baixar(`Historico ${nomeArq(pName(pid))}.pdf`, doc.output('blob'));
  })();
}
$('#bk-json').onclick = comCuidado(async () => {
  const data = { exportadoEm: new Date().toISOString(), sistema: 'Clínica Veterinária Melhor Amigo', config: CFG, ...Object.fromEntries(Object.entries(COLS).map(([c, k]) => [c, Object.values(D[k])])) };
  await baixar(`Backup Melhor Amigo ${hoje()}.json`, JSON.stringify(data, null, 1));
  log('Baixou backup', 'Arquivo JSON completo');
});
$('#bk-xls').onclick = comCuidado(async () => {
  const sv = servs().sort((a, b) => a.data.localeCompare(b.data));
  const sheets = [
    { aba: 'Serviços', titulo: 'Serviços lançados', cols: [{ t: 'Data' }, { t: 'Módulo' }, { t: 'Prestador' }, { t: 'Paciente' }, { t: 'Categoria' }, { t: 'Descrição' }, { t: 'Código' }, { t: 'Valor', money: 1 }, { t: '%' }, { t: 'Repasse', money: 1 }, { t: 'Clínica', money: 1 }, { t: 'Acerto' }, { t: 'Status' }, { t: 'Justificativa' }, { t: 'Observações' }], rows: sv.map(s => [fd(s.data), s.grupo === 'thvet' ? 'TH VET' : 'Plantonistas', pName(s.prestadorId), s.paciente, s.categoriaNome, s.descricao || '', s.codigo || '', s.valor, s.percentual ?? '', s.repasse, s.clinica, fd(s.periodo), Core.SITUACAO[grupo_(s).sit] || '', s.justificativa || '', s.obs || '']) },
    { aba: 'Pagamentos', titulo: 'Pagamentos', cols: [{ t: 'Data' }, { t: 'Prestador' }, { t: 'Acerto' }, { t: 'Valor', money: 1 }, { t: 'Forma' }, { t: 'Estornado' }, { t: 'Observações' }], rows: pags().sort((a, b) => a.data.localeCompare(b.data)).map(p => [fd(p.data), pName(p.prestadorId), fd(p.key), p.valor, p.forma, p.estornado ? 'Sim' : 'Não', p.obs || '']) },
    { aba: 'Prestadores', titulo: 'Prestadores', cols: [{ t: 'Nome' }, { t: 'Tipo' }, { t: 'Status' }, { t: 'CPF/CNPJ' }, { t: 'Telefone' }, { t: 'E-mail' }], rows: prests().map(p => [p.nome, TIPO[p.tipo], p.ativo === false ? 'Inativo' : 'Ativo', p.doc || '', p.tel || '', p.email || '']) },
    { aba: 'Categorias', titulo: 'Categorias e regras', cols: [{ t: 'Nome' }, { t: 'Módulo' }, { t: 'Regra' }, { t: '%' }, { t: 'Fixo', money: 1 }, { t: 'Por animal', money: 1 }], rows: cats().map(c => [c.nome, c.grupo === 'thvet' ? 'TH VET' : 'Plantonistas', REGRA[c.regra], c.pct ?? '', c.fixo, c.porAnimal]) }
  ];
  await relXlsx(sheets, `Dados Melhor Amigo ${hoje()}`);
});

/* ===================== instalação (aplicativo) ===================== */
let pedidoInstalar = null;
const ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedidoInstalar = e; if (!instalado()) $('#inst').hidden = false; });
addEventListener('appinstalled', () => { $('#inst').hidden = true; toast('Aplicativo instalado. Procure o ícone "Melhor Amigo".'); });
if (ehIOS && !instalado()) $('#inst').hidden = false;
$('#inst').onclick = async () => {
  if (pedidoInstalar) { pedidoInstalar.prompt(); const r = await pedidoInstalar.userChoice.catch(() => null); if (r?.outcome === 'accepted') $('#inst').hidden = true; pedidoInstalar = null; }
  else $('#inst-ajuda').click();
};
$('#inst-ajuda').onclick = () => detalhe('Instalar o aplicativo', `
  <p style="margin-top:0">O aplicativo é o mesmo em todos os aparelhos e usa <b>um único banco de dados</b> na nuvem. O que alguém lança no celular aparece na hora para os outros. Nada fica salvo só em um aparelho: trocar ou perder o celular não apaga nada.</p>
  <h3 style="margin:16px 0 6px">Android</h3>
  <ol style="padding-left:20px;margin:0;display:grid;gap:6px"><li>Abra o endereço do sistema no <b>Chrome</b>.</li><li>Toque em <b>Instalar o aplicativo</b> no menu do sistema, ou no menu ⋮ do Chrome → <b>Instalar app</b> / <b>Adicionar à tela inicial</b>.</li></ol>
  <h3 style="margin:16px 0 6px">iPhone ou iPad</h3>
  <ol style="padding-left:20px;margin:0;display:grid;gap:6px"><li>Abra o endereço no <b>Safari</b>.</li><li>Toque no botão <b>Compartilhar</b> (quadrado com seta para cima).</li><li>Escolha <b>Adicionar à Tela de Início</b> e confirme.</li></ol>
  <h3 style="margin:16px 0 6px">Computador (Windows ou Mac)</h3>
  <ol style="padding-left:20px;margin:0;display:grid;gap:6px"><li>Abra o endereço no <b>Chrome</b> ou no <b>Edge</b>.</li><li>Clique em <b>Instalar o aplicativo</b> no menu do sistema, ou no ícone de instalar na barra de endereço.</li></ol>
  <h3 style="margin:16px 0 6px">Para outras pessoas usarem</h3>
  <p style="margin:0">O administrador cadastra cada pessoa em <b>Configurações → Usuários do sistema</b>, com e-mail e uma senha provisória. Não precisa de conta em nenhum outro serviço.</p>
  <h3 style="margin:16px 0 6px">Por que não duplica nem perde dados</h3>
  <ul style="padding-left:20px;margin:0;display:grid;gap:6px"><li>Cada lançamento tem um código único no banco: se a internet falhar e alguém salvar de novo, ele fica gravado uma vez só.</li><li>Sem internet, o aplicativo não deixa salvar e avisa.</li><li>O banco recusa lançamentos em períodos fechados e pagamentos sem valor, mesmo que alguém tente por fora da tela.</li><li>O histórico registra tudo, e o backup em Excel ou JSON fica em Configurações.</li></ul>`);
function conexao() { if (!navigator.onLine) { $('#sync').textContent = 'Sem internet: espere voltar antes de lançar'; toast('Sem internet. Espere a conexão voltar antes de lançar.', true); } else if (ready()) $('#sync').textContent = 'Conectado · dados sincronizados'; }
addEventListener('offline', conexao); addEventListener('online', conexao);

/* ===================== usuários (administrador) ===================== */
let usuariosCache = null, usuariosEm = 0;
async function listarUsuarios(forcar) {
  const el = $('#cf-users'); if (!el) return;
  if (!usuariosCache || forcar || Date.now() - usuariosEm > 60000) {
    if (!usuariosCache) el.innerHTML = '<tbody><tr><td class="empty">Carregando usuários…</td></tr></tbody>';
    try { usuariosCache = (await Backend.usuarios('listar')).usuarios; usuariosEm = Date.now(); }
    catch (e) { el.innerHTML = `<tbody><tr><td class="empty">${esc(e.message)}</td></tr></tbody>`; return; }
  }
  const PAP = { admin: 'Administrador', operador: 'Operador', leitor: 'Somente leitura' };
  el.innerHTML = `<thead><tr><th>Nome</th><th>E-mail</th><th>Acesso</th><th>Status</th><th>Último acesso</th><th></th></tr></thead><tbody>${usuariosCache.map(u => `<tr><td><b>${esc(u.nome)}</b>${u.user_id === me ? '<small>Você</small>' : ''}</td><td>${esc(u.email || '')}</td>
    <td><select class="us-papel" data-id="${esc(u.user_id)}" aria-label="Tipo de acesso de ${esc(u.nome)}">${Object.entries(PAP).map(([k, t]) => `<option value="${k}" ${u.papel === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
    <td>${u.ativo ? '<span class="bd pago">Ativo</span>' : '<span class="bd est" style="text-decoration:none">Desativado</span>'}</td><td>${u.ultimo_acesso ? fdt(Date.parse(u.ultimo_acesso)) : 'Nunca entrou'}</td>
    <td class="act"><button class="ib" data-us="senha" data-id="${esc(u.user_id)}">Nova senha</button><button class="ib ${u.ativo ? 'del' : ''}" data-us="ativo" data-id="${esc(u.user_id)}">${u.ativo ? 'Desativar' : 'Ativar'}</button></td></tr>`).join('')}</tbody>`;
  labelize(el.parentElement);
}
$('#us-novo').onclick = () => { ['us-nome', 'us-email', 'us-senha'].forEach(i => setv(i, '')); setv('us-papel', 'operador'); $('#us-err').textContent = ''; abrir('mUser'); };
$('#us-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = t => { $('#us-err').textContent = t; };
  const nome = val('us-nome').trim(), email = val('us-email').trim(), senha = val('us-senha');
  if (nome.length < 2) return err('Informe o nome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('E-mail inválido.');
  if (senha.length < 8) return err('A senha provisória precisa ter pelo menos 8 caracteres.');
  $('#us-ok').disabled = true;
  try { await Backend.usuarios('criar', { nome, email, senha, papel: val('us-papel') }); setv('us-senha', ''); fechar('mUser'); toast(`Usuário criado. Passe o e-mail e a senha provisória para ${nome}.`); await listarUsuarios(true); }
  catch (x) { err(x.message); }
  finally { $('#us-ok').disabled = false; }
});
document.addEventListener('change', async e => {
  const s = e.target.closest('.us-papel'); if (!s) return;
  const u = usuariosCache?.find(x => x.user_id === s.dataset.id); if (!u) return;
  const r = await confirmar('Mudar acesso', `Mudar o acesso de ${u.nome} para "${s.options[s.selectedIndex].text}"?`, { ok: 'Mudar' });
  if (!r.ok) { s.value = u.papel; return; }
  try { await Backend.usuarios('atualizar', { user_id: u.user_id, papel: s.value }); toast('Acesso alterado.'); await listarUsuarios(true); }
  catch (x) { toast(x.message, true); s.value = u.papel; }
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-us]'); if (!b) return;
  const u = usuariosCache?.find(x => x.user_id === b.dataset.id); if (!u) return;
  if (b.dataset.us === 'senha') { setv('sn-uid', u.user_id); $('#sn-t').textContent = 'Nova senha para ' + u.nome; setv('sn-senha', ''); setv('sn-senha2', ''); $('#sn-err').textContent = ''; abrir('mSenha'); return; }
  const r = await confirmar(u.ativo ? 'Desativar usuário' : 'Ativar usuário', u.ativo ? `${u.nome} não conseguirá mais entrar nem ver os dados. O histórico do que essa pessoa fez continua guardado.` : `${u.nome} volta a ter acesso.`, { ok: u.ativo ? 'Desativar' : 'Ativar', perigo: u.ativo });
  if (!r.ok) return;
  try { await Backend.usuarios('atualizar', { user_id: u.user_id, ativo: !u.ativo }); toast(u.ativo ? 'Usuário desativado.' : 'Usuário ativado.'); await listarUsuarios(true); }
  catch (x) { toast(x.message, true); }
});
$('#minha-senha').onclick = () => { setv('sn-uid', ''); $('#sn-t').textContent = 'Trocar minha senha'; setv('sn-senha', ''); setv('sn-senha2', ''); $('#sn-err').textContent = ''; abrir('mSenha'); };
$('#sn-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = t => { $('#sn-err').textContent = t; };
  const a = val('sn-senha'), b = val('sn-senha2'), uid = val('sn-uid');
  if (a.length < 8) return err('A senha precisa ter pelo menos 8 caracteres.');
  if (a !== b) return err('As duas senhas não são iguais.');
  $('#sn-ok').disabled = true;
  try {
    if (uid) await Backend.usuarios('senha', { user_id: uid, senha: a }); else { await Backend.trocarMinhaSenha(a); log('Trocou a própria senha', ''); }
    setv('sn-senha', ''); setv('sn-senha2', ''); fechar('mSenha'); toast(uid ? 'Senha alterada. Passe a nova senha para a pessoa.' : 'Sua senha foi alterada.');
  } catch (x) { err(x.message); } finally { $('#sn-ok').disabled = false; }
});
$('#sair').onclick = async () => { const r = await confirmar('Sair', 'Sair do sistema neste aparelho?', { ok: 'Sair' }); if (r.ok) { await Backend.sair(); location.reload(); } };

/* ===================== login e início ===================== */
function mostrarLogin(msg) {
  $('#login').hidden = false; $('#loading').hidden = true;
  $('#fl-err').textContent = msg || '';
  Backend.usuarios('estado').then(r => { if (r?.precisaConfigurar) { $('#lg-entrar').hidden = true; $('#lg-config').hidden = false; } }).catch(() => {});
}
$('#fl-form').addEventListener('submit', async e => {
  e.preventDefault();
  const email = val('fl-email'), senha = val('fl-senha');
  if (!email || !senha) { $('#fl-err').textContent = 'Preencha e-mail e senha.'; return; }
  $('#fl-ok').disabled = true; $('#fl-err').textContent = '';
  try { await Backend.entrar(email, senha); setv('fl-senha', ''); await entrarNoSistema(); }
  catch (x) { $('#fl-err').textContent = x.message; }
  finally { $('#fl-ok').disabled = false; }
});
$('#fc-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = t => { $('#fc-err').textContent = t; };
  const nome = val('fc-nome').trim(), email = val('fc-email').trim(), a = val('fc-senha'), b = val('fc-senha2');
  if (nome.length < 2) return err('Informe seu nome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('E-mail inválido.');
  if (a.length < 8) return err('A senha precisa ter pelo menos 8 caracteres.');
  if (a !== b) return err('As duas senhas não são iguais.');
  $('#fc-ok').disabled = true;
  try { await Backend.usuarios('configurar', { nome, email, senha: a }); await Backend.entrar(email, a); setv('fc-senha', ''); setv('fc-senha2', ''); await entrarNoSistema(); }
  catch (x) { err(x.message); }
  finally { $('#fc-ok').disabled = false; }
});

let iniciado = false;
async function entrarNoSistema() {
  let perfil = null;
  try { perfil = await Backend.meuPerfil(); } catch (x) { return mostrarLogin(x.message); }
  if (!perfil || !perfil.ativo) { await Backend.sair(); return mostrarLogin('Seu acesso está desativado ou ainda não foi liberado. Fale com o administrador.'); }
  $('#login').hidden = true; $('#loading').hidden = false; $('#loading').textContent = 'Carregando os dados…';
  me = perfil.user_id; isAdmin = perfil.papel === 'admin'; canW = perfil.papel !== 'leitor';
  $('#me').textContent = perfil.nome; $('#role').textContent = isAdmin ? 'Administrador' : canW ? 'Operador' : 'Somente leitura';
  db = Backend.db; dl = Backend; AS = canW ? Backend : null; U = Backend;
  if (iniciado) return render();
  iniciado = true;
  const lento = setTimeout(() => { if (!ready()) $('#loading').textContent = 'Está demorando para carregar. Verifique a internet; se continuar, feche e abra o aplicativo de novo.'; }, 10000);
  for (const [c, k] of Object.entries(COLS)) {
    db.collection(c).onSnapshot(snap => {
      const o = {}; for (const d of snap.docs) o[d.id] = { id: d.id, ...d.data() };
      D[k] = o; loaded.add(c); ver++; $('#sync').textContent = 'Dados sincronizados · ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      if (ready()) { clearTimeout(lento); go(); }
    });
  }
  db.doc('config/geral').onSnapshot(s => {
    if (s.exists) { const d = s.data(); CFG = { ...CFG, ...d, formas: Array.isArray(d.formas) && d.formas.length ? [...d.formas] : CFG.formas }; }
    loaded.add('config'); ver++; if (ready()) { clearTimeout(lento); go(); }
  });
  Backend.carregarPerfis().catch(() => {});
  try { await Backend.iniciar(st => { $('#sync').textContent = st === 'ok' ? 'Conectado · dados sincronizados' : 'Reconectando ao servidor…'; }); }
  catch (x) { clearTimeout(lento); $('#loading').textContent = 'Não foi possível carregar os dados: ' + x.message; }
}
(async () => {
  if (!window.Backend) { $('#loading').textContent = 'Não foi possível conectar ao servidor. Verifique a internet e abra de novo.'; return; }
  Backend.aoSair(() => { if (iniciado) location.reload(); });
  const s = await Backend.sessao().catch(() => null);
  if (s) entrarNoSistema(); else mostrarLogin();
})();
}
