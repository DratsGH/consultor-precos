import { CATEGORIAS, FORMAS, LIMITE, aleatorio, cadaUm, dinheiro, haQuanto, lerCodigo, mesmoCodigo, nomeForma, precoCampo, precoDigitado, procurar, validar } from './core.js';
import { BANCO } from './config.js';
import { Dados } from './dados.js';
import { ligarLeitor } from './leitor.js';

const $ = id => document.getElementById(id);
/** Cria elemento; texto sempre entra como texto, nunca como HTML. */
function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n && k !== 'list' ? (n[k] = v) : v != null && n.setAttribute(k, v);
  n.append(...filhos.flat().filter(f => f != null && f !== false));
  return n;
}
const botao = (texto, onclick, classe = '') => el('button', { type: 'button', className: 'b ' + classe, onclick }, texto);
const pref = (k, padrao) => localStorage.getItem('pref:' + k) ?? padrao;

const escuro = matchMedia('(prefers-color-scheme: dark)');
function aparencia() {
  const t = pref('tema', 'auto');
  document.documentElement.dataset.tema = t === 'auto' ? (escuro.matches ? 'escuro' : 'claro') : t;
  document.documentElement.dataset.letra = pref('letra', 'normal');
}
escuro.addEventListener('change', aparencia);
aparencia();

let dados, busca = '', categoria = '', mostrar = 60, tela = 'lista', form = null, rolagem = 0;

// ---- avisos e janelas
let tempoAviso;
function avisar(texto, acao, aoTocar) {
  clearTimeout(tempoAviso);
  $('aviso').replaceChildren(el('div', {}, el('span', {}, texto), acao && el('button', { type: 'button', onclick: () => { $('aviso').replaceChildren(); aoTocar(); } }, acao)));
  tempoAviso = setTimeout(() => $('aviso').replaceChildren(), acao ? 10000 : 4500);
}
function janela(titulo, corpo, botoes, aoFechar) {
  const d = $('dialogo');
  d.onclose = () => { d.onclose = null; aoFechar?.(); };
  const t = el('h2', { id: 'tituloJanela' }, titulo);
  d.setAttribute('aria-labelledby', 'tituloJanela');
  d.replaceChildren(t, ...[corpo].flat(), el('div', { className: 'linha' }, botoes));
  if (!d.open) d.showModal();
  return d;
}
const perguntar = (titulo, texto, sim, nao, classe = 'cheio') => new Promise(ok => {
  let r = false;
  const d = janela(titulo, el('p', {}, texto), [botao(nao, () => d.close()), botao(sim, () => { r = true; d.close(); }, classe)], () => ok(r));
});

// ---- leitor
function lerCodigoBarras(achou) {
  const video = el('video', { playsInline: true, muted: true });
  const texto = el('p', { role: 'status' }, 'Aponte para o código de barras, a um palmo de distância.');
  let parar, fechado = false;
  const d = janela('Ler código de barras', [video, texto], [botao('Cancelar', () => d.close())], () => { fechado = true; parar?.(); });
  if (!navigator.mediaDevices) { video.hidden = true; texto.textContent = 'Este navegador não permite usar a câmera. Digite o código.'; return; }
  ligarLeitor(video, c => { navigator.vibrate?.(80); d.close(); achou(c); })
    .then(p => { parar = p; if (fechado) p(); })
    .catch(() => { video.hidden = true; texto.textContent = 'A câmera não abriu. Permita o uso da câmera para este site nos ajustes do celular, ou digite o código.'; });
}

