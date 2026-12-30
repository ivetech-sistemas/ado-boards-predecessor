// Envia o zip para a Chrome Web Store (API v2) e submete para revisão. Node puro, sem dependências.
// Uso: node scripts/publicar.mjs predecessores-v{versão}.zip
// Variáveis: CWS_SERVICE_ACCOUNT_JSON (chave da conta de serviço), CWS_PUBLISHER_ID, CWS_EXTENSION_ID
//
// Só atualiza um item que já existe: o primeiro envio é sempre pelo painel.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const API = 'https://chromewebstore.googleapis.com';
const URL_DO_TOKEN = 'https://oauth2.googleapis.com/token';
const ESCOPO = 'https://www.googleapis.com/auth/chromewebstore';
const ESPERA_MS = 5000;
const TENTATIVAS = 60;

const base64url = (valor) => Buffer.from(JSON.stringify(valor)).toString('base64url');

/** JWT assinado com a chave da conta de serviço, trocado depois por um token de acesso. */
export function montarAssercao(conta, agoraSeg) {
  const corpo = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url({
    iss: conta.client_email,
    scope: ESCOPO,
    aud: URL_DO_TOKEN,
    iat: agoraSeg,
    exp: agoraSeg + 3600,
  })}`;
  const assinatura = createSign('RSA-SHA256').update(corpo).sign(conta.private_key, 'base64url');
  return `${corpo}.${assinatura}`;
}

/** Chama e devolve o JSON; erro HTTP vira exceção com a mensagem da API (nunca o token). */
async function chamar(buscar, etapa, url, opcoes) {
  const resposta = await buscar(url, opcoes);
  const texto = await resposta.text();
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch {
    corpo = undefined;
  }
  if (!resposta.ok) {
    const motivo = corpo?.error?.message ?? corpo?.error_description ?? texto.slice(0, 500);
    const detalhes = corpo?.error?.details ? ` ${JSON.stringify(corpo.error.details)}` : '';
    throw new Error(`Falha em "${etapa}" (HTTP ${resposta.status}): ${motivo}${detalhes}`);
  }
  return corpo ?? {};
}

export async function publicar({
  zip,
  conta,
  publisherId,
  itemId,
  buscar = fetch,
  esperar = (ms) => new Promise((ok) => setTimeout(ok, ms)),
  registrar = console.log,
}) {
  const { access_token: token } = await chamar(buscar, 'autenticar', URL_DO_TOKEN, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: montarAssercao(conta, Math.floor(Date.now() / 1000)),
    }),
  });
  const autorizacao = { Authorization: `Bearer ${token}` };
  const item = `publishers/${publisherId}/items/${itemId}`;
  const consultar = () => chamar(buscar, 'consultar o item', `${API}/v2/${item}:fetchStatus`, { headers: autorizacao });

  const antes = await consultar();
  if (antes.submittedItemRevisionStatus?.state === 'PENDING_REVIEW') {
    throw new Error('Já há uma versão em revisão. Espere o resultado ou cancele a revisão no painel e rode de novo.');
  }

  const envio = await chamar(buscar, 'enviar o pacote', `${API}/upload/v2/${item}:upload`, {
    method: 'POST',
    headers: autorizacao,
    body: zip,
  });
  let estado = envio.uploadState;
  for (let i = 0; estado === 'IN_PROGRESS' && i < TENTATIVAS; i++) {
    await esperar(ESPERA_MS);
    estado = (await consultar()).lastAsyncUploadState;
  }
  if (estado !== 'SUCCEEDED') {
    throw new Error(`O envio não terminou bem (estado: ${estado}). A versão precisa ser maior que a da loja; veja o painel.`);
  }
  registrar('Pacote enviado.');

  const publicacao = await chamar(buscar, 'submeter para revisão', `${API}/v2/${item}:publish`, {
    method: 'POST',
    headers: { ...autorizacao, 'Content-Type': 'application/json' },
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }),
  });
  for (const aviso of publicacao.warningInfo?.warnings ?? []) registrar(`Aviso: ${aviso.reason}: ${aviso.description}`);
  if (publicacao.state === 'REJECTED' || publicacao.state === 'CANCELLED') {
    throw new Error(`A loja devolveu o estado ${publicacao.state}; veja o painel.`);
  }
  registrar(`Submetido. Estado: ${publicacao.state}.`);
  return publicacao.state;
}

function obrigatoria(nome) {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Falta a variável ${nome}.`);
  return valor;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const caminho = process.argv[2];
    if (!caminho) throw new Error('Uso: node scripts/publicar.mjs <arquivo.zip>');
    let conta;
    try {
      conta = JSON.parse(obrigatoria('CWS_SERVICE_ACCOUNT_JSON'));
    } catch (e) {
      // A mensagem do JSON.parse pode citar trechos da chave.
      if (e instanceof SyntaxError) throw new Error('CWS_SERVICE_ACCOUNT_JSON não é um JSON válido.');
      throw e;
    }
    await publicar({
      zip: readFileSync(caminho),
      conta,
      publisherId: obrigatoria('CWS_PUBLISHER_ID'),
      itemId: obrigatoria('CWS_EXTENSION_ID'),
    });
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
