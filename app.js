import { firebaseConfig, ADMIN_EMAIL, GA_ID } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where,
  getDocs, serverTimestamp, increment, writeBatch, limit
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);

/* ---------- utilidades ---------- */
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CATS = ['Automação', 'Planilhas', 'Sites e apps', 'Documentos', 'Estudo', 'Outros'];
const IAS = ['Claude', 'ChatGPT', 'Gemini', 'Copilot', 'Outra'];
const SUG = ['Sugestão', 'Melhoria', 'Crítica', 'Problema'];
const fmtDate = (ts) => {
  const d = ts?.toDate ? ts.toDate() : null;
  return d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '') : 'agora';
};
const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta);
    ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const slug = (s) => (s || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/* ---------- logo recursiva ---------- */
const SQ = 'M10 0H30A10 10 0 0 1 40 10V30A10 10 0 0 1 30 40H10A10 10 0 0 1 0 30V10A10 10 0 0 1 10 0Z';
function layer(n, depth) {
  const bg = n % 2 ? '#F2B84B' : '#17181A';
  const fg = n % 2 ? '#17181A' : '#F5F4EF';
  let s = `<path d="${SQ}" fill="${bg}"/>`
    + `<rect x="7" y="20" width="26" height="3.5" rx="1.75" fill="${fg}"/>`
    + `<rect x="10.5" y="22" width="3" height="10" rx="1.5" fill="${fg}"/>`
    + `<rect x="26.5" y="22" width="3" height="10" rx="1.5" fill="${fg}"/>`;
  if (n < depth) s += `<g transform="translate(14 8) scale(0.3)">${layer(n + 1, depth)}</g>`;
  return s;
}
const logo = (px, depth = 4) => `<svg width="${px}" height="${px}" viewBox="0 0 40 40" aria-hidden="true">${layer(0, depth)}</svg>`;
const logoAnim = (px) => `<svg width="${px}" height="${px}" viewBox="0 0 40 40" role="img" aria-label="Carregando"><defs><clipPath id="sqc"><path d="${SQ}"/></clipPath></defs><g clip-path="url(#sqc)"><g class="dz">${layer(0, 10)}</g></g></svg>`;
const boot = document.getElementById('boot'); if (boot) boot.innerHTML = logoAnim(120);

/* ---------- prompt de exportação ---------- */
const PROMPT = `Quero publicar o projeto desta conversa para que outras pessoas consigam replicar na IA delas. Escreva um relato completo em Markdown.

CABEÇALHO (obrigatório, no topo do arquivo, exatamente neste formato)
---
titulo: (nome curto e claro do projeto, até 80 caracteres)
o_que_faz: (uma frase dizendo o que o projeto faz, até 200 caracteres)
para_que_serve: (2 a 4 frases: que problema resolve e quem pode aproveitar)
ia: (Claude, ChatGPT, Gemini, Copilot ou Outra)
categoria: (Automação, Planilhas, Sites e apps, Documentos, Estudo ou Outros)
---

PRIVACIDADE (obrigatório)
- Troque todo dado real por dado fictício plausível: nomes de pessoas, locais, instituições, números de série, valores, links, IDs de arquivos e de planilhas.
- Omita por completo CPF, e-mails, telefones, senhas, chaves de API e qualquer conteúdo que não possa ser divulgado.
- Compartilhe o método, nunca os dados.

ESTRUTURA
1. Título e resumo em uma frase
2. Problema que resolve e para quem serve
3. Ferramentas e serviços usados (gratuitos ou pagos)
4. Passo a passo do que foi feito, na ordem
5. O que deu errado e como foi corrigido
6. O que funciona hoje e limitações
7. Prompts-chave usados (já com dados fictícios)
8. Como replicar: roteiro direto para a próxima pessoa
9. Lacunas: o que você não consegue ver nesta conversa e o autor deve completar

O cabeçalho também deve seguir as regras de privacidade.

Entregue como arquivo .md para download. Se não puder gerar arquivo, entregue o texto inteiro num único bloco de código.`;

/* ---------- cabeçalho do relato ---------- */
const FM = /^\s*---\s*\n([\s\S]*?)\n---\s*(\n|$)/;
function parseHeader(md) {
  const m = (md || '').match(FM);
  if (!m) return null;
  const o = {};
  m[1].split('\n').forEach((l) => { const i = l.indexOf(':'); if (i > 0) o[l.slice(0, i).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] = l.slice(i + 1).trim(); });
  return o;
}
const stripHeader = (md) => (md || '').replace(FM, '');
const pick = (v, list) => list.find((x) => x.toLowerCase() === (v || '').trim().toLowerCase());

/* ---------- varredura de dados sensíveis ---------- */
function scan(text) {
  const found = [];
  const add = (label, m) => { if (m && m.length) found.push(`${label}: ${[...new Set(m)].slice(0, 3).join(', ')}`); };
  add('E-mail', (text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []).filter((e) => !/@(exemplo|example|ficticio|email)\./i.test(e)));
  add('CPF', text.match(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g));
  add('Telefone', text.match(/\(?\b\d{2}\)?\s?9\d{4}-?\d{4}\b/g));
  add('Chave de API', text.match(/\b(AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|xox[bp]-[A-Za-z0-9-]{20,})\b/g));
  add('Link de arquivo do Google', text.match(/https:\/\/(docs|drive)\.google\.com\/[^\s)]*\/d\/[A-Za-z0-9_-]{20,}/g));
  add('Link de Apps Script', text.match(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}/g));
  return found;
}

