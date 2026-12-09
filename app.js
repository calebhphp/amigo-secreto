(() => {
'use strict';

const CFG = window.AMIGO_CONFIG;
const SORTEIO = window.SORTEIO;
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), nav = $('#nav'), folha = $('#folha'), avisoEl = $('#aviso');
const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;

const TAMANHOS = ['PP', 'P', 'M', 'G', 'GG', 'XGG'];
const CORES = [
  ['Preto', '#1d1b1a'], ['Branco', '#ffffff'], ['Cinza', '#8d8f96'], ['Bege', '#d8c3a0'],
  ['Marrom', '#6b4630'], ['Vermelho', '#d42a2a'], ['Laranja', '#f07a1f'], ['Amarelo', '#ffc62e'],
  ['Verde', '#1f8a4c'], ['Azul', '#1b2a9e'], ['Roxo', '#7a3fb0'], ['Rosa', '#f06fa4'],
];
const BOLAS = ['#d11f5c', '#1f8a4c', '#f07a1f', '#7a3fb0', '#0e9aa7', '#d42a2a', '#1b2a9e', '#2b2b2b'];
const CAMPOS = [
  ['artista', 'Artista ou banda que mais ouve'],
  ['telas', 'Série, filme ou livro do coração'],
  ['hobbies', 'O que faz no tempo livre'],
  ['comida', 'Doce ou comida que nunca recusa'],
  ['cheiros', 'Cheiros e perfumes que gosta'],
  ['naoquero', 'Não me dê (já tenho, não uso, alergia)'],
];
const ABAS = ['amigo', 'perfil', 'turma'];

let chave, eu, token, alvo, estado, aba = 'amigo', relogioT;

// ---------- utilidades ----------
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const doisDigitos = (n) => String(n).padStart(2, '0');

let avisoT;
function aviso(texto) {
  avisoEl.textContent = texto;
  avisoEl.classList.add('visivel');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => avisoEl.classList.remove('visivel'), 2800);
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
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Sem resposta do servidor. Confira a internet e tente de novo.');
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
const bola = (d) => `<span class="bola" style="--c:${e(d.cor || d.selo || BOLAS[0])}"><b>${e((d.nome || '?').trim()[0].toUpperCase())}</b></span>`;
const teste = () => (CFG.supabaseUrl ? '' : '<p class="teste">modo de teste: os dados ficam só neste aparelho</p>');
const titulo = (t, mao) => `<h1>${e(t)}${mao ? `<span class="mao">${e(mao)}</span>` : ''}</h1>${teste()}`;

function ficha(slot) {
  const d = perfil(slot);
  const recados = estado.recados.filter((r) => r.para === slot);
  const medidas = [['Camiseta', d.camiseta], ['Calça', d.calca], ['Calçado', d.calcado]].filter((m) => m[1]);
  const gostos = CAMPOS.filter(([k]) => d[k]);
  const cores = CORES.filter(([n]) => d.cores?.includes(n));
  const vazio = !medidas.length && !gostos.length && !cores.length && !d.desejos?.length && !d.recado;

  return `<article class="bilhete ficha">
    <div class="canhoto"><span>Bilhete ${doisDigitos(slot)} de 08</span><span>${completo(d)}% preenchido</span></div>
    <header class="quem">${bola(d)}<h2>${e(d.nome)}</h2></header>
    ${vazio ? '<p class="vazio">Ainda não contou nada. Mande uma pergunta anônima pra destravar.</p>' : ''}
    ${d.recado ? `<p class="recado">${e(d.recado)}</p>` : ''}
    ${medidas.length ? `<dl class="medidas">${medidas.map(([t, v]) => `<div><dt>${t}</dt><dd>${e(v)}</dd></div>`).join('')}</dl>` : ''}
    ${cores.length ? `<h3>Cores que usa</h3><ul class="amostras">${cores.map(([n, c]) => `<li><i style="--c:${c}"></i>${n}</li>`).join('')}</ul>` : ''}
    ${d.desejos?.length ? `<h3>Lista de desejos</h3><ul class="desejos">${d.desejos.map((x) =>
      `<li>${e(x.t)}${/^https?:\/\//i.test(x.l || '') ? ` <a href="${e(x.l)}" target="_blank" rel="noopener">ver onde tem</a>` : ''}</li>`).join('')}</ul>` : ''}
    ${gostos.length ? `<dl class="gostos">${gostos.map(([k, t]) => `<div><dt>${t}</dt><dd>${e(d[k])}</dd></div>`).join('')}</dl>` : ''}
    <h3>Perguntas anônimas</h3>
    ${recados.length ? `<ul class="conversa">${recados.map((r) =>
      `<li><p class="p">${e(r.texto)}</p>${r.resposta ? `<p class="r">${e(r.resposta)}</p>` : '<p class="r espera">sem resposta ainda</p>'}</li>`).join('')}</ul>` : ''}
    ${slot !== eu ? `<form data-form="perguntar" data-para="${slot}">
      <label>Pergunte sem se identificar
        <input name="texto" maxlength="280" required placeholder="Prefere livro ou vinil?" autocomplete="off"></label>
      <button class="botao menor">Mandar pergunta</button>
      <p class="nota">Ninguém vê quem perguntou. A resposta aparece aqui pra turma toda.</p>
    </form>` : ''}
  </article>`;
}

// ---------- telas ----------
function telaSemLink(erro) {
  nav.hidden = true;
  app.innerHTML = `<h1>Cadê o seu link?</h1>
    <section class="bilhete">
      <p>${e(erro || 'Cada pessoa da turma tem um link só dela. Abra o que você recebeu ou cole ele aqui.')}</p>
      <form data-form="colar"><label>Seu link pessoal<input name="link" required autocomplete="off"></label>
      <button class="botao">Entrar</button></form>
    </section>`;
}

function telaEntrada() {
  nav.hidden = true;
  app.innerHTML = `${titulo('Qual é o seu nome?')}
    <form data-form="entrada" class="bilhete">
      <div class="canhoto"><span>Bilhete ${doisDigitos(eu)} de 08</span><span>Amigo secreto</span></div>
      <label>Do jeito que a turma te chama<input name="nome" required maxlength="30" autocomplete="off"></label>
      <fieldset><legend>Escolha a sua bolinha</legend><div class="cores-bola">
        ${BOLAS.map((c, i) => `<label><input type="radio" name="cor" value="${c}" ${i === eu - 1 ? 'checked' : ''}><i style="--c:${c}"></i></label>`).join('')}
      </div></fieldset>
      <button class="botao">Entrar na roda</button>
    </form>`;
}

function telaAmigo() {
  const d = perfil(alvo);
  if (!d.nome) {
    app.innerHTML = `${titulo('Seu papelzinho está guardado')}
      <section class="bilhete"><p>A pessoa que você tirou ainda não abriu o link dela. Esta tela atualiza sozinha quando ela entrar.</p></section>`;
    return;
  }
  if (!localStorage.getItem('as.rev.' + eu)) {
    app.innerHTML = `${titulo('Você tirou…')}
      <section class="bilhete sorte">
        <div class="canhoto"><span>Bilhete ${doisDigitos(eu)} de 08</span><span>Raspe para ver</span></div>
        <div class="raspa"><strong>${e(d.nome)}</strong><canvas></canvas></div>
        <p class="sub">Olhe em volta antes de raspar.</p>
        <button class="link" data-acao="revelar">Mostrar sem raspar</button>
      </section>`;
    raspadinha($('canvas', app), revelar);
    return;
  }
  app.innerHTML = `${titulo('Você tirou', d.nome)}${ficha(alvo)}
    <p class="nota centro">Guarde segredo. Na aba Turma dá pra ver o perfil de todo mundo sem levantar suspeita.</p>`;
}

function revelar() {
  localStorage.setItem('as.rev.' + eu, '1');
  telaAmigo();
  $('h1 .mao', app).classList.add('escrito');
  navigator.vibrate?.(30);
  if (!calmo) confete();
}

function confete() {
  const cv = document.createElement('canvas');
  cv.id = 'confete';
  document.body.append(cv);
  const c = cv.getContext('2d'), L = cv.width = innerWidth, A = cv.height = innerHeight;
  const cores = ['#d11f5c', '#1b2a9e', '#ffffff', '#1f8a4c', '#f07a1f'];
  const ps = Array.from({ length: 90 }, (_, i) => ({
    x: L / 2, y: A * 0.3, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 15 - 3,
    g: Math.random() * 6, vg: (Math.random() - 0.5) * 0.4, t: 6 + Math.random() * 7, cor: cores[i % cores.length],
  }));
  const inicio = performance.now();
  (function quadro(agora) {
    c.clearRect(0, 0, L, A);
    for (const p of ps) {
      p.vy += 0.42; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.g += p.vg;
      c.save(); c.translate(p.x, p.y); c.rotate(p.g);
      c.fillStyle = p.cor; c.fillRect(-p.t / 2, -p.t / 3, p.t, p.t * 0.66);
      c.restore();
    }
    if (agora - inicio < 2600) requestAnimationFrame(quadro); else cv.remove();
  })(inicio);
}

function raspadinha(cv, aoAbrir) {
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const prata = c.createLinearGradient(0, 0, r.width, r.height);
  prata.addColorStop(0, '#aeb4bf'); prata.addColorStop(0.45, '#e2e5ea'); prata.addColorStop(0.55, '#c4c9d2'); prata.addColorStop(1, '#9aa1ad');
  c.fillStyle = prata; c.fillRect(0, 0, r.width, r.height);
  c.fillStyle = '#1b2a9e'; c.font = '800 17px "Bricolage Grotesque", sans-serif'; c.textAlign = 'center';
  c.fillText('raspe aqui com o dedo', r.width / 2, r.height / 2 + 6);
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
  <input name="dt" maxlength="80" placeholder="O que é" value="${e(x.t)}" autocomplete="off" aria-label="Item da lista">
  <input name="dl" maxlength="300" placeholder="Link, se tiver" value="${e(x.l)}" inputmode="url" autocomplete="off" aria-label="Link do item">
  <button type="button" class="link" data-acao="tirar-desejo">tirar</button></div>`;

function lerPerfil(f) {
  const texto = (n) => (f.get(n) || '').toString().trim();
  const dt = f.getAll('dt'), dl = f.getAll('dl');
  const dados = { cor: perfil(eu).cor || perfil(eu).selo, nome: texto('nome'), camiseta: f.get('camiseta') || '', calca: texto('calca'),
    calcado: texto('calcado'), cores: f.getAll('cores'), recado: texto('recado'),
    desejos: dt.map((t, i) => ({ t: t.trim(), l: dl[i].trim() })).filter((x) => x.t) };
  for (const [k] of CAMPOS) dados[k] = texto(k);
  return dados;
}

function telaPerfil() {
  const d = perfil(eu);
  const recados = estado.recados.filter((r) => r.para === eu);
  const p = completo(d);
  app.innerHTML = `${titulo('Conte o que te agrada')}
    <p class="termometro" style="--p:${p}%"><i></i><span>${p}% preenchido</span></p>
    <form data-form="perfil" class="bilhete">
      <label>Nome<input name="nome" required maxlength="30" value="${e(d.nome)}" autocomplete="off"></label>

      <fieldset><legend>Camiseta</legend><div class="fichas">
        ${TAMANHOS.map((t) => `<label><input type="radio" name="camiseta" value="${t}" ${d.camiseta === t ? 'checked' : ''}><span>${t}</span></label>`).join('')}
      </div></fieldset>
      <div class="dupla">
        <label>Calça<input name="calca" maxlength="10" value="${e(d.calca)}" placeholder="42" autocomplete="off"></label>
        <label>Calçado<input name="calcado" maxlength="10" value="${e(d.calcado)}" placeholder="39" inputmode="numeric" autocomplete="off"></label>
      </div>

      <fieldset><legend>Cores que você usa</legend><div class="paleta">
        ${CORES.map(([n, c]) => `<label><input type="checkbox" name="cores" value="${n}" ${d.cores?.includes(n) ? 'checked' : ''}><i style="--c:${c}"></i><span>${n}</span></label>`).join('')}
      </div></fieldset>

      <fieldset><legend>Lista de desejos</legend>
        <div id="desejos">${(d.desejos?.length ? d.desejos : [{}]).map(linhaDesejo).join('')}</div>
        <button type="button" class="link" data-acao="mais-desejo">+ mais um item</button>
      </fieldset>

      ${CAMPOS.map(([k, t]) => `<label>${t}<input name="${k}" maxlength="140" value="${e(d[k])}" autocomplete="off"></label>`).join('')}
      <label>Recado pra quem te tirou<textarea name="recado" maxlength="280" rows="3">${e(d.recado)}</textarea></label>
      <button class="botao">Salvar perfil</button>
    </form>

    ${recados.length ? `<section class="bilhete"><h2>Perguntaram pra você</h2>
      ${recados.map((r) => `<form data-form="responder" data-id="${r.id}" class="resposta">
        <label>${e(r.texto)}<input name="resposta" maxlength="280" value="${e(r.resposta)}" placeholder="Sua resposta" autocomplete="off"></label>
        <button class="botao menor">Responder</button></form>`).join('')}
      <p class="nota">Suas respostas aparecem no seu perfil pra turma toda.</p></section>` : ''}`;
}

function relogio() {
  clearInterval(relogioT);
  const el = $('.relogio', app);
  if (!el) return;
  const fim = new Date(estado.evento.data).getTime();
  const tique = () => {
    if (!el.isConnected) return clearInterval(relogioT);
    const s = Math.max(0, Math.floor((fim - Date.now()) / 1000));
    [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].forEach((v, i) => {
      const b = el.children[i].firstElementChild, t = doisDigitos(v);
      if (b.textContent === t) return;
      b.textContent = t;
      b.classList.remove('pulsa'); void b.offsetWidth; b.classList.add('pulsa');
    });
  };
  tique();
  relogioT = setInterval(tique, 1000);
}

function telaTurma() {
  const ev = estado.evento;
  const passou = ev.data && new Date(ev.data) < Date.now();
  const quando = ev.data ? new Date(ev.data).toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const linhas = [['Quando', quando], ['Onde', ev.local], ['Valor do presente', ev.valor]].filter((l) => l[1]);
  const dentro = estado.perfis.filter((p) => p.dados.nome).length;
  app.innerHTML = `${titulo(ev.nome || 'A turma')}
    <section class="bilhete evento">
      ${ev.data && !passou ? `<div class="relogio">${['dias', 'horas', 'min', 'seg'].map((u) => `<div><b>--</b>${u}</div>`).join('')}</div>` : ''}
      ${passou ? '<p class="recado-evento">Já rolou. Quem tirou quem?</p>' : ''}
      ${linhas.length ? `<dl class="gostos">${linhas.map(([t, v]) => `<div><dt>${t}</dt><dd>${e(v)}</dd></div>`).join('')}</dl>`
        : `<p class="vazio">${eu === 1 ? 'Defina data, lugar e valor do presente.' : 'Data, lugar e valor ainda não foram combinados.'}</p>`}
      ${eu === 1 ? '<button class="link" data-acao="editar-evento">Editar combinados</button>' : ''}
    </section>
    <h3>${dentro} de 8 já entraram</h3>
    <ul class="turma">${estado.perfis.map(({ slot, dados }, n) => dados.nome
      ? `<li style="--n:${n}"><button data-acao="ver" data-slot="${slot}">${bola(dados)}<b>${e(dados.nome)}${slot === eu ? ' (você)' : ''}</b><small>${completo(dados)}% preenchido</small></button></li>`
      : `<li style="--n:${n}"><div class="falta"><span class="bola vaga"><b>?</b></span><b>Lugar vago</b><small>não abriu o link</small></div></li>`).join('')}</ul>`;
  relogio();
}

function abrirFolha(html) {
  $('.folha-dentro', folha).innerHTML = `<button class="link fechar" data-acao="fechar">fechar</button>${html}`;
  folha.hidden = false;
  folha.scrollTop = 0;
  document.body.classList.add('travado');
}
function fecharFolha() {
  folha.hidden = true;
  document.body.classList.remove('travado');
}

function formEvento() {
  const ev = estado.evento;
  abrirFolha(`<form data-form="evento" class="bilhete"><h2>Combinados</h2>
    <label>Nome do grupo<input name="nome" maxlength="40" value="${e(ev.nome)}" placeholder="Amigo secreto da firma" autocomplete="off"></label>
    <label>Dia e hora<input type="datetime-local" name="data" value="${e(ev.data)}"></label>
    <label>Lugar<input name="local" maxlength="80" value="${e(ev.local)}" autocomplete="off"></label>
    <label>Valor do presente<input name="valor" maxlength="40" value="${e(ev.valor)}" placeholder="entre R$ 50 e R$ 80" autocomplete="off"></label>
    <button class="botao">Salvar combinados</button></form>`);
}

function desenhar() {
  if (!perfil(eu).nome) return telaEntrada();
  nav.hidden = false;
  nav.style.setProperty('--i', ABAS.indexOf(aba));
  for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.aba === aba);
  ({ amigo: telaAmigo, perfil: telaPerfil, turma: telaTurma })[aba]();
}
function mostrar() {
  const troca = () => { desenhar(); scrollTo(0, 0); };
  if (document.startViewTransition && !calmo) document.startViewTransition(troca); else troca();
}

// Busca novidades da turma sem recarregar a página.
async function espiar() {
  if (document.hidden || !estado || !perfil(eu).nome) return;
  const antes = JSON.stringify(estado), nomes = estado.perfis.map((p) => p.dados.nome);
  try { await carregar(); } catch { return; }
  if (JSON.stringify(estado) === antes) return;
  const novo = estado.perfis.find((p, i) => p.dados.nome && !nomes[i]);
  if (novo) aviso(`${novo.dados.nome} entrou na roda`);
  const digitando = aba === 'perfil' || app.contains(document.activeElement) && document.activeElement.matches('input, textarea');
  if (folha.hidden && !digitando) desenhar();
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
    await meu('amigo_salvar_perfil', { p_dados: { ...perfil(eu), nome: texto(f, 'nome'), cor: f.get('cor') } });
    aba = 'perfil';
    await carregar();
    mostrar();
    aviso('Você entrou. Agora conte seus gostos.');
  },
  async perfil(f) {
    await meu('amigo_salvar_perfil', { p_dados: lerPerfil(f) });
    await carregar();
    aviso('Perfil salvo');
  },
  async evento(f) {
    await meu('amigo_salvar_evento', { p_dados: { nome: texto(f, 'nome'), data: texto(f, 'data'), local: texto(f, 'local'), valor: texto(f, 'valor') } });
    await carregar();
    fecharFolha();
    desenhar();
    aviso('Combinados salvos');
  },
  async perguntar(f, form) {
    const para = +form.dataset.para;
    await meu('amigo_perguntar', { p_para: para, p_texto: texto(f, 'texto') });
    await carregar();
    if (folha.hidden) desenhar(); else abrirFolha(ficha(para));
    aviso('Pergunta mandada, sem o seu nome');
  },
  async responder(f, form) {
    await meu('amigo_responder', { p_id: +form.dataset.id, p_resposta: texto(f, 'resposta') });
    await carregar();
    aviso('Resposta publicada');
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

// O termômetro do perfil anda enquanto a pessoa preenche.
document.addEventListener('input', (ev) => {
  const form = ev.target.closest('[data-form=perfil]');
  if (!form) return;
  const p = completo(lerPerfil(new FormData(form))), t = $('.termometro', app);
  t.style.setProperty('--p', p + '%');
  t.lastElementChild.textContent = p === 100 ? 'Perfil completo' : `${p}% preenchido`;
});

const ACOES = {
  'mais-desejo': () => { $('#desejos').insertAdjacentHTML('beforeend', linhaDesejo()); $('#desejos').lastElementChild.firstElementChild.focus(); },
  'tirar-desejo': (el) => el.closest('.desejo').remove(),
  revelar,
  ver: (el) => abrirFolha(ficha(+el.dataset.slot)),
  fechar: fecharFolha,
  'editar-evento': formEvento,
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-acao]');
  if (el) return ACOES[el.dataset.acao](el);
  const botaoAba = ev.target.closest('#nav button');
  if (botaoAba) { aba = botaoAba.dataset.aba; mostrar(); espiar(); }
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
    app.innerHTML = `<section class="bilhete"><p>${e(err.message)}</p><button class="botao" onclick="location.reload()">Tentar de novo</button></section>`;
    return;
  }
  desenhar();
  setInterval(espiar, 12000);
  document.addEventListener('visibilitychange', espiar);
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js?v=3');
iniciar();
})();
