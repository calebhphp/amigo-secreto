(() => {
'use strict';

const CFG = window.AMIGO_CONFIG;
const SORTEIO = window.SORTEIO;
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), nav = $('#nav'), folha = $('#folha'), avisoEl = $('#aviso');

const TAMANHOS = ['PP', 'P', 'M', 'G', 'GG', 'XGG'];
const CORES = [
  ['Preto', '#1d1b1a'], ['Branco', '#fbf8f1'], ['Cinza', '#8d8a84'], ['Bege', '#d8c3a0'],
  ['Marrom', '#6b4630'], ['Vermelho', '#b83322'], ['Laranja', '#d9772b'], ['Amarelo', '#e0b23a'],
  ['Verde', '#2f6b4a'], ['Azul', '#2c5c8f'], ['Roxo', '#6a4a86'], ['Rosa', '#d98a9c'],
];
const SELOS = ['#b83322', '#1f4d3a', '#2c5c8f', '#c98a1b', '#6a4a86', '#a2523a', '#3d6f73', '#33302c'];
const CAMPOS = [
  ['artista', 'Artista ou banda que mais ouve'],
  ['telas', 'Série, filme ou livro do coração'],
  ['hobbies', 'O que faz no tempo livre'],
  ['comida', 'Doce ou comida que nunca recusa'],
  ['cheiros', 'Cheiros e perfumes que gosta'],
  ['naoquero', 'Não me dê (já tenho, não uso, alergia)'],
];

let chave, eu, token, alvo, estado, aba = 'amigo';

// ---------- utilidades ----------
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

let avisoT;
function aviso(texto) {
  avisoEl.textContent = texto;
  avisoEl.classList.add('visivel');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => avisoEl.classList.remove('visivel'), 2600);
}

async function abrirSorteio(k) {
  const [iv, ct] = SORTEIO[k.split('-')[0]].split('.').map(b64);
  const key = await crypto.subtle.importKey('raw', await sha('sorteio:' + k), 'AES-GCM', false, ['decrypt']);
  return +new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
}

// ---------- dados ----------
function demo(fn, a) {
  const d = JSON.parse(localStorage.getItem('as.demo') || 'null') ||
    { evento: {}, perfis: Array.from({ length: 8 }, (_, i) => ({ slot: i + 1, dados: {} })), recados: [] };
  if (fn === 'amigo_estado') return d;
  if (fn === 'amigo_salvar_perfil') d.perfis[a.p_slot - 1].dados = a.p_dados;
  if (fn === 'amigo_salvar_evento') d.evento = a.p_dados;
  if (fn === 'amigo_perguntar') d.recados.push({ id: Date.now(), para: a.p_para, texto: a.p_texto, resposta: null });
  if (fn === 'amigo_responder') d.recados.find((r) => r.id === a.p_id).resposta = a.p_resposta;
  localStorage.setItem('as.demo', JSON.stringify(d));
  return null;
}

