/* Conexão com o banco (Supabase): login, leitura em tempo real e gravação. */
(function () {
  const SB_URL = 'https://mpklxqlqtkhprapyxhwx.supabase.co';
  // Chave pública do projeto: pode ficar no site. Quem protege os dados são o login e as regras do banco.
  const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1wa2x4cWxxdGtocHJhcHl4aHd4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMzE0MDYsImV4cCI6MjExMzYwNzQwNn0.XXhazN-znJ7dVOZjr1fSL1UE92QB9aD1uRztCW9QNTk';
  if (!window.supabase?.createClient) { window.Backend = null; return; }
  const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'melhoramigo-sessao' } });
  const TABELAS = ['prestadores', 'categorias', 'servicos', 'pagamentos', 'fechamentos', 'historico', 'config'];
  const cache = {}, subs = {}, perfis = {};
  let canal = null, aoStatus = () => {};

  const traduz = e => {
    const m = e?.message || String(e || '');
    if (/row-level security|permission denied|42501|sem permissão/i.test(m)) return 'Seu acesso não permite esta ação.';
    if (/fechado/i.test(m)) return m;
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão com o servidor.';
    if (/JWT|expired|refresh/i.test(m)) return 'Sua sessão expirou. Entre de novo.';
    return m;
  };
  const erro = e => { const x = new Error(traduz(e)); x.original = e; return x; };

  function emitir(t) {
    if (!cache[t]) return;
    const docs = [...cache[t].entries()].map(([id, d]) => ({ id, data: () => d }));
    for (const s of subs[t] || []) {
      if (s.id == null) s.cb({ docs, metadata: { fromCache: false } });
      else s.cb({ exists: cache[t].has(s.id), data: () => cache[t].get(s.id) });
    }
  }
  async function carregar(t) {
    let todos = [], de = 0;
    for (;;) {
      const { data, error } = await sb.from(t).select('id,data').order('id').range(de, de + 999);
      if (error) throw erro(error);
      todos = todos.concat(data);
      if (data.length < 1000) break;
      de += 1000;
    }
    cache[t] = new Map(todos.map(r => [r.id, r.data]));
    emitir(t);
  }
  let recarregando = null;
  const recarregar = () => recarregando || (recarregando = Promise.all(TABELAS.map(carregar)).finally(() => { recarregando = null; }));

  async function iniciar(status) {
    aoStatus = status || aoStatus;
    await recarregar();
    canal = sb.channel('melhor-amigo');
    for (const t of TABELAS) canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, p => {
      if (!cache[t]) return;
      if (p.eventType === 'DELETE') cache[t].delete(p.old.id); else cache[t].set(p.new.id, p.new.data);
      emitir(t);
    });
    canal.subscribe(st => {
      if (st === 'SUBSCRIBED') { aoStatus('ok'); recarregar().catch(() => {}); }
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') aoStatus('reconectando');
    });
    // Ao voltar a internet ou reabrir o app, busca tudo de novo para não ficar com dado velho.
    addEventListener('online', () => recarregar().catch(() => {}));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recarregar().catch(() => {}); });
  }

  const separa = p => { const [t, id] = p.split('/'); if (!TABELAS.includes(t) || !id) throw new Error('Caminho inválido'); return [t, id]; };
  const db = {
    collection: t => ({ onSnapshot: (cb) => { (subs[t] = subs[t] || []).push({ cb }); emitir(t); return () => {}; } }),
    doc: p => {
      const [t, id] = separa(p);
      return {
        onSnapshot: cb => { (subs[t] = subs[t] || []).push({ cb, id }); emitir(t); return () => {}; },
        async set(o) {
          const { error } = await sb.from(t).upsert({ id, data: o });
          if (error) throw erro(error);
          cache[t]?.set(id, o); emitir(t);
        },
        async update(o) {
          const { error } = await sb.rpc('mesclar', { tabela: t, rid: id, patch: o });
          if (error) throw erro(error);
          if (cache[t]?.has(id)) { cache[t].set(id, { ...cache[t].get(id), ...o }); emitir(t); }
        },
        async delete() {
          const { data, error } = await sb.from(t).delete().eq('id', id).select('id');
          if (error) throw erro(error);
          if (!data?.length && cache[t]?.has(id)) throw new Error('Seu acesso não permite excluir.');
          cache[t]?.delete(id); emitir(t);
        }
      };
    }
  };

  // Grava vários registros de uma vez: ou salva tudo, ou nada.
  db.lote = async (t, linhas, remover = []) => {
    const { error } = await sb.rpc('salvar_lote', { tabela: t, linhas, remover });
    if (error) throw erro(error);
    for (const id of remover) cache[t]?.delete(id);
    for (const l of linhas) cache[t]?.set(l.id, l.data);
    emitir(t);
  };

  async function funcao(acao, corpo = {}) {
    const { data, error } = await sb.functions.invoke('usuarios', { body: { acao, ...corpo } });
    if (error) {
      let m = error.message;
      try { const j = await error.context?.json?.(); if (j?.erro) m = j.erro; } catch { }
      throw erro(m);
    }
    if (data?.erro) throw new Error(data.erro);
    return data;
  }

  window.Backend = {
    db,
    iniciar,
    recarregar,
    async sessao() { const { data } = await sb.auth.getSession(); return data.session; },
    async entrar(email, senha) {
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'E-mail ou senha incorretos.' : traduz(error));
      return data.session;
    },
    async sair() { try { await sb.removeAllChannels(); } catch { } await sb.auth.signOut(); },
    aoSair(fn) { sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') fn(); }); },
    async meuPerfil() {
      const { data: s } = await sb.auth.getUser();
      if (!s?.user) return null;
      const { data, error } = await sb.from('perfis').select('*').eq('user_id', s.user.id).maybeSingle();
      if (error) throw erro(error);
      return data;
    },
    async carregarPerfis() {
      const { data } = await sb.from('perfis').select('user_id,nome,papel,ativo');
      for (const p of data || []) perfis[p.user_id] = p;
      return perfis;
    },
    async profiles(ids) { if (ids.some(i => !perfis[i])) await this.carregarPerfis(); return Object.fromEntries(ids.map(i => [i, { name: perfis[i]?.nome || '' }])); },
    async trocarMinhaSenha(nova) { const { error } = await sb.auth.updateUser({ password: nova }); if (error) throw erro(error); },
    usuarios: funcao,
    async upload(file) {
      const nome = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80);
      const caminho = `${crypto.randomUUID()}/${nome}`;
      const { error } = await sb.storage.from('comprovantes').upload(caminho, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (error) throw erro(error);
      return { id: caminho, contentType: file.type };
    },
    async linkComprovante(caminho) {
      const { data, error } = await sb.storage.from('comprovantes').createSignedUrl(caminho, 300);
      if (error) throw erro(error);
      return data.signedUrl;
    },
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return { status: 'saved' };
    }
  };
})();
