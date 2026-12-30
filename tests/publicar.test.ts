import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
// @ts-expect-error script Node em JavaScript, sem declarações
import { montarAssercao, publicar } from '../scripts/publicar.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const conta = { client_email: 'ci@exemplo.iam.gserviceaccount.com', private_key: privateKey };

/** Loja falsa: cada trecho de URL devolve a próxima resposta da sua fila. */
function lojaFalsa(respostas: Record<string, unknown[]>) {
  const chamadas: string[] = [];
  const buscar = async (url: string) => {
    const trecho = Object.keys(respostas).find((t) => url.endsWith(t))!;
    chamadas.push(trecho);
    const corpo = respostas[trecho]!.shift();
    return new Response(JSON.stringify(corpo), { status: 200 });
  };
  return { buscar, chamadas };
}

const rodar = (buscar: unknown) =>
  publicar({ zip: Buffer.from('zip'), conta, publisherId: 'p', itemId: 'i', buscar, esperar: async () => {}, registrar: () => {} });

describe('publicação na Chrome Web Store', () => {
  it('assina o JWT da conta de serviço', () => {
    const [cabecalho, corpo, assinatura] = montarAssercao(conta, 1000).split('.');
    expect(createVerify('RSA-SHA256').update(`${cabecalho}.${corpo}`).verify(publicKey, assinatura, 'base64url')).toBe(true);
    expect(JSON.parse(Buffer.from(corpo, 'base64url').toString())).toMatchObject({ iss: conta.client_email, iat: 1000, exp: 4600 });
  });

  it('espera o envio assíncrono antes de submeter', async () => {
    const { buscar, chamadas } = lojaFalsa({
      '/token': [{ access_token: 't' }],
      ':fetchStatus': [{}, { lastAsyncUploadState: 'IN_PROGRESS' }, { lastAsyncUploadState: 'SUCCEEDED' }],
      ':upload': [{ uploadState: 'IN_PROGRESS' }],
      ':publish': [{ state: 'PENDING_REVIEW' }],
    });
    await expect(rodar(buscar)).resolves.toBe('PENDING_REVIEW');
    expect(chamadas).toEqual(['/token', ':fetchStatus', ':upload', ':fetchStatus', ':fetchStatus', ':publish']);
  });

  it('não envia nada se já houver versão em revisão', async () => {
    const { buscar, chamadas } = lojaFalsa({
      '/token': [{ access_token: 't' }],
      ':fetchStatus': [{ submittedItemRevisionStatus: { state: 'PENDING_REVIEW' } }],
    });
    await expect(rodar(buscar)).rejects.toThrow('em revisão');
    expect(chamadas).toEqual(['/token', ':fetchStatus']);
  });

  it('não submete quando o envio falha', async () => {
    const { buscar, chamadas } = lojaFalsa({
      '/token': [{ access_token: 't' }],
      ':fetchStatus': [{}],
      ':upload': [{ uploadState: 'FAILED' }],
    });
    await expect(rodar(buscar)).rejects.toThrow('FAILED');
    expect(chamadas).not.toContain(':publish');
  });

  it('mostra a mensagem da API no erro HTTP', async () => {
    const buscar = async () => new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'conta desconhecida' }), { status: 400 });
    await expect(rodar(buscar)).rejects.toThrow('conta desconhecida');
  });
});
