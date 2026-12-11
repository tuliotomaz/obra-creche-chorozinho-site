/* (Obra Creche Chorozinho) Liga o robô do Telegram ao site e mostra um diagnóstico.
   Uso (uma vez, no navegador):  https://SEU-SITE/.netlify/functions/telegram-setup?codigo=<TELEGRAM_SECRET>
   Sem alterar nada:             ...&info=1                                                                  */

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj, null, 2), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

export default async (request) => {
  const url = new URL(request.url);
  const secret = process.env.TELEGRAM_SECRET || '';
  if (!secret || url.searchParams.get('codigo') !== secret) return json({ erro: 'Código inválido.' }, 403);

  const token = process.env.TELEGRAM_BOT_TOKEN || '';
  const skey = process.env.SUPABASE_SERVICE_KEY || '';
  const supa = process.env.SUPABASE_URL || 'https://ivahlwvrwjrvvbwquykp.supabase.co';
  const out = {
    variaveis: {
      TELEGRAM_BOT_TOKEN: !!token,
      TELEGRAM_SECRET: true,
      SUPABASE_SERVICE_KEY: !!skey,
      ANTHROPIC_API_KEY: !!process.env.ANTHROPIC_API_KEY
    }
  };
  if (!token) return json({ ...out, erro: 'Falta a variável TELEGRAM_BOT_TOKEN no Netlify.' }, 400);

  const alvo = `${url.origin}/.netlify/functions/telegram-background`;
  const api = (m, body) =>
    fetch(`https://api.telegram.org/bot${token}/${m}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json());

  out.bot = (await api('getMe')).result || 'token inválido?';
  if (!url.searchParams.get('info')) {
    out.setWebhook = await api('setWebhook', {
      url: alvo, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true
    });
  }
  const wh = (await api('getWebhookInfo')).result || {};
  out.webhook = { url: wh.url, pendentes: wh.pending_update_count, ultimo_erro: wh.last_error_message || null };

  if (skey) {
    const h = { apikey: skey, 'Accept-Profile': 'creche' }; // Creche = área "creche" do projeto de Chorozinho
    if (skey.startsWith('eyJ')) h.Authorization = 'Bearer ' + skey;
    const r = await fetch(`${supa}/rest/v1/telegram_chats?select=chat_id`, { headers: h });
    const t = await r.text();
    out.banco = r.ok ? `ok (${(JSON.parse(t) || []).length} chat(s) ativado(s))` : `erro ${r.status}: ${t.slice(0, 200)}`;
  } else {
    out.banco = 'sem SUPABASE_SERVICE_KEY';
  }
  return json(out);
};
