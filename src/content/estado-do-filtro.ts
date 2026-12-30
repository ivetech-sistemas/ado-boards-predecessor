/**
 * Lembra se o filtro "Sem bloqueios" está ligado. Fica em chrome.storage.local, fora das opções:
 * é o estado da tela neste computador, e a página de opções não deve sobrescrevê-lo.
 */
const CHAVE = 'filtroSemBloqueio';

export async function carregarFiltro(): Promise<boolean> {
  try {
    const bruto = await chrome.storage.local.get(CHAVE);
    return bruto[CHAVE] === true;
  } catch (e) {
    console.warn('[predecessores] não foi possível ler o filtro; começando desligado.', e);
    return false;
  }
}

export async function salvarFiltro(ligado: boolean): Promise<void> {
  try {
    await chrome.storage.local.set({ [CHAVE]: ligado });
  } catch (e) {
    console.warn('[predecessores] não foi possível salvar o filtro.', e);
  }
}