// ---- navegação: o botão voltar do celular fecha a tela aberta
function abrir(nome) {
  if (tela === 'lista') rolagem = scrollY;
  history.pushState({ tela: nome }, '');
  tela = nome; desenhar(); scrollTo(0, 0); $('titulo').focus({ preventScroll: true });
}
const mudou = () => tela === 'form' && JSON.stringify(form.p) + (form.foto ? 'f' : '') !== form.base;
let sairSemPerguntar = false;
const fechar = () => { sairSemPerguntar = true; history.back(); };
addEventListener('popstate', async () => {
  if (tela === 'lista') return;
  if (!sairSemPerguntar && mudou()) {
    history.pushState({ tela }, '');
    if ($('dialogo').open) return;
    if (await perguntar('Sair sem salvar?', 'O que você mudou nesta mercadoria será perdido.', 'Sair sem salvar', 'Continuar aqui', 'perigo')) fechar();
    return;
  }
  sairSemPerguntar = false; form = null; tela = 'lista'; desenhar(); scrollTo(0, rolagem);
});
$('voltar').onclick = () => history.back();
$('ajustes').onclick = () => abrir('ajustes');

// ---- lista
function linhaPreco(f) {
  return el('span', { className: 'preco' }, el('span', {}, nomeForma(f), cadaUm(f) && el('span', {}, cadaUm(f))), el('strong', {}, dinheiro(f.preco)));
}
function foto(p, classe = 'foto') {
  const img = el('img', { className: classe, alt: '', hidden: true });
  if (p.foto) dados.foto(p).then(u => { if (u) { img.src = u; img.hidden = false; } }).catch(() => {});
  return img;
}
function item(p) {
  return el('li', {}, el('button', { type: 'button', className: 'item', onclick: () => editar(p) }, p.foto && foto(p),
    el('span', {}, el('b', {}, p.nome), p.formas.map(linhaPreco), el('small', {}, `${p.categoria} · preço salvo ${haQuanto(p.em)}`))));
}
function telaLista() {
  const campo = el('input', { type: 'search', id: 'busca', value: busca, autocomplete: 'off', enterKeyHint: 'search', oninput: () => { busca = campo.value; mostrar = 60; atualizarLista(); } });
  return [
    el('div', { className: 'busca' }, el('label', {}, 'Procurar por nome, palavra ou código', campo),
      el('button', { type: 'button', id: 'limpar', className: 'icone', ariaLabel: 'Limpar busca', onclick: () => { busca = campo.value = ''; atualizarLista(); campo.focus(); } }, '✕')),
    el('div', { className: 'linha' }, botao('Ler código', () => lerCodigoBarras(c => { busca = campo.value = c; categoria = ''; atualizarLista(); })), botao('+ Nova', () => editar(), 'cheio')),
    el('div', { id: 'problemas' }), el('div', { className: 'categorias', id: 'categorias', role: 'group', ariaLabel: 'Categorias' }), el('div', { id: 'resultado' }),
  ];
}
function atualizarLista() {
  const todos = dados.lista();
  $('limpar').hidden = !busca;
  const contas = {}; todos.forEach(p => { contas[p.categoria] = (contas[p.categoria] ?? 0) + 1; });
  if (categoria && !contas[categoria]) categoria = '';
  const barra = $('categorias'), x = barra.scrollLeft, foco = barra.contains(document.activeElement);
  barra.replaceChildren(...['', ...CATEGORIAS.filter(c => contas[c])].map(c => el('button', {
    type: 'button', ariaPressed: String(c === categoria), onclick: () => { categoria = c; mostrar = 60; atualizarLista(); },
  }, c ? `${c} (${contas[c]})` : `Todas (${todos.length})`)));
  barra.scrollLeft = x; if (foco) barra.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  barra.hidden = !todos.length;

  $('problemas').replaceChildren(...dados.problemas().map(({ id, produto, conflito }) => {
    const atual = dados.pegar(id), textos = p => Object.values(p?.formas ?? []).map(f => `${nomeForma(f)} ${dinheiro(f.preco)}`);
    // Só o que está diferente entre os dois.
    const precos = (p, outro) => p.apagado ? 'apagar' : textos(p).filter(t => !textos(outro).includes(t)).join(', ') || 'mesmos preços';
    return el('div', { className: 'nota mal' },
      el('span', {}, conflito ? `"${produto.nome}" foi mudado em outro celular antes de a sua mudança chegar. Lá: ${atual ? precos(atual, produto) : 'foi apagado'}. Sua: ${precos(produto, atual)}.`
        : `A mudança em "${produto.nome}" não foi aceita pelo banco de dados.`),
      el('div', { className: 'linha' }, botao(conflito ? 'Usar a minha' : 'Tentar de novo', () => dados.insistir(id)), botao(conflito ? 'Deixar a atual' : 'Descartar', () => dados.descartar(id))));
  }));

  const achados = procurar(todos, busca, categoria), r = [];
  if (!dados.carregou) r.push(el('p', {}, 'Carregando os preços…'));
  else if (!todos.length) r.push(el('p', { className: 'nota' }, 'Nenhuma mercadoria ainda. Toque em + Nova para começar.'));
  else if (!achados.length) {
    r.push(el('p', { className: 'nota' }, busca.trim() ? `Nada encontrado para "${busca.trim()}"${categoria ? ' em ' + categoria : ''}.` : 'Nada nesta categoria.'));
    const fora = categoria ? procurar(todos, busca).length : 0, c = busca.trim();
    if (fora) r.push(botao(`Procurar em todas as categorias (${fora})`, () => { categoria = ''; atualizarLista(); }));
    else if (c) r.push(botao(/^\d{6,}$/.test(c) ? 'Cadastrar com este código' : `Cadastrar "${c}"`, () => editar(null, /^\d{6,}$/.test(c) ? { codigo: c } : { nome: c })));
  } else {
    r.push(el('ul', { className: 'lista' }, achados.slice(0, mostrar).map(item)));
    if (achados.length > mostrar) r.push(botao(`Mostrar mais (${achados.length - mostrar})`, () => { mostrar += 60; atualizarLista(); }));
  }
  $('resultado').className = 'lista'; $('resultado').replaceChildren(...r);
}

