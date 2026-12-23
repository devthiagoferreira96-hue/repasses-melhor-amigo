// Gerencia os usuários do sistema (só o administrador) e cria o primeiro administrador.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const PAPEIS = ["admin", "operador", "leitor"];
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método inválido" }, 405);
  const adm = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ erro: "Pedido inválido" }, 400); }
  const acao = String(b.acao || "");
  const log = (uid: string | null, a: string, txt: string) =>
    adm.from("historico").insert({ id: crypto.randomUUID(), data: { ts: Date.now(), uid, acao: a, txt, ref: null } });

  const { count } = await adm.from("perfis").select("user_id", { count: "exact", head: true }).eq("papel", "admin").eq("ativo", true);
  const temAdmin = (count ?? 0) > 0;

  if (acao === "estado") return json({ precisaConfigurar: !temAdmin });

  const nome = String(b.nome || "").trim().replace(/\s+/g, " ");
  const email = String(b.email || "").trim().toLowerCase();
  const senha = String(b.senha || "");
  const papel = String(b.papel || "");

  if (acao === "configurar") {
    if (temAdmin) return json({ erro: "O administrador já foi criado. Entre com e-mail e senha." }, 403);
    if (nome.length < 2 || !emailOk(email) || senha.length < 8) return json({ erro: "Preencha nome, e-mail válido e senha com pelo menos 8 caracteres." }, 400);
    const { data, error } = await adm.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
    if (error || !data.user) return json({ erro: "Não foi possível criar: " + (error?.message || "erro") }, 400);
    const { error: e2 } = await adm.from("perfis").insert({ user_id: data.user.id, nome, email, papel: "admin" });
    if (e2) { await adm.auth.admin.deleteUser(data.user.id); return json({ erro: "Não foi possível criar o perfil." }, 500); }
    await log(data.user.id, "Criou o administrador", `${nome} (${email})`);
    return json({ ok: true });
  }

  // Daqui em diante: só administrador logado
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: eu } = await adm.auth.getUser(token);
  if (eu || !u?.user) return json({ erro: "Sessão expirada. Entre de novo." }, 401);
  const { data: eu2 } = await adm.from("perfis").select("papel,ativo,nome").eq("user_id", u.user.id).maybeSingle();
  if (!eu2 || !eu2.ativo || eu2.papel !== "admin") return json({ erro: "Só o administrador pode gerenciar usuários." }, 403);
  const quem = u.user.id;

  if (acao === "listar") {
    const { data: ps } = await adm.from("perfis").select("*").order("nome");
    const { data: us } = await adm.auth.admin.listUsers({ perPage: 1000 });
    const ult = Object.fromEntries((us?.users || []).map((x) => [x.id, x.last_sign_in_at]));
    return json({ usuarios: (ps || []).map((p) => ({ ...p, ultimo_acesso: ult[p.user_id] || null })) });
  }

  if (acao === "criar") {
    if (nome.length < 2) return json({ erro: "Informe o nome." }, 400);
    if (!emailOk(email)) return json({ erro: "E-mail inválido." }, 400);
    if (senha.length < 8) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." }, 400);
    if (!PAPEIS.includes(papel)) return json({ erro: "Escolha o tipo de acesso." }, 400);
    const { data, error } = await adm.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
    if (error || !data.user) return json({ erro: /already|registered|exists/i.test(error?.message || "") ? "Já existe um usuário com esse e-mail." : "Não foi possível criar: " + (error?.message || "erro") }, 400);
    const { error: e2 } = await adm.from("perfis").insert({ user_id: data.user.id, nome, email, papel });
    if (e2) { await adm.auth.admin.deleteUser(data.user.id); return json({ erro: "Não foi possível criar o perfil." }, 500); }
    await log(quem, "Criou usuário", `${nome} (${email}) · ${papel}`);
    return json({ ok: true });
  }

  const alvo = String(b.user_id || "");
  const { data: p } = await adm.from("perfis").select("*").eq("user_id", alvo).maybeSingle();
  if (!p) return json({ erro: "Usuário não encontrado." }, 404);

  if (acao === "atualizar") {
    const patch: Record<string, unknown> = {};
    if (b.nome !== undefined) { if (nome.length < 2) return json({ erro: "Informe o nome." }, 400); patch.nome = nome; }
    if (b.papel !== undefined) { if (!PAPEIS.includes(papel)) return json({ erro: "Tipo de acesso inválido." }, 400); patch.papel = papel; }
    if (b.ativo !== undefined) patch.ativo = !!b.ativo;
    const tiraAdmin = p.papel === "admin" && p.ativo && ((patch.papel && patch.papel !== "admin") || patch.ativo === false);
    if (tiraAdmin && (count ?? 0) <= 1) return json({ erro: "Precisa existir pelo menos um administrador ativo." }, 400);
    const { error } = await adm.from("perfis").update(patch).eq("user_id", alvo);
    if (error) return json({ erro: "Não foi possível salvar." }, 500);
    await log(quem, "Alterou usuário", `${p.nome}: ${JSON.stringify(patch)}`);
    return json({ ok: true });
  }

  if (acao === "senha") {
    if (senha.length < 8) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." }, 400);
    const { error } = await adm.auth.admin.updateUserById(alvo, { password: senha });
    if (error) return json({ erro: "Não foi possível trocar a senha." }, 500);
    await log(quem, "Trocou a senha de usuário", p.nome);
    return json({ ok: true });
  }

  return json({ erro: "Ação desconhecida." }, 400);
});