/* ---------- estado ---------- */
const S = {
  user: null, profile: null, isAdmin: false,
  projects: null, cat: 'Todos', q: '',
  stats: { members: 0, visits: 0 },
};

/* ---------- autenticação ---------- */
onAuthStateChanged(auth, async (u) => {
  S.user = u; S.profile = null; S.projects = null;
  S.isAdmin = !!u && u.email === ADMIN_EMAIL && u.emailVerified;
  if (u) {
    try {
      const snap = await getDoc(doc(db, 'users', u.uid));
      S.profile = snap.exists() ? snap.data() : null;
      if (!S.profile && S.isAdmin) {
        S.profile = { name: u.displayName || 'Administrador', how: 'Administrador', email: u.email, status: 'approved', photo: u.photoURL || '', createdAt: serverTimestamp() };
        await setDoc(doc(db, 'users', u.uid), S.profile);
        await setDoc(doc(db, 'stats', 'global'), { members: increment(1) }, { merge: true });
      }
    } catch (e) { console.error(e); }
    if (S.profile?.status === 'approved') countVisit();
  }
  route();
});

async function countVisit() {
  if (sessionStorage.getItem('bv')) return;
  sessionStorage.setItem('bv', '1');
  const d = new Date();
  const id = `visits_${d.getFullYear()}_${String(d.getMonth() + 1).padStart(2, '0')}`;
  const ref = doc(db, 'stats', id);
  try { await updateDoc(ref, { n: increment(1) }); }
  catch (e) { try { await setDoc(ref, { n: 1 }); } catch (e2) { console.warn(e2); } }
}

