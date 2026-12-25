// Preços compartilhados: cópia neste aparelho, fila do que falta enviar e atualização na hora.
import { aleatorio } from './core.js';

const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };

export class Dados {
  /** aoMudar é chamado quando a lista ou a situação da conexão muda. */
  constructor(banco, loja, aoMudar) {
    Object.assign(this, { loja, aoMudar, url: `${banco}/lojas/${loja}`, ligado: false, recusado: false, falhaDisco: false });
    this.servidor = ler('lista:' + loja, {});
    this.fila = ler('fila:' + loja, {});
    this.carregou = localStorage.getItem('lista:' + loja) !== null;
  }

  guardar(o, v) {
    try { localStorage.setItem(`${o}:${this.loja}`, JSON.stringify(v)); this.falhaDisco = false; return true; } catch { this.falhaDisco = true; return false; }
  }

  iniciar() {
    this.conectar();
    addEventListener('online', () => this.conectar());
    // O celular corta a conexão com a tela apagada; ao voltar, busca os preços de novo.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.conectar(); });
    setInterval(() => { if (!document.hidden) { if (!this.ligado) this.conectar(); else this.enviar(); } }, 10000);
  }

  conectar() {
    this.fluxo?.close();
    const f = this.fluxo = new EventSource(`${this.url}/produtos.json`);
    const mudou = e => {
      if (f !== this.fluxo) return;
      const { path, data } = JSON.parse(e.data);
      e.type === 'patch' ? Object.entries(data).forEach(([k, v]) => this.aplicar(`${path}/${k}`, v)) : this.aplicar(path, data);
      this.ligado = this.carregou = true; this.recusado = false;
      this.guardar('lista', this.servidor);
      this.aoMudar(); this.enviar();
    };
    f.addEventListener('put', mudou);
    f.addEventListener('patch', mudou);
    f.addEventListener('cancel', () => { if (f === this.fluxo) { this.recusado = true; this.desligou(f); } });
    f.onerror = () => { if (f === this.fluxo) { this.desligou(f); this.verificar(); } };
  }
  desligou(f) { f.close(); this.ligado = false; this.aoMudar(); }
  /** O fluxo não diz por que falhou; uma consulta simples diz se foi o código. */
  async verificar() {
    try {
      const r = await fetch(`${this.url}/produtos.json?shallow=true`);
      this.recusado = r.status === 401 || r.status === 403;
      this.aoMudar();
    } catch { /* sem internet */ }
  }

  aplicar(caminho, valor) {
    const partes = caminho.split('/').filter(Boolean);
    if (!partes.length) { this.servidor = valor ?? {}; return; }
    let o = this.servidor;
    for (const p of partes.slice(0, -1)) o = o[p] ??= {};
    if (valor === null) delete o[partes.at(-1)]; else o[partes.at(-1)] = valor;
  }

  /** O que a pessoa vê: o que está no servidor, com as mudanças daqui por cima. */
  lista() {
    const tudo = { ...this.servidor };
    for (const [id, m] of Object.entries(this.fila)) if (!m.conflito && !m.erro) tudo[id] = m.produto;
    return Object.entries(tudo).filter(([, p]) => p && !p.apagado && p.nome).map(([id, p]) => ({ ...p, id, formas: Object.values(p.formas ?? []) }));
  }
  pegar(id) { return this.lista().find(p => p.id === id); }
  esperando() { return Object.values(this.fila).filter(m => !m.conflito && !m.erro).length; }
  problemas() { return Object.entries(this.fila).filter(([, m]) => m.conflito || m.erro).map(([id, m]) => ({ id, ...m })); }