// ---- cadastro
function editar(p, inicio = {}) {
  const vazio = { nome: '', categoria: CATEGORIAS.includes(categoria) ? categoria : '', formas: [{ nome: 'Unidade', qtd: 1, preco: 0 }], codigo: '', palavras: '', ...inicio };
  const c = p ? { nome: p.nome, categoria: p.categoria, formas: p.formas.map(f => ({ nome: f.nome, qtd: f.qtd ?? 0, preco: f.preco })), codigo: p.codigo ?? '', palavras: p.palavras ?? '' } : vazio;
  form = { id: p?.id ?? 'p' + aleatorio(19), novo: !p, op: p?.op, fotoAtual: p?.foto, p: c, base: JSON.stringify(c), erros: {} };
  abrir('form');
}
const erro = k => form.erros[k] && el('span', { className: 'erro', id: 'erro-' + k }, form.erros[k]);
const marca = k => ({ id: 'campo-' + k, 'aria-invalid': form.erros[k] ? 'true' : null, 'aria-describedby': form.erros[k] ? 'erro-' + k : null });

function campoForma(f, i) {
  const padrao = FORMAS.findIndex(([n, q]) => n === f.nome && q === f.qtd), livre = f.livre || padrao < 0;
  const preco = el('input', { ...marca('preco' + i), inputMode: 'numeric', autocomplete: 'off', placeholder: '0,00', value: precoCampo(f.preco) });
  const cada = el('small', {}, cadaUm(f));
  preco.oninput = () => { f.preco = precoDigitado(preco.value); preco.value = precoCampo(f.preco); cada.textContent = cadaUm(f); preco.setSelectionRange(99, 99); };
  const tipo = el('select', { onchange: () => {
    if (tipo.value === 'x') Object.assign(f, { nome: '', qtd: 0, livre: true }); else { [f.nome, f.qtd] = FORMAS[tipo.value]; delete f.livre; }
    redesenharForm(livre || tipo.value === 'x' ? 'campo-forma' + i : 'campo-preco' + i);
  } }, FORMAS.map(([nome, qtd], k) => el('option', { value: k, selected: !livre && k === padrao }, nomeForma({ nome, qtd }))), el('option', { value: 'x', selected: livre }, 'Outra…'));
  return el('div', { className: 'forma', role: 'group', ariaLabel: `Forma de venda ${i + 1}` },
    el('label', {}, 'Vendido por', tipo),
    livre && el('label', {}, 'Como é vendido', el('input', { ...marca('forma' + i), value: f.nome, maxLength: LIMITE.forma, placeholder: 'Exemplo: rolo', oninput: e => { f.nome = e.target.value; } }), erro('forma' + i)),
    livre && el('label', {}, 'Quantas unidades vêm', el('small', {}, 'Se não souber, deixe vazio.'), el('input', { inputMode: 'numeric', value: f.qtd || '', maxLength: 4, oninput: e => { f.qtd = Number(e.target.value.replace(/\D/g, '')) || 0; e.target.value = f.qtd || ''; cada.textContent = cadaUm(f); } })),
    !livre && erro('forma' + i),
    el('label', {}, 'Preço (R$)', preco, cada, erro('preco' + i)),
    form.p.formas.length > 1 && botao('Tirar esta forma', () => { form.p.formas.splice(i, 1); form.erros = {}; redesenharForm('mais'); }, 'perigo'));
}
function telaForm() {
  const p = form.p;
  const repetido = () => dados.lista().find(x => x.id !== form.id && mesmoCodigo(x.codigo, p.codigo));
  const notaRepetido = el('p', { className: 'nota mal', hidden: true });
  const conferir = () => { const r = repetido(); notaRepetido.hidden = !r; notaRepetido.textContent = r ? `Este código já está em "${r.nome}".` : ''; };
  const codigo = el('input', { inputMode: 'numeric', autocomplete: 'off', value: p.codigo, maxLength: LIMITE.codigo, oninput: () => { p.codigo = codigo.value; conferir(); } });
  conferir();
  const arquivo = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    if (!arquivo.files[0]) return;
    try { form.foto = await reduzirFoto(arquivo.files[0]); redesenharForm(); } catch { avisar('Não foi possível usar esta foto. Tente outra.'); }
  } });
  const imagem = form.foto ? el('img', { className: 'foto grande', src: form.foto, alt: 'Foto da mercadoria' }) : form.fotoAtual ? foto({ id: form.id, foto: form.fotoAtual }, 'foto grande') : null;
  const salvar = botao('Salvar', async () => {
    form.erros = validar(p);
    const primeiro = Object.keys(form.erros)[0];
    if (primeiro) { redesenharForm('campo-' + primeiro); return; }
    const r = repetido();
    if (r && !await perguntar('Código repetido', `"${r.nome}" já usa este código de barras. Salvar assim mesmo?`, 'Salvar assim mesmo', 'Corrigir')) return;
    const agora = dados.pegar(form.id);
    if (!form.novo && agora?.op !== form.op) {
      const texto = agora ? `Enquanto você editava, outro celular salvou: ${agora.formas.map(f => `${nomeForma(f)} ${dinheiro(f.preco)}`).join(', ')}. Trocar pelo que você digitou?` : 'Enquanto você editava, outro celular apagou esta mercadoria. Salvar e trazer de volta?';
      if (!await perguntar('Mudou em outro celular', texto, 'Salvar o meu', 'Voltar')) return;
    }
    const limpo = { nome: p.nome.trim(), categoria: p.categoria, formas: p.formas.map(f => ({ nome: f.nome.trim(), qtd: f.qtd || 0, preco: f.preco })) };
    if (p.codigo.trim()) limpo.codigo = p.codigo.trim();
    if (p.palavras.trim()) limpo.palavras = p.palavras.trim();
    if (form.fotoAtual) limpo.foto = form.fotoAtual;
    if (!dados.salvar(form.id, limpo, form.foto)) { avisar('Não há espaço neste celular para salvar. Libere espaço e tente de novo.'); return; }
    fechar();
    avisar(dados.ligado ? 'Salvo. Os outros celulares já recebem o preço novo.' : 'Salvo neste celular. Será enviado quando a internet voltar.');
  }, 'cheio salvar');
  return [
    el('label', {}, 'Nome', el('input', { ...marca('nome'), value: p.nome, maxLength: LIMITE.nome, autocomplete: 'off', autocapitalize: 'sentences', oninput: e => { p.nome = e.target.value; } }), erro('nome')),
    el('label', {}, 'Categoria', el('select', { ...marca('categoria'), onchange: e => { p.categoria = e.target.value; } },
      el('option', { value: '', selected: !p.categoria }, 'Escolha…'), CATEGORIAS.map(c => el('option', { value: c, selected: c === p.categoria }, c))), erro('categoria')),
    el('h2', {}, 'Preços'), p.formas.map(campoForma),
    p.formas.length < LIMITE.formas && el('button', { type: 'button', id: 'mais', className: 'b', onclick: () => {
      const livre = FORMAS.find(([n, q]) => !p.formas.some(f => f.nome === n && f.qtd === q)) ?? ['', 0];
      p.formas.push({ nome: livre[0], qtd: livre[1], preco: 0 }); redesenharForm('campo-preco' + (p.formas.length - 1));
    } }, '+ Outra forma de venda'),
    el('label', {}, 'Código de barras', el('small', {}, 'Se não tiver, deixe vazio.'), codigo), notaRepetido,
    botao('Ler código de barras', () => lerCodigoBarras(c => { p.codigo = codigo.value = c; conferir(); })),
    el('label', {}, 'Outras palavras para achar', el('small', {}, 'Separe com vírgula. Exemplo: refri, coca.'), el('input', { value: p.palavras, maxLength: LIMITE.palavras, oninput: e => { p.palavras = e.target.value; } })),
    imagem, botao(form.foto || form.fotoAtual ? 'Trocar foto' : 'Colocar foto', () => arquivo.click()), arquivo, salvar,
    !form.novo && botao('Apagar mercadoria', async () => {
      if (!await perguntar('Apagar mercadoria?', `"${p.nome}" vai sair de todos os celulares.`, 'Apagar', 'Cancelar', 'perigo')) return;
      const { id, ...antes } = dados.pegar(form.id) ?? {};
      if (id) { dados.salvar(id, { ...antes, apagado: true }); avisar('Mercadoria apagada.', 'Desfazer', () => dados.salvar(id, antes)); }
      fechar();
    }, 'perigo'),
  ];
}
function redesenharForm(foco) { desenhar(); if (foco) $(foco)?.focus(); }
async function reduzirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const e = Math.min(1, 480 / Math.max(img.width, img.height)), c = el('canvas', { width: Math.round(img.width * e), height: Math.round(img.height * e) });
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.75, 0.55, 0.35]) { const t = c.toDataURL('image/jpeg', q); if (t.length < 110000) return t; }
    throw new Error('grande');
  } finally { URL.revokeObjectURL(url); }
}