/* ---------- Analytics (só após consentimento) ---------- */
function loadGA() {
  if (!GA_ID || window.gtag) return;
  const s = document.createElement('script');
  s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date()); window.gtag('config', GA_ID);
}
function cookieBar() {
  const c = localStorage.getItem('bcookie');
  if (c === 'sim') { loadGA(); return ''; }
  if (c === 'nao' || !GA_ID) return '';
  return `<div class="cookie" id="cookie"><span style="flex:1 1 260px">Usamos cookies apenas para contar acessos (Google Analytics).</span>
  <button class="btn" data-ck="nao" style="min-height:40px">Recusar</button><button class="btn pri" data-ck="sim" style="min-height:40px">Aceitar</button></div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ck]');
  if (!b) return;
  localStorage.setItem('bcookie', b.dataset.ck);
  document.getElementById('cookie')?.remove();
  if (b.dataset.ck === 'sim') loadGA();
});

/* ---------- roteamento ---------- */
window.addEventListener('hashchange', route);
function route() {
  if (!S.user) return viewLogin();
  if (!S.profile) return viewCadastro();
  if (S.profile.status === 'pending') return viewPendente();
  if (S.profile.status !== 'approved') return viewRecusado();
  const h = location.hash.replace(/^#\/?/, '');
  const [r, id] = h.split('/');
  if (r === 'p' && id) return viewProjeto(id);
  if (r === 'compartilhar') return viewPublicar();
  if (r === 'sugestoes') return viewSugestoes();
  if (r === 'admin' && S.isAdmin) return viewAdmin();
  if (r === 'meus') return viewFeed(true);
  return viewFeed(false);
}
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

/* ---------- moldura interna ---------- */
function shell(inner) {
  const p = S.profile;
  $app.innerHTML = `
  <header style="background:#fff;border-bottom:1px solid #E3E1DA">
    <div class="row" style="max-width:1200px;margin:0 auto;padding:10px 24px;gap:16px">
      <a href="#/" class="nav" style="gap:10px;padding:0" aria-label="Início">${logo(32, 3)}<span style="font:700 20px 'Space Grotesk',sans-serif;color:#17181A;letter-spacing:-.5px">bancada</span></a>
      <label class="sr" for="busca">Buscar projetos</label>
      <input id="busca" class="inp" style="flex:1 1 220px;max-width:420px;min-height:44px;padding:8px 14px" placeholder="Buscar projetos, ferramentas, IAs..." value="${esc(S.q)}">
      <nav class="row" style="gap:6px;margin-left:auto">
        <a class="nav" href="#/">Feed</a>
        <a class="nav" href="#/meus">Meus projetos</a>
        <a class="nav" href="#/sugestoes">Sugestões</a>
        ${S.isAdmin ? '<a class="nav" href="#/admin">Administração</a>' : ''}
        <a class="btn pri" href="#/compartilhar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Compartilhar projeto</a>
        <button class="avatar" id="sair" title="Sair (${esc(p.name)})" aria-label="Sair da conta">${S.user.photoURL ? `<img src="${esc(S.user.photoURL)}" alt="" referrerpolicy="no-referrer">` : esc(initials(p.name))}</button>
      </nav>
    </div>
  </header>
  <main class="wrap">${inner}</main>
  <footer style="border-top:1px solid #E3E1DA;background:#fff">
    <div class="row" style="max-width:1200px;margin:0 auto;padding:18px 24px;justify-content:space-between;gap:12px;font-size:13px;color:#5B5E66">
      <span id="rodape">bancada</span>
      <span class="row" style="gap:16px"><a href="#/sugestoes" style="font-size:13px">Sugestões e críticas</a><a href="privacidade.html" style="font-size:13px;color:#5B5E66">Privacidade</a></span>
    </div>
  </footer>${cookieBar()}`;
  document.getElementById('sair').onclick = async () => { if (confirm('Sair da conta?')) { await signOut(auth); location.hash = ''; } };
  const busca = document.getElementById('busca');
  busca.addEventListener('input', () => {
    S.q = busca.value;
    if (!/^#\/?(meus)?$/.test(location.hash || '#/')) { location.hash = '#/'; return; }
    renderCards();
  });
}

/* ---------- telas de acesso ---------- */
function viewLogin() {
  $app.innerHTML = `<div class="center"><div class="card stack" style="width:100%;max-width:440px;padding:40px 36px;gap:24px">
    <div class="row" style="gap:12px">${logo(44, 5)}<span style="font:700 28px 'Space Grotesk',sans-serif;letter-spacing:-.8px">bancada</span></div>
    <div class="stack" style="gap:8px"><h1 style="font-size:30px">Projetos feitos com IA, contados por quem fez.</h1>
    <p class="muted" style="margin:0">Veja o que outras pessoas construíram, leve o passo a passo para a sua IA e mostre o que você fez.</p></div>
    <button class="btn pri" id="entrar" style="width:100%;font-size:15px">Entrar com a conta Google</button>
    <p class="muted" style="margin:0;font-size:13px">Primeiro acesso? Depois do login você preenche um cadastro rápido e aguarda a aprovação.</p>
    <p id="erro" class="note err" hidden></p>
  </div></div>`;
  document.getElementById('entrar').onclick = async () => {
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (e) {
      if (e.code === 'auth/popup-closed-by-user') return;
      const el = document.getElementById('erro'); el.hidden = false;
      el.textContent = e.code === 'auth/popup-blocked' ? 'O navegador bloqueou a janela de login. Libere pop-ups para este site e tente de novo.' : 'Não foi possível entrar. Tente de novo.';
    }
  };
}
function viewCadastro() {
  $app.innerHTML = `<div class="center"><form class="card stack" id="f" style="width:100%;max-width:480px;padding:36px;gap:20px">
    <div class="stack" style="gap:6px"><span class="mono muted" style="font-size:12px;letter-spacing:1px">PRIMEIRO ACESSO</span><h2 style="font-size:24px">Complete seu cadastro</h2></div>
    <label class="lbl">Nome que vai aparecer nos projetos<input class="inp" name="name" required maxlength="60" value="${esc(S.user.displayName || '')}"></label>
    <label class="lbl">Como conheceu a bancada ou quem indicou<input class="inp" name="how" required maxlength="200" placeholder="Ajuda o administrador a aprovar seu acesso"></label>
    <button class="btn pri">Enviar cadastro</button>
    <button type="button" class="nav" id="out" style="align-self:center">Usar outra conta</button>
  </form></div>`;
  document.getElementById('out').onclick = () => signOut(auth);
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = { name: fd.get('name').trim(), how: fd.get('how').trim(), email: S.user.email, status: 'pending', photo: S.user.photoURL || '', createdAt: serverTimestamp() };
    try { await setDoc(doc(db, 'users', S.user.uid), data); S.profile = data; route(); }
    catch (err) { console.error(err); toast('Não foi possível enviar. Tente de novo.'); }
  };
}
function viewPendente() {
  $app.innerHTML = `<div class="center"><div class="card stack" style="width:100%;max-width:480px;padding:36px;gap:16px">
    <div class="row" style="gap:12px">${logo(36, 4)}<span style="font:700 22px 'Space Grotesk',sans-serif">bancada</span></div>
    <div class="note warn"><strong>Cadastro enviado.</strong> Você recebe acesso assim que o administrador aprovar. Volte mais tarde e entre de novo.</div>
    <button class="btn" id="out">Sair</button></div></div>`;
  document.getElementById('out').onclick = () => signOut(auth);
}
function viewRecusado() {
  $app.innerHTML = `<div class="center"><div class="card stack" style="width:100%;max-width:480px;padding:36px;gap:16px">
    <div class="note err">Seu cadastro não foi aprovado.</div><button class="btn" id="out">Sair</button></div></div>`;
  document.getElementById('out').onclick = () => signOut(auth);
}

/* ---------- feed ---------- */
async function loadProjects(force) {
  if (S.projects && !force) return;
  const qs = await getDocs(query(collection(db, 'projects'), where('hidden', '==', false), limit(1000)));
  S.projects = qs.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 9e12) - (a.createdAt?.seconds || 9e12));
}
async function loadStats() {
  try {
    const g = await getDoc(doc(db, 'stats', 'global'));
    S.stats.members = g.exists() ? (g.data().members || 0) : 0;
    const d = new Date();
    const v = await getDoc(doc(db, 'stats', `visits_${d.getFullYear()}_${String(d.getMonth() + 1).padStart(2, '0')}`));
    S.stats.visits = v.exists() ? v.data().n : 0;
  } catch (e) { console.warn(e); }
}
let MINE = false;
async function viewFeed(mine) {
  MINE = mine;
  shell(`<div class="stack" style="gap:24px">
    <div class="stack" style="gap:6px"><h1>${mine ? 'Meus projetos' : 'O que estão construindo'}</h1>
    <p class="muted" style="margin:0">${mine ? 'Projetos que você compartilhou.' : 'Cada projeto traz o relato completo: o que foi feito, o que deu errado e como replicar na sua IA.'}</p></div>
    ${mine ? '' : '<div id="stats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px"></div>'}
    <div class="row" style="gap:8px" id="cats"></div>
    <div class="grid" id="cards"><p class="muted">Carregando projetos...</p></div>
  </div>`);
  try { await Promise.all([loadProjects(), loadStats()]); }
  catch (e) { console.error(e); document.getElementById('cards').innerHTML = '<p class="note err">Não foi possível carregar os projetos.</p>'; return; }
  const cats = document.getElementById('cats');
  if (!cats) return;
  const busca = document.getElementById('busca');
  if (S.q && busca) { busca.focus(); busca.setSelectionRange(S.q.length, S.q.length); }
  cats.innerHTML = ['Todos', ...CATS].map((c) => `<button class="chip${c === S.cat ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  cats.onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; S.cat = b.dataset.cat; cats.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b)); renderCards(); };
  const st = document.getElementById('stats');
  const week = S.projects.filter((p) => p.createdAt?.seconds > Date.now() / 1000 - 7 * 86400).length;
  if (st) st.innerHTML = [[S.projects.length, 'projetos publicados'], [S.stats.members, 'membros'], [S.stats.visits.toLocaleString('pt-BR'), 'acessos este mês'], [week, 'publicados esta semana']]
    .map(([n, l]) => `<div class="card stat"><b>${n}</b><span class="muted" style="font-size:13px">${l}</span></div>`).join('');
  const rod = document.getElementById('rodape');
  if (rod) rod.textContent = `bancada · ${S.projects.length} projetos · ${S.stats.visits.toLocaleString('pt-BR')} acessos este mês`;
  renderCards();
}
function renderCards() {
  const el = document.getElementById('cards');
  if (!el || !S.projects) return;
  const q = S.q.trim().toLowerCase();
  const list = S.projects.filter((p) =>
    (!MINE || p.authorUid === S.user.uid)
    && (S.cat === 'Todos' || p.cat === S.cat)
    && (!q || [p.title, p.summary, p.purpose, p.ia, p.cat, p.authorName].join(' ').toLowerCase().includes(q)));
  if (!list.length) {
    el.innerHTML = `<div class="card stack" style="padding:28px;gap:12px;grid-column:1/-1;align-items:flex-start">
      <strong>${S.projects.length ? 'Nenhum projeto encontrado.' : 'Nenhum projeto publicado ainda.'}</strong>
      <span class="muted">${S.projects.length ? 'Tente outra busca ou categoria.' : 'Seja o primeiro a compartilhar o que construiu.'}</span>
      <a class="btn pri" href="#/compartilhar">Compartilhar projeto</a></div>`;
    return;
  }
  el.innerHTML = list.map((p) => `<a class="card pcard" href="#/p/${esc(p.id)}">
    <span class="row" style="gap:8px"><span class="tag">${esc(p.cat)}</span><span class="tag ia">${esc(p.ia)}</span></span>
    <span style="font:600 19px/1.25 'Space Grotesk',sans-serif">${esc(p.title)}</span>
    <span class="muted" style="font-size:14px">${esc(p.summary)}</span>
    <span class="row muted" style="justify-content:space-between;font-size:13px;border-top:1px solid #EEECE6;padding-top:12px;margin-top:auto"><span>${esc(p.authorName)} · ${fmtDate(p.createdAt)}</span><span>${p.util || 0} acharam útil</span></span>
  </a>`).join('');
}

