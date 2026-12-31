/**
 * Filtro "Sem bloqueios": esconde os cards bloqueados e monta o botão liga/desliga.
 *
 * É a única parte da extensão que muda a aparência do que é do Azure DevOps, e só pondo e
 * tirando os próprios atributos data-ivt-pred-* (o CSS faz o resto). Desligar desfaz tudo.
 */
import { acharBarraDeIcones, CLASSE_DO_FILTRO, ehCardPai, linhaDoTaskboard, type CardNaTela } from './seletores';

export const ATRIBUTO_OCULTO = 'data-ivt-pred-oculto';

function sincronizar(raiz: ParentNode, alvos: ReadonlySet<Element>): void {
  for (const el of raiz.querySelectorAll(`[${ATRIBUTO_OCULTO}]`)) {
    if (!alvos.has(el)) el.removeAttribute(ATRIBUTO_OCULTO);
  }
  for (const el of alvos) {
    if (!el.hasAttribute(ATRIBUTO_OCULTO)) el.setAttribute(ATRIBUTO_OCULTO, '');
  }
}

/**
 * Esconde o que está bloqueado. No board, cada card bloqueado some. No taskboard, o filtro vale só
 * para o item de backlog (PBI, Bug): o pai bloqueado esconde a linha inteira, aberta ou recolhida,
 * e task não é avaliada. Sem dados (`null`), fica visível. Devolve quantos itens sumiram.
 */
export function aplicarFiltro(
  raiz: ParentNode,
  cards: readonly CardNaTela[],
  recolhidas: readonly CardNaTela[],
  bloqueado: (id: number) => boolean | null,
): number {
  const alvos = new Set<Element>();
  for (const card of cards) {
    const linha = linhaDoTaskboard(card.el);
    if (linha && !ehCardPai(card.el)) continue; // task do taskboard
    if (bloqueado(card.id) === true) alvos.add(linha ?? card.el);
  }
  for (const { el, id } of recolhidas) {
    if (bloqueado(id) === true) alvos.add(el);
  }

  sincronizar(raiz, alvos);
  return alvos.size;
}

/** Volta o board ao normal. */
export function limparFiltro(raiz: ParentNode): void {
  sincronizar(raiz, new Set());
}

export function montarToggle(doc: Document, aoAlternar: () => void): HTMLButtonElement {
  const botao = doc.createElement('button');
  botao.type = 'button';
  botao.className = CLASSE_DO_FILTRO;
  botao.setAttribute('role', 'switch');
  botao.setAttribute('aria-checked', 'false');

  for (const [classe, texto] of [
    ['ivt-pred-filtro-trilho', ''],
    ['ivt-pred-filtro-texto', 'Sem bloqueios'],
    ['ivt-pred-filtro-contagem', ''],
  ] as const) {
    const parte = doc.createElement('span');
    parte.className = classe;
    parte.textContent = texto;
    botao.appendChild(parte);
  }

  botao.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    aoAlternar();
  });
  return botao;
}

const CLASSE_FLUTUANTE = 'ivt-pred-filtro-flutuante';

/**
 * Põe o botão no começo da barra de ícones da tela. Se a barra não for achada numa tela que já
 * tem cards, o botão flutua no canto, para o filtro continuar usável.
 */
export function posicionarToggle(doc: Document, botao: HTMLElement, temCards: boolean): void {
  const barra = acharBarraDeIcones(doc);
  if (barra) {
    if (barra.firstElementChild !== botao) barra.prepend(botao);
    botao.classList.remove(CLASSE_FLUTUANTE);
  } else if (temCards && !botao.isConnected) {
    botao.classList.add(CLASSE_FLUTUANTE);
    doc.body.appendChild(botao);
  }
}

/** Só escreve o que mudou, para não gerar mutações à toa. */
export function atualizarToggle(botao: HTMLElement, ligado: boolean, ocultos: number): void {
  const marcado = String(ligado);
  if (botao.getAttribute('aria-checked') !== marcado) botao.setAttribute('aria-checked', marcado);

  const contagem = ligado && ocultos > 0 ? `${ocultos} ${ocultos === 1 ? 'oculto' : 'ocultos'}` : '';
  const elemento = botao.querySelector('.ivt-pred-filtro-contagem');
  if (elemento && elemento.textContent !== contagem) elemento.textContent = contagem;

  const dica = ligado
    ? 'Ocultando os itens com predecessor em aberto (no taskboard, só PBIs e Bugs). Clique para ver todos.'
    : 'Ocultar os itens com predecessor em aberto (no taskboard, só PBIs e Bugs)';
  if (botao.title !== dica) botao.title = dica;
}
