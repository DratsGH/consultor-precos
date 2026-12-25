// Regras do consultor, sem tela e sem rede.
export const CATEGORIAS = [
  'Mercearia', 'Bebidas', 'Hortifruti', 'Ovos', 'Frios e Embutidos', 'Laticínios', 'Carnes e Aves', 'Congelados', 'Padaria',
  'Doces e Biscoitos', 'Temperos e Molhos', 'Produtos de Limpeza', 'Higiene e Beleza', 'Bebês', 'Descartáveis', 'Pet Shop',
  'Utilidades', 'Outros',
];
// [nome mostrado, quantas unidades vêm]
export const FORMAS = [
  ['Unidade', 1], ['Meia dúzia', 6], ['Dúzia', 12], ['Quinzena', 15], ['Placa', 30], ['Penca (cacho inteiro)', 0], ['Quilo (kg)', 0],
  ['100 gramas', 0], ['Pacote', 0], ['Caixa', 0], ['Fardo', 0], ['Lata', 0], ['Garrafa', 0], ['Litro', 0], ['Bandeja', 0], ['Maço', 0],
];
export const LIMITE = { nome: 120, forma: 30, formas: 12, codigo: 64, palavras: 500, preco: 99999999, qtd: 9999 };

export const normalizar = t => String(t ?? '').normalize('NFD').replace(/\p{Mn}+/gu, '').toLowerCase().trim();
export const dinheiro = c => 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Os números digitados são os centavos: "590" vira R$ 5,90. */
export const precoDigitado = t => Number(String(t).replace(/\D/g, '').replace(/^0+/, '').slice(0, 8) || 0);
export const precoCampo = c => (c > 0 ? dinheiro(c).slice(3) : '');

/** UPC-A e EAN-13 do mesmo item só diferem no zero à esquerda. */
export function mesmoCodigo(a, b) {
  a = String(a ?? '').trim(); b = String(b ?? '').trim();
  if (!a || !b) return false;
  const limpo = x => (/^\d+$/.test(x) ? x.replace(/^0+/, '') : x);
  return limpo(a) === limpo(b);
}

export const nomeForma = f => (f.qtd > 1 ? `${f.nome} (${f.qtd})` : f.nome);
/** Quanto sai cada unidade, para comparar. */
export const cadaUm = f => (f.qtd > 1 ? dinheiro(Math.round(f.preco / f.qtd)) + ' cada' : '');

const textoBusca = p => normalizar([p.nome, p.palavras, p.codigo, p.categoria].filter(Boolean).join(' '));
export function procurar(produtos, busca, categoria) {
  const partes = normalizar(busca).split(/\s+/).filter(Boolean);
  return produtos
    .filter(p => !p.apagado && (!categoria || p.categoria === categoria))
    .filter(p => { const t = textoBusca(p); return partes.every(x => t.includes(x)) || mesmoCodigo(p.codigo, busca); })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base', numeric: true }));
}

/** Erros por campo; vazio quando pode salvar. */
export function validar(p) {
  const e = {};
  if (!p.nome.trim()) e.nome = 'Escreva o nome da mercadoria.';
  if (!CATEGORIAS.includes(p.categoria)) e.categoria = 'Escolha a categoria.';
  const nomes = new Set();
  p.formas.forEach((f, i) => {
    const chave = normalizar(f.nome) + '|' + (f.qtd || 0);
    if (!f.nome.trim()) e['forma' + i] = 'Escreva como é vendido. Exemplo: rolo.';
    else if (nomes.has(chave)) e['forma' + i] = 'Esta forma de venda está repetida.';
    if (!(f.preco > 0)) e['preco' + i] = 'Digite o preço. Para R$ 5,90, digite 590.';
    nomes.add(chave);
  });
  return e;
}

export function haQuanto(ms, agora = Date.now()) {
  if (!ms) return '';
  const min = Math.floor((agora - ms) / 60000);
  if (min < 1) return 'agora mesmo';
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.floor(min / 60)} h`;
  const d = Math.floor(min / 1440);
  return d === 1 ? 'há 1 dia' : d < 60 ? `há ${d} dias` : 'em ' + new Date(ms).toLocaleDateString('pt-BR');
}

/** Aceita o link inteiro ou só o código. */
export function lerCodigo(t) {
  const c = String(t).trim().replace(/^.*#loja=/, '').replace(/[\s-]/g, '');
  return /^[A-Za-z0-9]{16,64}$/.test(c) ? c : null;
}
export const aleatorio = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