// ---- ajustes
const linkLoja = () => `${location.origin}${location.pathname}#loja=${dados.loja}`;
function telaAjustes() {
  const escolha = (titulo, k, padrao, opcoes) => el('label', {}, titulo, el('select', { onchange: e => { localStorage.setItem('pref:' + k, e.target.value); aparencia(); } },
    opcoes.map(([v, t]) => el('option', { value: v, selected: pref(k, padrao) === v }, t))));
  return [
    el('h2', {}, 'Usar em outro celular'),
    el('p', { className: 'nota' }, 'Quem tiver este link pode ver e mudar todos os preços. Mande só para quem trabalha no mercado.'),
    botao('Enviar o link', async () => {
      try { if (navigator.share) await navigator.share({ title: 'Consultor de Preços', url: linkLoja() }); else { await navigator.clipboard.writeText(linkLoja()); avisar('Link copiado.'); } }
      catch (e) { if (e.name !== 'AbortError') avisar('Não foi possível enviar. Copie o código abaixo.'); }
    }, 'cheio'),
    el('label', {}, 'Código da loja', el('input', { readOnly: true, value: dados.loja, onfocus: e => e.target.select() })),
    el('h2', {}, 'Aparência'),
    escolha('Tamanho da letra', 'letra', 'normal', [['normal', 'Normal'], ['grande', 'Grande'], ['maior', 'Muito grande']]),
    escolha('Tema', 'tema', 'auto', [['auto', 'Igual ao celular'], ['claro', 'Claro'], ['escuro', 'Escuro']]),
    el('small', {}, 'Versão 1'),
  ];
}