/* ---------- projeto ---------- */
async function viewProjeto(id) {
  shell('<p class="muted">Carregando...</p>');
  let p;
  try { const s = await getDoc(doc(db, 'projects', id)); if (!s.exists()) throw 0; p = { id: s.id, ...s.data() }; }
  catch (e) { shell('<div class="stack" style="gap:12px;align-items:flex-start"><p class="note err">Projeto não encontrado.</p><a class="btn" href="#/">Voltar ao feed</a></div>'); return; }
  let liked = false;
  try { liked = (await getDoc(doc(db, 'projects', id, 'util', S.user.uid))).exists(); } catch (e) {}
  const mine = p.authorUid === S.user.uid;
  const html = DOMPurify.sanitize(marked.parse(stripHeader(p.md)), { FORBID_TAGS: ['style', 'form', 'input'], FORBID_ATTR: ['style'] });
  shell(`<div class="row" style="gap:24px;align-items:flex-start">
    <article class="stack" style="flex:999 1 560px;min-width:0;gap:20px">
      <a href="#/" class="nav" style="padding:0;color:#2B59C3">← Voltar ao feed</a>
      <span class="row" style="gap:8px"><span class="tag">${esc(p.cat)}</span><span class="tag ia">${esc(p.ia)}</span>${p.hidden ? '<span class="tag" style="background:#FBE9E5;color:#8A2D1C">Oculto</span>' : ''}</span>
      <h1 style="font-size:34px">${esc(p.title)}</h1>
      <p style="margin:0;font-size:17px;color:#3A3C42">${esc(p.summary)}</p>
      ${p.purpose ? `<div class="card" style="padding:20px 24px"><span class="mono muted" style="font-size:12px;letter-spacing:1px">PARA QUE SERVE</span><p style="margin:6px 0 0;white-space:pre-line">${esc(p.purpose)}</p></div>` : ''}
      <div class="card stack" style="padding:28px 32px;gap:8px">
        <span class="mono muted" style="font-size:12px;letter-spacing:1px">RELATO DO PROJETO · ${esc(slug(p.title))}.md</span>
        <div class="md">${html}</div>
      </div>
    </article>
    <aside class="stack" style="flex:1 1 280px;gap:12px;position:sticky;top:16px">
      <div class="card stack" style="padding:20px;gap:12px">
        <span class="muted" style="font-size:14px">Por <strong style="color:#17181A">${esc(p.authorName)}</strong> · ${fmtDate(p.createdAt)}</span>
        <button class="btn pri" id="cp">Copiar relato para minha IA</button>
        <button class="btn" id="dl">Baixar relato (.md)</button>
        ${p.drive ? `<a class="btn" href="${esc(p.drive)}" target="_blank" rel="noopener noreferrer">Abrir pasta de anexos</a>` : ''}
        <p class="muted" style="margin:0;font-size:13px">Cole o relato na sua IA e peça: "Quero replicar este projeto. Me guie passo a passo."</p>
      </div>
      <div class="card row" style="padding:16px 20px;justify-content:space-between;gap:8px">
        <button class="btn" id="ut" aria-pressed="${liked}">${liked ? 'Marcado como útil' : 'Achei útil'} · <span id="uc">${p.util || 0}</span></button>
        ${mine ? '' : '<button class="nav" id="rep" style="color:#8A2D1C">Denunciar</button>'}
      </div>
      ${mine || S.isAdmin ? `<div class="card stack" style="padding:16px 20px;gap:8px">
        ${S.isAdmin ? `<button class="btn" id="hide">${p.hidden ? 'Mostrar no feed' : 'Ocultar do feed'}</button>` : ''}
        <button class="btn danger" id="del">Excluir projeto</button></div>` : ''}
    </aside></div>`);
  document.getElementById('cp').onclick = async () => toast((await copy(p.md)) ? 'Relato copiado' : 'Não foi possível copiar');
  document.getElementById('dl').onclick = () => download(`${slug(p.title)}.md`, p.md);
  const ut = document.getElementById('ut');
  ut.onclick = async () => {
    ut.disabled = true;
    const b = writeBatch(db);
    const mark = doc(db, 'projects', id, 'util', S.user.uid);
    if (liked) { b.delete(mark); b.update(doc(db, 'projects', id), { util: increment(-1) }); }
    else { b.set(mark, { at: serverTimestamp() }); b.update(doc(db, 'projects', id), { util: increment(1) }); }
    try {
      await b.commit(); liked = !liked; p.util = (p.util || 0) + (liked ? 1 : -1);
      ut.innerHTML = `${liked ? 'Marcado como útil' : 'Achei útil'} · <span id="uc">${p.util}</span>`; ut.setAttribute('aria-pressed', liked);
      const c = S.projects?.find((x) => x.id === id); if (c) c.util = p.util;
    } catch (e) { console.error(e); toast('Não foi possível registrar'); }
    ut.disabled = false;
  };
  const rep = document.getElementById('rep');
  if (rep) rep.onclick = async () => {
    const reason = prompt('Qual o problema deste projeto? (ex.: mostra dados reais, conteúdo impróprio)');
    if (!reason || !reason.trim()) return;
    try { await addDoc(collection(db, 'reports'), { projectId: id, projectTitle: p.title, reason: reason.trim().slice(0, 500), uid: S.user.uid, name: S.profile.name, createdAt: serverTimestamp() }); toast('Denúncia enviada ao administrador'); }
    catch (e) { console.error(e); toast('Não foi possível enviar'); }
  };
  const hide = document.getElementById('hide');
  if (hide) hide.onclick = async () => {
    try { await updateDoc(doc(db, 'projects', id), { hidden: !p.hidden }); S.projects = null; toast(p.hidden ? 'Projeto visível no feed' : 'Projeto ocultado'); viewProjeto(id); }
    catch (e) { console.error(e); toast('Não foi possível alterar'); }
  };
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!confirm(`Excluir "${p.title}"? Isso não pode ser desfeito.`)) return;
    try { await deleteDoc(doc(db, 'projects', id)); S.projects = null; toast('Projeto excluído'); go('#/'); }
    catch (e) { console.error(e); toast('Não foi possível excluir'); }
  };
}

