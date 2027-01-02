import { createPrivateKey, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q) => (await rl.question(q + ' ')).trim();
function ensure(condition, why) {
  if (!condition) throw Error(why);
}
const config = 'wrangler.personal.json';
function wrangler(command, args, secret) {
  const run = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['--yes', 'wrangler@4.177.0', ...command, '--config', config, ...args],
    {
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: 'false',
        WRANGLER_HIDE_BANNER: 'true',
      },
      stdio: secret ? ['pipe', 'pipe', 'pipe'] : 'inherit',
      input: secret ? JSON.stringify(secret) : undefined,
    },
  );
  ensure(
    run.status === 0,
    'O Wrangler não concluiu a operação. Confirma a sessão, o plano Free e as permissões. Nenhuma chave será mostrada.',
  );
}
async function main() {
  ensure(
    Number(process.versions.node.split('.')[0]) >= 22,
    'Usa Node 22 ou 24.',
  );
  ensure(
    (await ask(
      'Confirma que a conta Cloudflare usa Workers Free. Escreve FREE para continuar.',
    )) === 'FREE',
    'Operação cancelada.',
  );
  if (!existsSync(config)) {
    const cfg = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
    cfg.name += '-' + randomBytes(6).toString('hex');
    writeFileSync(config, JSON.stringify(cfg, null, 2), { flag: 'wx' });
  }
  const { name } = JSON.parse(readFileSync(config, 'utf8'));
  ensure(/^house-lab-ais-[a-f0-9]{12}$/.test(name), 'Configuração inesperada.');
  if (process.argv[2] === 'deploy') {
    wrangler(['deploy'], []);
    console.log(
      'Guarda o endereço workers.dev apresentado. No painel Enable Banking acrescenta /callback a esse endereço para o retorno HTTPS.',
    );
    return;
  }
  ensure(process.argv[2] === 'activate', 'Usa deploy ou activate.');
  ensure(
    (await ask(
      'Confirmas modo pessoal restrito, só AIS, sem contrato pago e contas próprias? Escreve AIS.',
    )) === 'AIS',
    'Operação cancelada.',
  );
  const url = await ask('Endereço HTTPS do Worker, sem / no fim');
  ensure(
    url.startsWith('https://' + name + '.') &&
      /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url),
    'Usa o endereço deste Worker.',
  );
  const hash = (
    await ask('PAIR_HASH mostrado em Finanças → Bancos')
  ).toLowerCase();
  ensure(/^[a-f0-9]{64}$/.test(hash), 'Identificação inválida.');
  const path = (
    await ask('Caminho local do ficheiro original <id>.pem, nunca o conteúdo')
  ).replace(/^["']|["']$/g, '');
  const id = basename(path, '.pem');
  ensure(
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id),
    'Mantém o nome original do ficheiro PEM.',
  );
  const key = createPrivateKey(readFileSync(path));
  ensure(
    key.asymmetricKeyType === 'rsa' &&
      key.asymmetricKeyDetails.modulusLength >= 2048,
    'É necessária a chave RSA da aplicação pessoal.',
  );
  const lock = 'activated.local';
  ensure(
    !existsSync(lock),
    'Já ativado. Para outro perfil cria um Worker separado numa nova pasta.',
  );
  ensure(
    (await ask(
      'Enviar a chave da aplicação e a configuração como segredos para ' +
        name +
        '? Escreve ATIVAR.',
    )) === 'ATIVAR',
    'Operação cancelada.',
  );
  wrangler(['secret', 'bulk'], [], {
    ORIGIN: url,
    PAIR_HASH: hash,
    MODE: 'PERSONAL_FREE_AIS',
    APP_ID: id,
    PRIVATE_KEY: key.export({ type: 'pkcs8', format: 'pem' }),
    DATA_KEY: randomBytes(32).toString('hex'),
  });
  writeFileSync(lock, name, { flag: 'wx' });
  console.log(
    'Configuração enviada. Toca em Validar conector gratuito no LAB.',
  );
}
main()
  .catch((e) => {
    console.error(
      e.code
        ? 'Não foi possível ler a configuração ou a chave local.'
        : e.message,
    );
    process.exitCode = 1;
  })
  .finally(() => rl.close());