// ---- geral
function desenhar() {
  $('voltar').hidden = tela === 'lista'; $('ajustes').hidden = tela !== 'lista';
  $('titulo').textContent = tela === 'ajustes' ? 'Ajustes' : tela === 'form' ? (form.novo ? 'Nova mercadoria' : 'Mudar mercadoria') : 'Preços';
  $('tela').replaceChildren(...(tela === 'form' ? telaForm() : tela === 'ajustes' ? telaAjustes() : telaLista()).flat().filter(Boolean));
  if (tela === 'lista') atualizarLista();
}
function situacao() {
  const n = dados.esperando(), s = $('situacao');
  const espera = n === 1 ? '1 mudança esperando para enviar.' : `${n} mudanças esperando para enviar.`;
  const t = dados.falhaDisco ? 'Este celular está sem espaço para guardar os preços.' : dados.recusado ? 'O código da loja não vale mais. Peça o link novo.'
    : !dados.ligado && dados.carregou ? 'Sem conexão: os preços podem estar desatualizados.' + (n ? ' ' + espera : '') : n ? espera : '';
  s.className = dados.recusado || dados.falhaDisco ? 'mal' : ''; s.hidden = !t; if (s.textContent !== t) s.textContent = t;
}
let agendado;
function aoMudar() { clearTimeout(agendado); agendado = setTimeout(() => { situacao(); if (tela === 'lista') atualizarLista(); }, 30); }