/* ---------- compartilhar ---------- */
function viewPublicar() {
  shell(`<div class="stack" style="max-width:820px;margin:0 auto;gap:24px">
    <div class="stack" style="gap:6px"><h1>Compartilhar projeto</h1>
    <p class="muted" style="margin:0">Dois passos: gere o relato na IA onde você fez o projeto e cole abaixo. O título, o resumo e o "para que serve" vêm preenchidos pela IA; é só conferir.</p></div>
    <section class="card stack" style="padding:24px;gap:14px">
      <div class="row" style="justify-content:space-between;gap:12px"><h2>1. Gere o relato na sua IA</h2><button class="btn pri" id="cpp">Copiar prompt</button></div>
      <p class="muted" style="margin:0;font-size:14px">Abra a conversa em que o projeto foi feito (Claude, ChatGPT, Gemini...), cole este prompt e baixe o arquivo .md que ela devolver. Se o projeto passou por várias conversas, rode na principal e complete as lacunas que ela apontar.</p>
      <pre class="prompt">${esc(PROMPT)}</pre>
    </section>
    <form class="card stack" id="f" style="padding:24px;gap:18px" novalidate>
      <h2>2. Dados do projeto</h2>
      <label class="lbl">Título<input class="inp" name="title" required maxlength="120" placeholder="Ex.: Painel de links da equipe"></label>
      <label class="lbl">O que faz, em uma frase<input class="inp" name="summary" required maxlength="200" placeholder="Aparece no card do feed"></label>
      <label class="lbl">Para que serve e para quem<textarea class="inp" name="purpose" rows="3" maxlength="2000" placeholder="Que problema resolve, quem pode aproveitar"></textarea></label>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px">
        <label class="lbl">IA usada<select class="inp" name="ia">${IAS.map((x) => `<option>${x}</option>`).join('')}</select></label>
        <label class="lbl">Categoria<select class="inp" name="cat">${CATS.map((x) => `<option>${x}</option>`).join('')}</select></label>
      </div>
      <div class="lbl">Relato (.md)
        <div class="row" style="gap:8px"><button type="button" class="chip on" data-tab="colar">Colar texto</button><button type="button" class="chip" data-tab="anexar">Anexar arquivo .md</button></div>
        <textarea class="inp mono" id="md" rows="10" style="font-size:13px" placeholder="Cole aqui o texto que a IA gerou"></textarea>
        <label class="drop" id="drop" hidden>Arraste o arquivo .md aqui ou <span style="color:#2B59C3;font-weight:600">escolha no computador</span><input type="file" id="file" accept=".md,.markdown,.txt,text/markdown,text/plain" class="sr"></label>
        <span class="hint" id="mdinfo"></span>
      </div>
      <label class="lbl">Pasta de anexos no Google Drive (opcional)<input class="inp" name="drive" maxlength="300" placeholder="https://drive.google.com/drive/folders/...">
        <span class="hint">Coloque PDFs, HTMLs e imagens numa pasta sua e compartilhe como "Qualquer pessoa com o link pode ver". Confira que nada nela tem dados reais.</span></label>
      <fieldset style="border:1px solid #F2D9A0;background:#FFF9EB;border-radius:10px;padding:16px 18px;margin:0;display:flex;flex-direction:column;gap:10px;font-size:14px">
        <legend style="font-weight:600;padding:0 6px">Antes de publicar, confirme</legend>
        <label class="row" style="gap:10px;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" class="ck" style="width:18px;height:18px;margin-top:2px;flex-shrink:0">Nomes, locais, números e links reais foram trocados por dados fictícios.</label>
        <label class="row" style="gap:10px;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" class="ck" style="width:18px;height:18px;margin-top:2px;flex-shrink:0">Não há CPF, e-mail, telefone, senha, chave de API ou documento interno.</label>
        <label class="row" style="gap:10px;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" class="ck" style="width:18px;height:18px;margin-top:2px;flex-shrink:0">Li o relato inteiro e a pasta de anexos também está limpa.</label>
      </fieldset>
      <div id="msg"></div>
      <div class="row" style="justify-content:flex-end;gap:10px"><a class="btn" href="#/">Cancelar</a><button class="btn pri" id="pub">Publicar na bancada</button></div>
    </form></div>`);
  document.getElementById('cpp').onclick = async (e) => { if (await copy(PROMPT)) { e.target.textContent = 'Prompt copiado'; } };
  const md = document.getElementById('md'), drop = document.getElementById('drop'), file = document.getElementById('file'), info = document.getElementById('mdinfo');
  const form = document.getElementById('f');
  const fill = () => {
    const h = parseHeader(md.value);
    if (!h) return false;
    const set = (name, v) => { const el = form.elements[name]; if (el && v && !el.value.trim()) el.value = v; };
    set('title', (h.titulo || '').slice(0, 120));
    set('summary', (h.o_que_faz || '').slice(0, 200));
    set('purpose', (h.para_que_serve || '').slice(0, 2000));
    const ia = pick(h.ia, IAS); if (ia) form.elements.ia.value = ia;
    const cat = pick(h.categoria, CATS); if (cat) form.elements.cat.value = cat;
    return true;
  };
  const showInfo = () => {
    const fence = md.value.trim().match(/^```[a-zA-Z]*\n([\s\S]*?)\n```$/);
    if (fence) md.value = fence[1];
    const ok = fill();
    info.textContent = md.value ? `${md.value.length.toLocaleString('pt-BR')} caracteres${ok ? ' · título, resumo, para que serve, IA e categoria preenchidos pelo cabeçalho (confira)' : ''}` : '';
  };
  md.addEventListener('input', showInfo);
  document.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
    const anexar = b.dataset.tab === 'anexar'; drop.hidden = !anexar; md.hidden = anexar;
  });
  const readFile = (f) => {
    if (!f) return;
    if (f.size > 550000) { toast('Arquivo grande demais (máx. 500 KB)'); return; }
    const r = new FileReader();
    r.onload = () => { md.value = r.result; showInfo(); info.textContent = `${f.name} carregado · ` + info.textContent; };
    r.readAsText(f, 'utf-8');
  };
  file.onchange = () => readFile(file.files[0]);
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.style.borderColor = '#2B59C3'; });
  drop.addEventListener('dragleave', () => { drop.style.borderColor = ''; });
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.style.borderColor = ''; readFile(e.dataTransfer.files[0]); });

  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const v = { title: fd.get('title').trim(), summary: fd.get('summary').trim(), purpose: fd.get('purpose').trim(), ia: fd.get('ia'), cat: fd.get('cat'), drive: fd.get('drive').trim(), md: md.value.trim() };
    const msg = document.getElementById('msg');
    const fail = (t) => { msg.innerHTML = `<p class="note err" style="margin:0">${t}</p>`; msg.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    if (!v.title || !v.summary) return fail('Preencha o título e a frase do que o projeto faz.');
    if (v.md.length < 50) return fail('Cole ou anexe o relato gerado pela IA.');
    if (v.md.length > 600000) return fail('O relato passou do limite de 600 mil caracteres.');
    if (v.drive && !/^https:\/\/drive\.google\.com\//.test(v.drive)) return fail('O link de anexos precisa ser de uma pasta do Google Drive.');
    if ([...document.querySelectorAll('.ck')].some((c) => !c.checked)) return fail('Confirme os três itens antes de publicar.');
    const found = scan([v.title, v.summary, v.purpose, v.md].join('\n'));
    if (found.length) return fail(`Encontramos possíveis dados reais no relato. Troque por dados fictícios e tente de novo:<br>${found.map(esc).join('<br>')}`);
    const btn = document.getElementById('pub'); btn.disabled = true; btn.textContent = 'Publicando...';
    try {
      const ref = await addDoc(collection(db, 'projects'), { ...v, authorUid: S.user.uid, authorName: S.profile.name, util: 0, hidden: false, createdAt: serverTimestamp() });
      S.projects = null; toast('Projeto publicado'); go(`#/p/${ref.id}`);
    } catch (err) { console.error(err); btn.disabled = false; btn.textContent = 'Publicar na bancada'; fail('Não foi possível publicar. Tente de novo.'); }
  };
}

