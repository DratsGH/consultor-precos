// Leitor de código de barras EAN-13, EAN-8 e UPC-A, para celulares sem leitor no navegador (iPhone).
const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s => [...s].map(Number));
const G = L.map(p => [...p].reverse());
const PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function digitoCerto(c) {
  const d = [...c].map(Number), fim = d.pop();
  return (10 - d.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10) % 10 === fim;
}

/** Larguras alternadas claro/escuro de uma linha de cinzas, com borda calculada entre os pontos. */
function faixas(v) {
  const n = v.length, janela = Math.max(8, n >> 4), soma = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) soma[i + 1] = soma[i] + v[i];
  const dif = i => { const a = Math.max(0, i - janela), b = Math.min(n, i + janela + 1); return v[i] - (soma[b] - soma[a]) / (b - a); };
  const larguras = []; let ultimo = 0, antes = dif(0), escuro = antes < -4; const primeiro = escuro;
  for (let i = 1; i < n; i++) {
    const d = dif(i);
    if (escuro ? d > 4 : d < -4) {
      let j = i; while (j > 1 && (escuro ? dif(j - 1) > 0 : dif(j - 1) < 0)) j--;
      const a = dif(j - 1), b = dif(j), x = j - 1 + (a === b ? 0.5 : Math.min(1, Math.max(0, a / (a - b))));
      larguras.push(x - ultimo); ultimo = x; escuro = !escuro;
    }
  }
  larguras.push(n - ultimo);
  return { larguras, primeiro };
}

function digito(w, i, tabelas) {
  const t = w[i] + w[i + 1] + w[i + 2] + w[i + 3];
  let melhor = null, segundo = 9;
  for (const nome of tabelas) (nome === 'L' ? L : G).forEach((p, d) => {
    let e = 0; for (let k = 0; k < 4; k++) e += Math.abs(w[i + k] * 7 / t - p[k]);
    if (!melhor || e < melhor.e) { segundo = melhor?.e ?? 9; melhor = { d, nome, e }; } else if (e < segundo) segundo = e;
  });
  return melhor.e < 1.6 && segundo - melhor.e > 0.15 ? melhor : null;
}

function decodificar(w, i, lado) { // lado: 6 no EAN-13, 4 no EAN-8
  const total = 3 + lado * 4 + 5 + lado * 4 + 3, modulos = 11 + lado * 14;
  if (i + total > w.length) return null;
  let s = 0; for (let k = 0; k < total; k++) s += w[i + k];
  const m = s / modulos, um = k => w[k] > m * 0.35 && w[k] < m * 1.9;
  const meio = i + 3 + lado * 4, fim = meio + 5 + lado * 4;
  if (m < 0.8 || ![i, i + 1, i + 2, meio, meio + 1, meio + 2, meio + 3, meio + 4, fim, fim + 1, fim + 2].every(um)) return null;
  if ((w[i - 1] ?? 99) < m * 4 || (w[fim + 3] ?? 99) < m * 4) return null;
  let c = '', par = '';
  for (let k = 0; k < lado; k++) { const d = digito(w, i + 3 + k * 4, lado === 6 ? 'LG' : 'L'); if (!d) return null; c += d.d; par += d.nome; }
  for (let k = 0; k < lado; k++) { const d = digito(w, meio + 5 + k * 4, 'L'); if (!d) return null; c += d.d; }
  if (lado === 6) { const p = PARIDADE.indexOf(par); if (p < 0) return null; c = p + c; }
  return digitoCerto(c) ? c : null;
}

export function lerLinha(v) {
  const { larguras, primeiro } = faixas(v);
  for (const [w, escuro] of [[larguras, primeiro], [[...larguras].reverse(), larguras.length % 2 ? primeiro : !primeiro]])
    for (let i = escuro ? 0 : 1; i < w.length; i += 2) { const c = decodificar(w, i, 6) ?? decodificar(w, i, 4); if (c) return c; }
  return null;
}

/** Procura em linhas deitadas e em pé. Só aceita um código lido igual em duas linhas. */
export function lerImagem({ data, width: w, height: h }) {
  const cinza = (x, y) => { const i = (y * w + x) * 4; return (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10; };
  const votos = {};
  for (const [tam, linhas, em] of [[w, h, (i, l) => cinza(i, l)], [h, w, (i, l) => cinza(l, i)]])
    for (let k = 1; k < 28; k++) {
      const l = Math.floor(linhas * k / 28), v = new Float64Array(tam);
      for (let i = 0; i < tam; i++) v[i] = (em(i, l) + em(i, Math.min(linhas - 1, l + 1))) / 2;
      const c = lerLinha(v);
      if (c && (votos[c] = (votos[c] ?? 0) + 1) >= 2) return c;
    }
  return null;
}

/** Liga a câmera e chama achou(codigo) uma vez. Devolve a função que desliga. */
export async function ligarLeitor(video, achou) {
  const fluxo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
  let ativo = true; const parar = () => { ativo = false; fluxo.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  try {
    video.srcObject = fluxo; await video.play();
    fluxo.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    let nativo = null;
    try { if ((await BarcodeDetector.getSupportedFormats()).includes('ean_13')) nativo = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'code_128'] }); } catch { /* usa o daqui */ }
    const tela = document.createElement('canvas'), g = tela.getContext('2d', { willReadFrequently: true });
    (async () => {
      while (ativo) {
        let c = null;
        if (video.videoWidth) {
          try { if (nativo) c = (await nativo.detect(video))[0]?.rawValue; } catch { nativo = null; }
          if (!nativo) {
            const e = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
            tela.width = video.videoWidth * e; tela.height = video.videoHeight * e;
            g.drawImage(video, 0, 0, tela.width, tela.height);
            c = lerImagem(g.getImageData(0, 0, tela.width, tela.height));
          }
        }
        if (c && ativo) { parar(); achou(c); return; }
        await new Promise(r => setTimeout(r, 90));
      }
    })();
  } catch (e) { parar(); throw e; }
  return parar;
}