async function rpc(fn, args = {}) {
  if (!CFG.supabaseUrl) return demo(fn, args);
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: CFG.supabaseKey, Authorization: `Bearer ${CFG.supabaseKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Não deu pra falar com o servidor.');
  return r.status === 204 ? null : r.json();
}
const meu = (fn, args) => rpc(fn, { p_slot: eu, p_token: token, ...args });

async function carregar() {
  estado = await rpc('amigo_estado');
  estado.evento = estado.evento || {};
}
const perfil = (slot) => estado.perfis.find((p) => p.slot === slot).dados || {};

function completo(d) {
  const itens = [d.camiseta, d.calcado, d.cores?.length, d.artista, d.hobbies, d.comida, d.desejos?.length];
  return Math.round((itens.filter(Boolean).length / itens.length) * 100);
}

// ---------- pedaços de tela ----------
const selo = (d) => `<span class="selo" style="--selo:${e(d.selo || SELOS[0])}">${e((d.nome || '?').trim()[0].toUpperCase())}</span>`;

function ficha(slot) {
  const d = perfil(slot);
  const recados = estado.recados.filter((r) => r.para === slot);
  const medidas = [['Camiseta', d.camiseta], ['Calça', d.calca], ['Calçado', d.calcado]].filter((m) => m[1]);
  const gostos = CAMPOS.filter(([k]) => d[k]);
  const cores = CORES.filter(([n]) => d.cores?.includes(n));
  const vazio = !medidas.length && !gostos.length && !cores.length && !d.desejos?.length && !d.recado;

  return `<article class="etiqueta ficha">
    <header class="quem">${selo(d)}<div><h2>${e(d.nome)}</h2><p class="sub">perfil ${completo(d)}% preenchido</p></div></header>
    ${vazio ? '<p class="vazio">Ainda não contou nada. Uma pergunta anônima ajuda a destravar.</p>' : ''}
    ${d.recado ? `<blockquote>${e(d.recado)}</blockquote>` : ''}
    ${medidas.length ? `<dl class="medidas">${medidas.map(([t, v]) => `<div><dt>${t}</dt><dd>${e(v)}</dd></div>`).join('')}</dl>` : ''}
    ${cores.length ? `<h3>Cores que usa</h3><ul class="amostras">${cores.map(([n, c]) => `<li><i style="--c:${c}"></i>${n}</li>`).join('')}</ul>` : ''}
    ${d.desejos?.length ? `<h3>Lista de desejos</h3><ol class="desejos">${d.desejos.map((x) =>
      `<li>${e(x.t)}${/^https?:\/\//i.test(x.l || '') ? ` <a href="${e(x.l)}" target="_blank" rel="noopener">ver onde tem</a>` : ''}</li>`).join('')}</ol>` : ''}
    ${gostos.length ? `<dl class="gostos">${gostos.map(([k, t]) => `<div><dt>${t}</dt><dd>${e(d[k])}</dd></div>`).join('')}</dl>` : ''}
    <h3>Perguntas anônimas</h3>
    ${recados.length ? `<ul class="recados">${recados.map((r) =>
      `<li><p class="p">${e(r.texto)}</p>${r.resposta ? `<p class="r">${e(r.resposta)}</p>` : '<p class="r espera">sem resposta ainda</p>'}</li>`).join('')}</ul>` : ''}
    ${slot !== eu ? `<form data-form="perguntar" data-para="${slot}" class="perguntar">
      <label>Pergunte sem se identificar
        <input name="texto" maxlength="280" required placeholder="Prefere livro ou vinil?" autocomplete="off"></label>
      <button class="botao fino">Mandar</button>
      <p class="nota">Ninguém vê quem perguntou. A resposta aparece aqui pra todo mundo.</p>
    </form>` : ''}
  </article>`;
}

function cabeca(titulo, olho) {
  return `<header class="cabeca"><p class="olho">${e(olho || estado.evento.nome || 'Amigo secreto')}</p><h1>${titulo}</h1>
    ${CFG.supabaseUrl ? '' : '<p class="teste">modo de teste: os dados ficam só neste aparelho</p>'}</header>`;
}

// ---------- telas ----------
function telaSemLink(erro) {
  nav.hidden = true;
  app.innerHTML = `<header class="cabeca"><p class="olho">Amigo secreto</p><h1>Cadê o seu <em>link?</em></h1></header>
    <section class="etiqueta">
      <p>${e(erro || 'Cada pessoa da turma tem um link só dela. Abra o que você recebeu ou cole ele aqui.')}</p>
      <form data-form="colar"><label>Seu link pessoal<input name="link" required autocomplete="off"></label>
      <button class="botao">Entrar</button></form>
    </section>`;
}

function telaEntrada() {
  nav.hidden = true;
  app.innerHTML = `${cabeca('Antes de tudo, <em>quem é você?</em>')}
    <form data-form="entrada" class="etiqueta">
      <label>Seu nome, do jeito que a turma te chama<input name="nome" required maxlength="30" autocomplete="off"></label>
      <fieldset><legend>Escolha a cor do seu selo</legend><div class="selos">
        ${SELOS.map((c, i) => `<label><input type="radio" name="selo" value="${c}" ${i ? '' : 'checked'}><i style="--c:${c}"></i></label>`).join('')}
      </div></fieldset>
      <button class="botao">Entrar na roda</button>
    </form>`;
}

function telaAmigo() {
  const d = perfil(alvo);
  if (!d.nome) {
    app.innerHTML = `${cabeca('Seu papelzinho está <em>guardado</em>')}
      <section class="etiqueta"><p>A pessoa que você tirou ainda não abriu o link dela. Assim que ela entrar, o nome aparece aqui pra você raspar.</p>
      <button class="botao fino" data-acao="atualizar">Olhar de novo</button></section>`;
    return;
  }
  if (!localStorage.getItem('as.rev.' + eu)) {
    app.innerHTML = `${cabeca('Você <em>tirou…</em>')}
      <section class="etiqueta papelzinho">
        <p class="sub">olhe em volta antes de raspar</p>
        <div class="raspa"><strong>${e(d.nome)}</strong><canvas></canvas></div>
        <button class="link" data-acao="revelar">Mostrar sem raspar</button>
      </section>`;
    raspadinha($('canvas', app), revelar);
    return;
  }
  app.innerHTML = `${cabeca(`Você tirou <em>${e(d.nome)}</em>`)}${ficha(alvo)}
    <p class="nota centro">Guarde segredo. Na aba A turma dá pra ver o perfil de todo mundo sem levantar suspeita.</p>`;
}

function revelar() {
  localStorage.setItem('as.rev.' + eu, '1');
  telaAmigo();
}

function raspadinha(cv, aoAbrir) {
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  c.fillStyle = '#b99a6b'; c.fillRect(0, 0, r.width, r.height);
  c.strokeStyle = 'rgba(60,40,20,.2)';
  for (let x = -r.height; x < r.width; x += 9) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + r.height, r.height); c.stroke(); }
  c.fillStyle = '#3a2a18'; c.font = '700 15px Karla, sans-serif'; c.textAlign = 'center';
  c.fillText('raspe com o dedo', r.width / 2, r.height / 2 + 5);
  c.globalCompositeOperation = 'destination-out';
  c.lineWidth = 44; c.lineCap = 'round';
  let ativo = false, antes;
  const risca = (ev) => {
    if (!ativo) return;
    const b = cv.getBoundingClientRect(), p = [ev.clientX - b.left, ev.clientY - b.top];
    c.beginPath(); c.moveTo(...(antes || p)); c.lineTo(...p); c.stroke();
    antes = p;
  };
  cv.onpointerdown = (ev) => { ativo = true; antes = null; cv.setPointerCapture(ev.pointerId); risca(ev); };
  cv.onpointermove = risca;
  cv.onpointerup = () => {
    ativo = false;
    const px = c.getImageData(0, 0, cv.width, cv.height).data;
    let limpo = 0, total = 0;
    for (let i = 3; i < px.length; i += 64) { total++; if (px[i] === 0) limpo++; }
    if (limpo / total > 0.5) aoAbrir();
  };
}

const linhaDesejo = (x = {}) => `<div class="desejo">
  <input name="dt" maxlength="80" placeholder="O que é" value="${e(x.t)}" autocomplete="off">
  <input name="dl" maxlength="300" placeholder="Link (se tiver)" value="${e(x.l)}" inputmode="url" autocomplete="off">
  <button type="button" class="link" data-acao="tirar-desejo" aria-label="Tirar item">tirar</button></div>`;

function telaPerfil() {
  const d = perfil(eu);
  const recados = estado.recados.filter((r) => r.para === eu);
  app.innerHTML = `${cabeca('Conte o que <em>te agrada</em>')}
    <form data-form="perfil" class="etiqueta">
      <header class="quem">${selo(d)}<div><h2>${e(d.nome)}</h2><p class="sub">perfil ${completo(d)}% preenchido</p></div></header>
      <label>Nome<input name="nome" required maxlength="30" value="${e(d.nome)}" autocomplete="off"></label>

      <fieldset><legend>Camiseta</legend><div class="fichas">
        ${TAMANHOS.map((t) => `<label><input type="radio" name="camiseta" value="${t}" ${d.camiseta === t ? 'checked' : ''}><span>${t}</span></label>`).join('')}
      </div></fieldset>
      <div class="dupla">
        <label>Calça<input name="calca" maxlength="10" value="${e(d.calca)}" placeholder="42" autocomplete="off"></label>
        <label>Calçado<input name="calcado" maxlength="10" value="${e(d.calcado)}" placeholder="39" inputmode="numeric" autocomplete="off"></label>
      </div>

      <fieldset><legend>Cores que você usa</legend><div class="paleta">
        ${CORES.map(([n, c]) => `<label title="${n}"><input type="checkbox" name="cores" value="${n}" ${d.cores?.includes(n) ? 'checked' : ''}><i style="--c:${c}"></i><span>${n}</span></label>`).join('')}
      </div></fieldset>

      <fieldset><legend>Lista de desejos</legend>
        <div id="desejos">${(d.desejos?.length ? d.desejos : [{}]).map(linhaDesejo).join('')}</div>
        <button type="button" class="link" data-acao="mais-desejo">+ mais um item</button>
      </fieldset>

      ${CAMPOS.map(([k, t]) => `<label>${t}<input name="${k}" maxlength="140" value="${e(d[k])}" autocomplete="off"></label>`).join('')}
      <label>Recado pra quem te tirou<textarea name="recado" maxlength="280" rows="3">${e(d.recado)}</textarea></label>
      <button class="botao">Salvar perfil</button>
    </form>

    ${recados.length ? `<section class="etiqueta"><h3>Perguntaram pra você</h3>
      ${recados.map((r) => `<form data-form="responder" data-id="${r.id}" class="resposta">
        <label>${e(r.texto)}<input name="resposta" maxlength="280" value="${e(r.resposta)}" placeholder="Sua resposta" autocomplete="off"></label>
        <button class="botao fino">Responder</button></form>`).join('')}
      <p class="nota">Suas respostas aparecem no seu perfil pra turma toda.</p></section>` : ''}`;
}

function contagem(data) {
  if (!data) return '';
  const dias = Math.ceil((new Date(data) - Date.now()) / 864e5);
  if (dias > 1) return `faltam ${dias} dias`;
  if (dias === 1) return 'é amanhã';
  if (dias === 0) return 'é hoje';
  return 'já aconteceu';
}

function telaTurma() {
  const ev = estado.evento;
  const quando = ev.data ? new Date(ev.data).toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const linhas = [['Quando', quando], ['Onde', ev.local], ['Valor do presente', ev.valor]].filter((l) => l[1]);
  app.innerHTML = `${cabeca('A <em>turma</em>')}
    <section class="etiqueta evento">
      ${ev.data ? `<p class="contagem">${contagem(ev.data)}</p>` : ''}
      ${linhas.length ? `<dl class="gostos">${linhas.map(([t, v]) => `<div><dt>${t}</dt><dd>${e(v)}</dd></div>`).join('')}</dl>`
        : `<p class="vazio">${eu === 1 ? 'Defina data, lugar e valor do presente.' : 'Data, lugar e valor ainda não foram combinados.'}</p>`}
      ${eu === 1 ? '<button class="link" data-acao="editar-evento">Editar combinados</button>' : ''}
    </section>
    <ul class="turma">${estado.perfis.map(({ slot, dados }) => dados.nome
      ? `<li><button data-acao="ver" data-slot="${slot}">${selo(dados)}<span><b>${e(dados.nome)}${slot === eu ? ' (você)' : ''}</b><small>perfil ${completo(dados)}%</small></span></button></li>`
      : '<li class="falta"><span class="selo vago">?</span><span><b>Lugar vago</b><small>ainda não abriu o link</small></span></li>').join('')}</ul>`;
}

function abrirFolha(html) {
  $('.folha-dentro', folha).innerHTML = `<button class="link fechar" data-acao="fechar">fechar</button>${html}`;
  folha.hidden = false;
  document.body.classList.add('travado');
}
function fecharFolha() {
  folha.hidden = true;
  document.body.classList.remove('travado');
}

function formEvento() {
  const ev = estado.evento;
  abrirFolha(`<form data-form="evento" class="etiqueta"><h2>Combinados</h2>
    <label>Nome do grupo<input name="nome" maxlength="40" value="${e(ev.nome)}" placeholder="Amigo secreto da firma" autocomplete="off"></label>
    <label>Dia e hora<input type="datetime-local" name="data" value="${e(ev.data)}"></label>
    <label>Lugar<input name="local" maxlength="80" value="${e(ev.local)}" autocomplete="off"></label>
    <label>Valor do presente<input name="valor" maxlength="40" value="${e(ev.valor)}" placeholder="entre R$ 50 e R$ 80" autocomplete="off"></label>
    <button class="botao">Salvar</button></form>`);
}

function mostrar() {
  if (!perfil(eu).nome) return telaEntrada();
  nav.hidden = false;
  for (const b of nav.children) b.setAttribute('aria-current', b.dataset.aba === aba);
  ({ amigo: telaAmigo, perfil: telaPerfil, turma: telaTurma })[aba]();
  scrollTo(0, 0);
}

// ---------- ações ----------
const texto = (f, nome) => (f.get(nome) || '').toString().trim();

const FORMS = {
  colar(f) {
    const link = texto(f, 'link');
    const k = link.includes('k=') ? new URL(link, location.href).searchParams.get('k') : link;
    location.search = '?k=' + encodeURIComponent(k);
  },
  async entrada(f) {
    const dados = { ...perfil(eu), nome: texto(f, 'nome'), selo: f.get('selo') };
    await meu('amigo_salvar_perfil', { p_dados: dados });
    aba = 'perfil';
    await carregar();
    mostrar();
    aviso('Bem-vindo. Agora conte seus gostos.');
  },
  async perfil(f) {
    const dt = f.getAll('dt'), dl = f.getAll('dl');
    const dados = { selo: perfil(eu).selo, nome: texto(f, 'nome'), camiseta: f.get('camiseta') || '', calca: texto(f, 'calca'),
      calcado: texto(f, 'calcado'), cores: f.getAll('cores'), recado: texto(f, 'recado'),
      desejos: dt.map((t, i) => ({ t: t.trim(), l: dl[i].trim() })).filter((x) => x.t) };
    for (const [k] of CAMPOS) dados[k] = texto(f, k);
    await meu('amigo_salvar_perfil', { p_dados: dados });
    await carregar();
    telaPerfil();
    aviso('Perfil salvo.');
  },
  async evento(f) {
    await meu('amigo_salvar_evento', { p_dados: { nome: texto(f, 'nome'), data: texto(f, 'data'), local: texto(f, 'local'), valor: texto(f, 'valor') } });
    await carregar();
    fecharFolha();
    mostrar();
    aviso('Combinados salvos.');
  },
  async perguntar(f, form) {
    const para = +form.dataset.para;
    await meu('amigo_perguntar', { p_para: para, p_texto: texto(f, 'texto') });
    await carregar();
    if (folha.hidden) mostrar(); else abrirFolha(ficha(para));
    aviso('Pergunta enviada, sem seu nome.');
  },
  async responder(f, form) {
    await meu('amigo_responder', { p_id: +form.dataset.id, p_resposta: texto(f, 'resposta') });
    await carregar();
    aviso('Resposta publicada.');
  },
};

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('[data-form]');
  if (!form) return;
  ev.preventDefault();
  const botao = $('button.botao', form);
  botao.disabled = true;
  try { await FORMS[form.dataset.form](new FormData(form), form); }
  catch (err) { aviso(err.message); }
  botao.disabled = false;
});

const ACOES = {
  'mais-desejo': () => $('#desejos').insertAdjacentHTML('beforeend', linhaDesejo()),
  'tirar-desejo': (el) => el.closest('.desejo').remove(),
  revelar,
  atualizar: async () => { await carregar(); mostrar(); },
  ver: (el) => abrirFolha(ficha(+el.dataset.slot)),
  fechar: fecharFolha,
  'editar-evento': formEvento,
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-acao]');
  if (el) return ACOES[el.dataset.acao](el);
  const botaoAba = ev.target.closest('#nav button');
  if (botaoAba) { aba = botaoAba.dataset.aba; carregar().then(mostrar, () => mostrar()); }
  if (ev.target === folha) fecharFolha();
});

// ---------- começo ----------
async function iniciar() {
  chave = new URLSearchParams(location.search).get('k') || localStorage.getItem('as.k');
  if (!chave) return telaSemLink();
  try { alvo = await abrirSorteio(chave); }
  catch { return telaSemLink('Esse link não vale. Confira se copiou ele inteiro.'); }
  localStorage.setItem('as.k', chave);
  eu = +chave.split('-')[0];
  token = hex(await sha('auth:' + chave));
  try { await carregar(); }
  catch (err) {
    app.innerHTML = `<section class="etiqueta"><p>${e(err.message)}</p><button class="botao fino" onclick="location.reload()">Tentar de novo</button></section>`;
    return;
  }
  mostrar();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
iniciar();
})();