/* ---------- sugestões ---------- */
function viewSugestoes() {
  let tipo = SUG[0];
  shell(`<div class="stack" style="max-width:720px;margin:0 auto;gap:24px">
    <div class="stack" style="gap:6px"><h1>Sugestões e críticas</h1><p class="muted" style="margin:0">Ideia de melhoria, algo que não funcionou ou uma crítica sincera: tudo ajuda a bancada a crescer.</p></div>
    <form class="card stack" id="f" style="padding:24px;gap:18px">
      <div class="lbl">Tipo<div class="row" style="gap:8px" id="tipos">${SUG.map((t, i) => `<button type="button" class="chip${i ? '' : ' on'}" data-t="${t}">${t}</button>`).join('')}</div></div>
      <label class="lbl">Sua mensagem<textarea class="inp" name="text" rows="5" required maxlength="3000" placeholder="Conte o que você pensou"></textarea></label>
      <label class="row" style="gap:10px;font-size:14px"><input type="checkbox" name="anon" style="width:18px;height:18px">Enviar sem mostrar meu nome</label>
      <div class="row" style="justify-content:flex-end"><button class="btn pri">Enviar</button></div>
    </form></div>`);
  const tipos = document.getElementById('tipos');
  tipos.onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; tipo = b.dataset.t; tipos.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b)); };
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target); const text = fd.get('text').trim(); if (!text) return;
    const anon = !!fd.get('anon');
    try {
      await addDoc(collection(db, 'suggestions'), { tipo, text, anon, uid: S.user.uid, name: anon ? 'Anônimo' : S.profile.name, createdAt: serverTimestamp() });
      e.target.outerHTML = `<div class="card stack" style="padding:24px;gap:14px;align-items:flex-start"><div class="note info" style="align-self:stretch"><strong>Recebido, obrigado.</strong> O administrador lê todas as mensagens.</div><button class="btn" onclick="location.reload()">Enviar outra</button></div>`;
    } catch (err) { console.error(err); toast('Não foi possível enviar'); }
  };
}

