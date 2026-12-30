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
 * Esconde os cards bloqueados. No taskboard, pai (PBI, Bug) bloqueado esconde a linha inteira,
 * com as tasks, esteja ela aberta ou recolhida: assim "recolher" não muda o que o filtro mostra.
 * Sem dados (`null`), fica visível. Devolve quantos cards e linhas recolhidas sumiram.
 */
export function aplicarFiltro(
  raiz: ParentNode,
  cards: readonly CardNaTela[],
  recolhidas: readonly CardNaTela[],
  bloqueado: (id: number) => boolean | null,
): number {
  const linhas = new Set<Element>();
  for (const card of cards) {
    const linha = linhaDoTaskboard(card.el);
    if (linha && ehCardPai(card.el) && bloqueado(card.id) === true) linhas.add(linha);
  }

  const alvos = new Set<Element>(linhas);
  let ocultos = 0;
  for (const card of cards) {
    const linha = linhaDoTaskboard(card.el);
    if (linha && linhas.has(linha)) ocultos++;
    else if (bloqueado(card.id) === true) {
      alvos.add(card.el);
      ocultos++;
    }
  }
  for (const { el, id } of recolhidas) {
    if (bloqueado(id) === true) {
      alvos.add(el);
      ocultos++;
    }
  }

  sincronizar(raiz, alvos);
  return ocultos;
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
    ? 'Mostrando só os cards sem predecessor em aberto. Clique para ver todos.'
    : 'Mostrar só os cards sem predecessor em aberto';
  if (botao.title !== dica) botao.title = dica;
}
