/* Regras financeiras puras: sem tela e sem banco. Valores em centavos (inteiros). */
(function (g) {
  const C = {};
  const pad = n => String(n).padStart(2, '0');
  C.pad = pad;
  C.iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  C.ultimoDia = (y, m) => new Date(y, m, 0).getDate();

  // "1.234,56", "1234.56", "150" -> centavos. Vazio ou inválido -> null.
  C.toCent = v => {
    if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) : null;
    let s = String(v ?? '').trim().replace(/\s|R\$/g, '');
    if (!s) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    if (!/^-?\d*(\.\d*)?$/.test(s) || s === '.' || s === '-' || s === '-.') return null;
    const neg = s.startsWith('-');
    if (neg) s = s.slice(1);
    const [i, f = ''] = s.split('.');
    const f3 = (f + '000').slice(0, 3);
    const c = parseInt(i || '0', 10) * 100 + parseInt(f3.slice(0, 2), 10) + (+f3[2] >= 5 ? 1 : 0);
    return neg ? -c : c;
  };
  C.toPct = v => {
    const n = parseFloat(String(v ?? '').trim().replace(',', '.'));
    return isFinite(n) ? Math.round(n * 100) / 100 : null;
  };
  C.porcento = (cent, pct) => Math.round(cent * pct / 100);

  /*
   Cálculo de um lançamento.
   e.regra: 'percentual' | 'anestesia' | 'internacao' | 'manual'
   Devolve { repasse, clinica, pct, erro }
  */
  C.calcular = e => {
    const v = e.valor;
    const out = { repasse: null, clinica: null, pct: null, erro: '' };
    const temValor = Number.isInteger(v) && v >= 0;
    if (e.regra === 'percentual') {
      const p = e.ajuste ? e.pctAjuste : e.pct;
      if (p == null) { out.erro = 'Informe a porcentagem.'; return out; }
      if (p < 0 || p > 100) { out.erro = 'A porcentagem deve ficar entre 0 e 100.'; return out; }
      if (!temValor) { out.erro = 'Informe o valor cobrado.'; return out; }
      out.pct = p; out.repasse = C.porcento(v, p);
    } else if (e.regra === 'anestesia') {
      if (e.insumos !== true && e.insumos !== false) { out.erro = 'Responda se todos os insumos são da plantonista.'; return out; }
      if (!temValor) { out.erro = 'Informe o valor cobrado.'; return out; }
      if (e.insumos) { out.pct = 100; out.repasse = v; }
      else if (e.neg === 'valor') {
        if (!Number.isInteger(e.negValor) || e.negValor < 0) { out.erro = 'Informe o valor negociado.'; return out; }
        out.repasse = e.negValor;
      } else {
        if (e.negPct == null || e.negPct < 0 || e.negPct > 100) { out.erro = 'Informe a porcentagem negociada (0 a 100).'; return out; }
        out.pct = e.negPct; out.repasse = C.porcento(v, e.negPct);
      }
    } else if (e.regra === 'internacao') {
      const n = e.animais;
      if (!Number.isInteger(n) || n < 1) { out.erro = 'Informe a quantidade de animais (1 ou mais).'; return out; }
      if (!Number.isInteger(e.fixo) || !Number.isInteger(e.porAnimal)) { out.erro = 'Valores da internação não configurados.'; return out; }
      // O adicional por animal entra uma única vez: as diárias não entram na conta.
      out.repasse = e.ajuste ? e.repAjuste : e.fixo + e.porAnimal * n;
      if (!Number.isInteger(out.repasse) || out.repasse < 0) { out.erro = 'Informe o valor do repasse.'; out.repasse = null; return out; }
    } else if (e.regra === 'desconto') {
      // Exame do prestador rodado na clínica: o valor é descontado do que a clínica vai pagar a ele.
      if (!Number.isInteger(e.desconto) || e.desconto <= 0) { out.erro = 'Informe o valor do exame a descontar.'; return out; }
      out.repasse = -e.desconto; out.clinica = e.desconto; out.valor = 0;
      return out;
    } else if (e.regra === 'manual') {
      if (!temValor) { out.erro = 'Informe o valor total cobrado.'; return out; }
      if (!Number.isInteger(e.repManual) || e.repManual < 0) { out.erro = 'Informe o valor do repasse.'; return out; }
      out.repasse = e.repManual;
    } else { out.erro = 'Escolha a categoria.'; return out; }
    out.clinica = temValor ? v - out.repasse : null;
    out.valor = temValor ? v : null;
    return out;
  };

  /*
   Períodos de acerto. cfg = { corte: 15, dia1: 1, dia2: 15 }
   - Serviços de 1 até o corte: pagos no dia2 do mesmo mês (acerto do dia 15).
   - Serviços do dia seguinte ao corte até o fim do mês: pagos no dia1 do mês seguinte (acerto do dia 1).
  */
  C.CFG = { corte: 15, dia1: 1, dia2: 15 };
  C.periodosDoMes = (y, m, cfg = C.CFG) => {
    const ult = C.ultimoDia(y, m);
    const corte = Math.min(cfg.corte, ult);
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    return [
      { key: C.iso(y, m, Math.min(cfg.dia2, ult)), tipo: 'meio', de: C.iso(y, m, 1), ate: C.iso(y, m, corte) },
      { key: C.iso(ny, nm, Math.min(cfg.dia1, C.ultimoDia(ny, nm))), tipo: 'inicio', de: C.iso(y, m, corte + 1), ate: C.iso(y, m, ult) }
    ];
  };
  C.periodoDaData = (data, cfg = C.CFG) => {
    const [y, m, d] = data.split('-').map(Number);
    const [a, b] = C.periodosDoMes(y, m, cfg);
    return d <= Math.min(cfg.corte, C.ultimoDia(y, m)) ? a : b;
  };
  // Acertos cujo dia de pagamento cai no mês y/m (para o calendário).
  C.acertosNoMes = (y, m, cfg = C.CFG) => {
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    return [C.periodosDoMes(py, pm, cfg)[1], C.periodosDoMes(y, m, cfg)[0]].sort((x, z) => x.key.localeCompare(z.key));
  };
  C.proximoAcerto = (hoje, cfg = C.CFG) => {
    const [y, m] = hoje.split('-').map(Number);
    const lista = [...C.acertosNoMes(y, m, cfg), ...C.acertosNoMes(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, cfg)];
    return lista.find(p => p.key >= hoje);
  };
  C.acertoAnterior = (p, cfg = C.CFG) => {
    const [y, m] = p.ate.split('-').map(Number);
    const [a, b] = C.periodosDoMes(y, m, cfg);
    if (p.tipo === 'inicio') return a;
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    return C.periodosDoMes(py, pm, cfg)[1];
  };
  C.acertoSeguinte = (p, cfg = C.CFG) => {
    const [y, m] = p.ate.split('-').map(Number);
    const [, b] = C.periodosDoMes(y, m, cfg);
    if (p.tipo === 'meio') return b;
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    return C.periodosDoMes(ny, nm, cfg)[0];
  };
  C.periodoPorChave = (key, cfg = C.CFG) => {
    const [y, m] = key.split('-').map(Number);
    return C.acertosNoMes(y, m, cfg).find(p => p.key === key) || null;
  };

  /* Situação de um prestador num acerto. Valores em centavos, datas ISO. */
  C.situacao = ({ devido, pago, hoje, ate, acerto, fechado }) => {
    if (devido < 0 && pago <= 0) return 'credito';
    if (devido <= 0 && pago <= 0) return null;
    if (pago >= devido) return 'pago';
    if (pago > 0) return 'parcial';
    if (hoje > acerto) return 'atraso';
    if (hoje <= ate) return 'aguardando';
    return fechado ? 'fechado' : 'aguardando';
  };
  C.SITUACAO = { aguardando: 'Aguardando acerto', fechado: 'Fechado', parcial: 'Parcialmente pago', pago: 'Pago', atraso: 'Em atraso', credito: 'Prestador deve à clínica' };

  if (typeof module !== 'undefined') module.exports = C; else g.Core = C;
})(this);