/* ---------- administração ---------- */
async function viewAdmin() {
  shell('<p class="muted">Carregando...</p>');
  let pend = [], reps = [], sugs = [];
  try {
    const [a, b, c] = await Promise.all([
      getDocs(query(collection(db, 'users'), where('status', '==', 'pending'))),
      getDocs(collection(db, 'reports')),
      getDocs(collection(db, 'suggestions')),
    ]);
    pend = a.docs.map((d) => ({ id: d.id, ...d.data() }));
    reps = b.docs.map((d) => ({ id: d.id, ...d.data() }));
    sugs = c.docs.map((d) => ({ id: d.id, ...d.data() })).sort((x, y) => (y.createdAt?.seconds || 0) - (x.createdAt?.seconds || 0));
  } catch (e) { console.error(e); shell('<p class="note err">Não foi possível carregar a administração.</p>'); return; }
  const line = 'border-top:1px solid #EEECE6;padding-top:14px';
  shell(`<div class="stack" style="gap:24px;max-width:900px">
    <h1>Administração</h1>
    <section class="card stack" style="padding:24px;gap:14px"><h2>Cadastros aguardando aprovação (${pend.length})</h2>
      ${pend.length ? pend.map((u) => `<div class="row" style="justify-content:space-between;gap:12px;${line}">
        <div class="stack" style="gap:2px"><strong>${esc(u.name)}</strong><span class="muted" style="font-size:13px">${esc(u.email)} · "${esc(u.how)}"</span></div>
        <div class="row" style="gap:8px"><button class="btn" data-u="${esc(u.id)}" data-s="rejected">Recusar</button><button class="btn pri" data-u="${esc(u.id)}" data-s="approved">Aprovar</button></div></div>`).join('') : '<p class="muted" style="margin:0">Nenhum cadastro pendente.</p>'}
    </section>
    <section class="card stack" style="padding:24px;gap:14px"><h2>Denúncias (${reps.length})</h2>
      ${reps.length ? reps.map((r) => `<div class="row" style="justify-content:space-between;gap:12px;${line}">
        <div class="stack" style="gap:2px"><a href="#/p/${esc(r.projectId)}"><strong>${esc(r.projectTitle)}</strong></a><span class="muted" style="font-size:13px">Motivo: ${esc(r.reason)} · por ${esc(r.name)}</span></div>
        <div class="row" style="gap:8px"><button class="btn" data-r="${esc(r.id)}">Arquivar</button><button class="btn danger" data-hide="${esc(r.projectId)}" data-r2="${esc(r.id)}">Ocultar projeto</button></div></div>`).join('') : '<p class="muted" style="margin:0">Nenhuma denúncia.</p>'}
    </section>
    <section class="card stack" style="padding:24px;gap:14px"><h2>Sugestões recebidas (${sugs.length})</h2>
      ${sugs.length ? sugs.map((s) => `<div class="stack" style="gap:4px;${line}">
        <span class="row" style="gap:8px;justify-content:space-between"><span class="row" style="gap:8px"><span class="tag ia">${esc(s.tipo)}</span><span class="muted" style="font-size:13px">${esc(s.name)} · ${fmtDate(s.createdAt)}</span></span><button class="nav" data-s2="${esc(s.id)}" style="font-size:13px;min-height:32px">Arquivar</button></span>
        <span style="white-space:pre-line">${esc(s.text)}</span></div>`).join('') : '<p class="muted" style="margin:0">Nenhuma sugestão ainda.</p>'}
    </section></div>`);
  $app.querySelector('main').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.u) {
        await updateDoc(doc(db, 'users', b.dataset.u), { status: b.dataset.s });
        if (b.dataset.s === 'approved') await setDoc(doc(db, 'stats', 'global'), { members: increment(1) }, { merge: true });
        toast(b.dataset.s === 'approved' ? 'Cadastro aprovado' : 'Cadastro recusado');
      } else if (b.dataset.r) {
        await deleteDoc(doc(db, 'reports', b.dataset.r)); toast('Denúncia arquivada');
      } else if (b.dataset.hide) {
        await updateDoc(doc(db, 'projects', b.dataset.hide), { hidden: true });
        await deleteDoc(doc(db, 'reports', b.dataset.r2)); S.projects = null; toast('Projeto ocultado');
      } else if (b.dataset.s2) {
        await deleteDoc(doc(db, 'suggestions', b.dataset.s2)); toast('Sugestão arquivada');
      } else { b.disabled = false; return; }
      viewAdmin();
    } catch (err) { console.error(err); toast('Não foi possível concluir'); b.disabled = false; }
  };
}
