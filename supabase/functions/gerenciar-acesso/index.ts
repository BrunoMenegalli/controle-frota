import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const APP_URL = "https://brunomenegalli.github.io/controle-frota/";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Senha provisória legível (sem 0/O, 1/I/L), gerada no servidor.
function gerarSenha(): string {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  const c = Array.from(b, (x) => abc[x % abc.length]).join("");
  return c.slice(0, 5) + "-" + c.slice(5);
}
function slug(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20) || "usuario";
}

function tokenAleatorio(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256(t: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}
const CONVITE_HORAS = 72;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: { acao?: string; email?: string; nome?: string; role?: string; modo?: string; token?: string } = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: "invalid_json" }); }

  // Resgatar link de acesso: não exige login (é o próprio convite que autentica).
  if (body.acao === "resgatar") {
    const tk = String(body.token || "");
    if (tk.length < 20) return json({ ok: false, error: "convite_invalido" });
    const h = await sha256(tk);
    const { data: cv } = await admin.from("frota_convites").select("email,expira_em,usado_em").eq("token_hash", h).maybeSingle();
    if (!cv) return json({ ok: false, error: "convite_invalido" });
    if (cv.usado_em) return json({ ok: false, error: "convite_usado" });
    if (new Date(cv.expira_em).getTime() < Date.now()) return json({ ok: false, error: "convite_expirado" });
    const { data: mb } = await admin.from("frota_membros").select("ativo").ilike("email", cv.email).maybeSingle();
    if (!mb || mb.ativo !== true) return json({ ok: false, error: "acesso_bloqueado" });
    // marca como usado antes (evita dois aparelhos usarem o mesmo link ao mesmo tempo)
    const { data: upd } = await admin.from("frota_convites").update({ usado_em: new Date().toISOString() }).eq("token_hash", h).is("usado_em", null).select("email");
    if (!upd || !upd.length) return json({ ok: false, error: "convite_usado" });
    const { data: gl, error: glErr } = await admin.auth.admin.generateLink({ type: "magiclink", email: cv.email });
    if (glErr || !gl?.properties?.hashed_token) {
      await admin.from("frota_convites").update({ usado_em: null }).eq("token_hash", h);
      return json({ ok: false, error: glErr?.message || "falha_link" }, 500);
    }
    return json({ ok: true, token_hash: gl.properties.hashed_token, email: cv.email });
  }

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user?.email) return json({ ok: false, error: "not_authenticated" }, 401);

  const email = userData.user.email.toLowerCase();
  const { data: me } = await admin.from("frota_membros").select("email,role,ativo,nome").ilike("email", email).maybeSingle();
  if (!me || me.role !== "admin" || me.ativo !== true) return json({ ok: false, error: "not_admin" }, 403);

  const acao = body.acao;
  let alvo = String(body.email || "").trim().toLowerCase();

  async function acharUsuario(e: string) {
    for (let page = 1; page <= 10; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      const lista = data?.users || [];
      const u = lista.find((x) => (x.email || "").toLowerCase() === e);
      if (u) return u;
      if (lista.length < 200) break;
    }
    return null;
  }

  async function criarConvite(alvoEmail: string) {
    const tk = tokenAleatorio();
    const expira = new Date(Date.now() + CONVITE_HORAS * 3600 * 1000).toISOString();
    // um link novo cancela os anteriores ainda não usados
    await admin.from("frota_convites").delete().ilike("email", alvoEmail).is("usado_em", null);
    const { error } = await admin.from("frota_convites").insert({ token_hash: await sha256(tk), email: alvoEmail, criado_por: email, expira_em: expira });
    if (error) throw new Error(error.message);
    return { link: `${APP_URL}#convite=${tk}`, expira };
  }

  if (acao === "listar") {
    const { data: membros, error } = await admin.from("frota_membros").select("email,nome,role,ativo").order("nome", { ascending: true });
    if (error) return json({ ok: false, error: error.message }, 500);
    const { data: devices } = await admin.from("frota_dispositivos").select("email,last_seen");
    const last: Record<string, string> = {};
    for (const d of devices || []) {
      const k = String(d.email || "").toLowerCase();
      if (!k) continue;
      if (!last[k] || d.last_seen > last[k]) last[k] = d.last_seen;
    }
    return json({ ok: true, membros: (membros || []).map((m) => ({ ...m, last_seen: last[String(m.email).toLowerCase()] || null })) });
  }

  if (acao === "liberar") {
    const nome = String(body.nome || "").trim();
    const modo = body.modo === "convite" ? "convite" : body.modo === "link" ? "link" : "senha";
    // Sem e-mail: cria um apelido do e-mail do administrador (ex.: bruno+nilson@...), só serve de login.
    if (!alvo && modo !== "convite") {
      if (!nome) return json({ ok: false, error: "nome_obrigatorio" });
      const [local, dom] = email.split("@");
      alvo = `${local.split("+")[0]}+${slug(nome)}@${dom}`;
    }
    if (!alvo || !alvo.includes("@")) return json({ ok: false, error: "email_invalido" });
    // Pela tela só se libera membro ou assistente; administrador só direto no banco.
    const role = body.role === "assistente" ? "assistente" : "membro";
    const found = await acharUsuario(alvo);
    let convite = false;
    let senha: string | null = null;
    if (!found) {
      if (modo === "convite") {
        const { error: invErr } = await admin.auth.admin.inviteUserByEmail(alvo, { data: { nome: nome || alvo }, redirectTo: APP_URL });
        if (invErr) return json({ ok: false, error: invErr.message });
        convite = true;
      } else {
        const provisoria = gerarSenha() + gerarSenha();
        const { error: crErr } = await admin.auth.admin.createUser({
          email: alvo, password: provisoria, email_confirm: true,
          user_metadata: { nome: nome || alvo, trocar_senha: true },
        });
        if (crErr) return json({ ok: false, error: crErr.message });
        if (modo === "senha") senha = provisoria;
      }
    }
    const { data: atual } = await admin.from("frota_membros").select("role").ilike("email", alvo).maybeSingle();
    const papel = atual?.role === "admin" ? "admin" : role; // nunca rebaixa um administrador por aqui
    const { error: upErr } = await admin.from("frota_membros").upsert({ email: alvo, nome: nome || alvo, role: papel, ativo: true });
    if (upErr) return json({ ok: false, error: upErr.message }, 500);
    if (found) await admin.auth.admin.updateUserById(found.id, { ban_duration: "none" });
    let link: string | null = null, expira: string | null = null;
    if (modo === "link") {
      if (found) await admin.auth.admin.updateUserById(found.id, { user_metadata: { ...(found.user_metadata || {}), trocar_senha: true } });
      try { ({ link, expira } = await criarConvite(alvo)); } catch (e) { return json({ ok: false, error: String(e) }, 500); }
    }
    return json({ ok: true, convite, senha, link, expira, email: alvo, existia: !!found });
  }

  if (acao === "link_acesso") {
    if (!alvo) return json({ ok: false, error: "email_invalido" });
    const { data: alvoRow } = await admin.from("frota_membros").select("email,role,ativo").ilike("email", alvo).maybeSingle();
    if (!alvoRow) return json({ ok: false, error: "nao_encontrado" });
    if (alvoRow.role === "admin") return json({ ok: false, error: "admin_protegido" });
    if (alvoRow.ativo !== true) return json({ ok: false, error: "acesso_bloqueado" });
    const user = await acharUsuario(alvo);
    if (!user) return json({ ok: false, error: "nao_encontrado" });
    await admin.auth.admin.updateUserById(user.id, { user_metadata: { ...(user.user_metadata || {}), trocar_senha: true } });
    try { const r = await criarConvite(alvo); return json({ ok: true, email: alvo, ...r }); }
    catch (e) { return json({ ok: false, error: String(e) }, 500); }
  }

  if (acao === "senha_provisoria") {
    if (!alvo) return json({ ok: false, error: "email_invalido" });
    const { data: alvoRow } = await admin.from("frota_membros").select("email,role,ativo").ilike("email", alvo).maybeSingle();
    if (!alvoRow) return json({ ok: false, error: "nao_encontrado" });
    // Senha de administrador não se troca por aqui (nem a sua): use "Alterar senha".
    if (alvoRow.role === "admin") return json({ ok: false, error: "admin_protegido" });
    const user = await acharUsuario(alvo);
    if (!user) return json({ ok: false, error: "nao_encontrado" });
    const senha = gerarSenha();
    const { error: upErr } = await admin.auth.admin.updateUserById(user.id, {
      password: senha,
      user_metadata: { ...(user.user_metadata || {}), trocar_senha: true },
    });
    if (upErr) return json({ ok: false, error: upErr.message }, 500);
    try { await admin.auth.admin.signOut(user.id, "global"); } catch (_) { /* ok */ }
    return json({ ok: true, senha, email: alvo });
  }

  if (acao === "bloquear" || acao === "desbloquear") {
    if (!alvo) return json({ ok: false, error: "email_invalido" });
    const { data: alvoRow } = await admin.from("frota_membros").select("email,role,ativo").ilike("email", alvo).maybeSingle();
    if (!alvoRow) return json({ ok: false, error: "nao_encontrado" });
    if (acao === "bloquear" && alvoRow.role === "admin") {
      const { data: admins } = await admin.from("frota_membros").select("email").eq("role", "admin").eq("ativo", true);
      if ((admins || []).length <= 1) return json({ ok: false, error: "ultimo_admin" });
    }
    const ativo = acao === "desbloquear";
    const { error: upErr } = await admin.from("frota_membros").update({ ativo }).ilike("email", alvo);
    if (upErr) return json({ ok: false, error: upErr.message }, 500);
    const user = await acharUsuario(alvo);
    if (user) {
      if (acao === "bloquear") {
        await admin.auth.admin.updateUserById(user.id, { ban_duration: "876000h" });
        try { await admin.auth.admin.signOut(user.id, "global"); } catch (_) { /* older API */ }
      } else {
        await admin.auth.admin.updateUserById(user.id, { ban_duration: "none" });
      }
    }
    return json({ ok: true, ativo });
  }

  return json({ ok: false, error: "acao_invalida" });
});
