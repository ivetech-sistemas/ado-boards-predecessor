// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aplicarFiltro,
  ATRIBUTO_OCULTO,
  atualizarToggle,
  limparFiltro,
  montarToggle,
  posicionarToggle,
} from '../src/dom/filtro';
import { acharCards, acharLinhasRecolhidas, cardDoElemento } from '../src/dom/seletores';

const fixture = (nome: string) => readFileSync(join(__dirname, 'fixtures', nome), 'utf-8');
const bloqueados =
  (...ids: number[]) =>
  (id: number) =>
    ids.includes(id);
const oculto = (el: Element) => el.hasAttribute(ATRIBUTO_OCULTO);

describe('filtro no taskboard (fixture do spike: PBI 7886 e task 7957 na mesma linha)', () => {
  beforeEach(() => {
    document.body.innerHTML = fixture('taskboard.html');
    // Linha recolhida, como na tela: sem card, com o ID do pai no data-row.
    document.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      '<tr><td class="taskboard-collapsed-row" data-row="8904" data-iscollapsed="true">PBI recolhido</td></tr>',
    );
  });

  const cards = () => acharCards(document, 'taskboard');
  const recolhidas = () => acharLinhasRecolhidas(document);
  const linhas = () => [...document.querySelectorAll('tr')].map(oculto);
  const filtrar = (...ids: number[]) => aplicarFiltro(document, cards(), recolhidas(), bloqueados(...ids));

  it('task bloqueada continua na tela: o filtro vale só para o backlog', () => {
    const [pai, task] = cards();
    expect(filtrar(7957)).toBe(0);
    expect([oculto(pai!.el), oculto(task!.el)]).toEqual([false, false]);
    expect(linhas()).toEqual([false, false]);
  });

  it('pai bloqueado esconde a linha inteira, com as tasks', () => {
    expect(filtrar(7886)).toBe(1);
    expect(linhas()).toEqual([true, false]);
  });

  it('linha recolhida de pai bloqueado some', () => {
    expect(recolhidas().map((l) => l.id)).toEqual([8904]);
    expect(filtrar(8904)).toBe(1);
    expect(linhas()).toEqual([false, true]);
  });

  it('reaplica sem deixar marca velha e desliga voltando ao normal', () => {
    filtrar(7886, 8904);
    filtrar(7957);
    expect(linhas()).toEqual([false, false]);
    limparFiltro(document);
    expect(document.querySelectorAll(`[${ATRIBUTO_OCULTO}]`)).toHaveLength(0);
  });

  it('card ainda sem dados fica visível', () => {
    expect(aplicarFiltro(document, cards(), recolhidas(), () => null)).toBe(0);
    expect(document.querySelectorAll(`[${ATRIBUTO_OCULTO}]`)).toHaveLength(0);
  });
});

describe('filtro no board', () => {
  it('esconde só o card bloqueado', () => {
    document.body.innerHTML = `<div data-column="a">
      <div class="wit-card" data-itemid="1"></div><div class="wit-card" data-itemid="2"></div></div>`;
    const cards = acharCards(document, 'board');
    expect(aplicarFiltro(document, cards, [], bloqueados(2))).toBe(1);
    expect(cards.map((c) => oculto(c.el))).toEqual([false, true]);
  });
});

describe('botão do filtro', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('avisa o clique sem deixar o evento subir', () => {
    const aoAlternar = vi.fn();
    const acima = vi.fn();
    document.body.addEventListener('click', acima, { once: true });
    const botao = montarToggle(document, aoAlternar);
    document.body.appendChild(botao);
    botao.click();
    expect(aoAlternar).toHaveBeenCalledOnce();
    expect(acima).not.toHaveBeenCalled();
  });

  it('mostra o estado e quantos ficaram ocultos', () => {
    const botao = montarToggle(document, () => {});
    atualizarToggle(botao, true, 3);
    expect(botao.getAttribute('aria-checked')).toBe('true');
    expect(botao.textContent).toBe('Sem bloqueios3 ocultos');
    atualizarToggle(botao, false, 0);
    expect(botao.getAttribute('aria-checked')).toBe('false');
    expect(botao.textContent).toBe('Sem bloqueios');
  });

  it('entra no começo da barra de ícones, sem flutuar', () => {
    document.body.innerHTML = `<div class="sprints-tabbar-header-commandbar bolt-header-commandbar-button-group"><button>Filtro</button></div>`;
    const botao = montarToggle(document, () => {});
    posicionarToggle(document, botao, true);
    posicionarToggle(document, botao, true);
    expect(document.querySelectorAll('.ivt-pred-filtro')).toHaveLength(1);
    expect(document.body.firstElementChild!.firstElementChild).toBe(botao);
    expect(botao.classList.contains('ivt-pred-filtro-flutuante')).toBe(false);
  });

  it('sem a barra de ícones, flutua uma vez só e não conta como card', () => {
    const botao = montarToggle(document, () => {});
    posicionarToggle(document, botao, false);
    expect(botao.isConnected).toBe(false);
    posicionarToggle(document, botao, true);
    posicionarToggle(document, botao, true);
    expect(document.querySelectorAll('.ivt-pred-filtro')).toHaveLength(1);
    expect(botao.classList.contains('ivt-pred-filtro-flutuante')).toBe(true);
    expect(cardDoElemento(botao.firstElementChild, 'board')).toBeNull();
  });
});