  /** Grava aqui e envia. Devolve false se o aparelho não tem espaço. */
  salvar(id, produto, foto) {
    const antes = this.fila[id], op = aleatorio();
    const { id: _, ...p } = produto;
    const m = { produto: { ...p, op, rev: (this.servidor[id]?.rev ?? 0) + 1, em: Date.now() }, ops: [...(antes?.ops ?? []), op].slice(-20), foto: antes?.foto };
    if (foto) { m.foto = foto; m.produto.foto = aleatorio(); }
    this.fila[id] = m;
    if (!this.guardar('fila', this.fila)) { if (antes) this.fila[id] = antes; else delete this.fila[id]; return false; }
    this.aoMudar(); this.enviar();
    return true;
  }
  descartar(id) { delete this.fila[id]; this.guardar('fila', this.fila); this.aoMudar(); }
  insistir(id) { const m = this.fila[id]; if (m) this.salvar(id, m.produto); }

  async enviar() {
    if (this.enviando) { this.denovo = true; return; }
    this.enviando = true;
    try {
      do {
        this.denovo = false;
        for (const id of Object.keys(this.fila)) if (!this.fila[id].conflito && !this.fila[id].erro) await this.enviarUm(id);
      } while (this.denovo);
    } catch { /* sem internet: tenta de novo sozinho */ } finally { this.enviando = false; this.aoMudar(); }
  }

  async enviarUm(id) {
    const m = this.fila[id], p = m.produto;
    const put = (caminho, corpo) => fetch(`${this.url}/${caminho}.json`, { method: 'PUT', body: JSON.stringify(corpo) });
    if (m.foto) {
      const r = await put('fotos/' + p.foto, m.foto);
      if (r.status >= 500) throw new Error('servidor');
      if (!r.ok && !(await fetch(`${this.url}/fotos/${p.foto}.json`).then(x => x.json()))) return this.marcar(id, p.op, { erro: true });
    }
    const velha = this.servidor[id]?.foto;
    const r = await put('produtos/' + id, { ...p, em: { '.sv': 'timestamp' } });
    if (r.ok) {
      this.confirmar(id, p.op, await r.json());
      if (velha && velha !== p.foto) fetch(`${this.url}/fotos/${velha}.json`, { method: 'DELETE' }).catch(() => {});
      return;
    }
    if (r.status >= 500 || r.status === 429) throw new Error('servidor');
    const c = await fetch(`${this.url}/produtos/${id}.json`);
    if (c.status === 401 || c.status === 403) { this.recusado = true; return; }
    if (!c.ok) throw new Error('servidor');
    const atual = await c.json();
    if (atual) this.servidor[id] = atual;
    if (atual && m.ops.includes(atual.op)) this.confirmar(id, atual.op, atual); // já tinha chegado; só a resposta se perdeu
    else this.marcar(id, p.op, (atual?.rev ?? 0) >= p.rev ? { conflito: true } : { erro: true });
  }
  marcar(id, op, o) { if (this.fila[id]?.produto.op === op) { Object.assign(this.fila[id], o); this.guardar('fila', this.fila); } }
  confirmar(id, op, salvo) {
    if ((this.servidor[id]?.rev ?? 0) <= salvo.rev) this.servidor[id] = salvo;
    this.guardar('lista', this.servidor);
    const m = this.fila[id];
    if (!m) return;
    if (m.produto.op === op) delete this.fila[id];
    else { m.produto.rev = salvo.rev + 1; if (m.produto.foto === salvo.foto) delete m.foto; this.denovo = true; } // mudou de novo durante o envio
    this.guardar('fila', this.fila);
  }

  /** Foto nunca muda depois de enviada, então fica guardada no aparelho. */
  async foto(p) {
    const m = this.fila[p.id];
    if (m?.foto && m.produto.foto === p.foto) return m.foto;
    const chave = new URL('foto/' + p.foto, location.href).href;
    const c = await globalThis.caches?.open('consultor-fotos').catch(() => null);
    const tem = await c?.match(chave);
    if (tem) return tem.text();
    const r = await fetch(`${this.url}/fotos/${p.foto}.json`);
    const t = r.ok ? await r.json() : null;
    if (typeof t !== 'string' || !t.startsWith('data:image/jpeg;base64,')) return null;
    c?.put(chave, new Response(t)).catch(() => {});
    return t;
  }
}