function comecar(loja) {
  localStorage.setItem('loja', loja);
  // O código fica no endereço para o ícone criado na tela inicial já abrir na loja certa.
  history.replaceState(null, '', '#loja=' + loja);
  dados = new Dados(BANCO, loja, aoMudar);
  tela = 'lista'; desenhar(); dados.iniciar();
  navigator.storage?.persist?.();
}
function entrada() {
  $('ajustes').hidden = true;
  const campo = el('input', { id: 'codigoLoja', autocomplete: 'off', autocapitalize: 'none', spellcheck: false }), mal = el('span', { className: 'erro', role: 'alert' });
  $('tela').replaceChildren(el('p', { className: 'nota' }, 'Abra pelo link que você recebeu, ou cole aqui o link ou o código da loja.'), el('label', {}, 'Link ou código da loja', campo, mal),
    botao('Entrar', () => { const c = lerCodigo(campo.value); if (c) { $('ajustes').hidden = false; comecar(c); } else mal.textContent = 'Este código não está completo. Confira e cole de novo.'; }, 'cheio'));
}
const loja = lerCodigo(location.hash.startsWith('#loja=') ? location.hash : '') ?? localStorage.getItem('loja');
loja ? comecar(loja) : entrada();
addEventListener('hashchange', () => { const c = lerCodigo(location.hash); if (c && c !== dados?.loja) location.reload(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
