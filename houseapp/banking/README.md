# Instalar no telemóvel · A Minha Casa LAB

[Instalar o conector pelo GitHub na Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/Fafrancisco/inventory-app/tree/house-lab-ais-v1/houseapp/banking)

1. Abre o botão no navegador onde tens sessão na Cloudflare. Confirma o plano **Workers Free**. Se pedirem pagamento ou um upgrade, para. Se for preciso escolher um subdomínio workers.dev gratuito, usa um nome sem dados pessoais.
2. Liga o GitHub e cria **uma cópia nova e privada** chamada `house-lab-ais` e um Worker com o mesmo nome. A origem é só a pasta `houseapp/banking` da branch `house-lab-ais-v1`. Não escolhas a Inventory App como destino. Limita as permissões à cópia. Não avances se forem exigidas permissões gerais sobre repositórios de produção. Cada alteração na branch principal da cópia pode atualizar o Worker. Mantém a cópia protegida.
3. Escolhe **Deploy**. Não introduzas chaves no GitHub nem nas variáveis de compilação. O projeto configura o Durable Object SQLite automaticamente e começa sem acesso a bancos.
4. Abre o endereço HTTPS do Worker publicado em workers.dev. A página inicial mostra os endereços para copiar. Usa o endereço terminado em `/callback` no passo 2 do guia abaixo. No LAB usa o endereço sem `/callback`. Gera a identificação do dispositivo.
5. Segue a página para guardar **todos os seis** segredos no Worker em **Settings → Variables and Secrets**, tipo **Secret**, numa só publicação. Gera DATA_KEY antes de guardar PRIVATE_KEY. A página desaparece ao guardar uma destas duas chaves. A chave gerada só existe nessa página e na área de transferência até ser guardada. Nunca substituas uma chave em uso. Não uses serviços online para abrir ou converter o PEM. Não envies ficheiros ou capturas com segredos.
6. No LAB, toca em **Validar conector gratuito** e autoriza apenas a consulta das tuas contas. A configuração no telemóvel substitui os comandos de instalação e ativação no computador. Não executes os dois métodos no mesmo conector.

Apenas o titular pode confirmar o plano e a autorização. Se o botão não reconhecer esta branch, não prossigas com a branch main. O guia de computador abaixo continua disponível como alternativa.

---
# Bancos pessoais · A Minha Casa LAB

**Para experimentar já**, abre Finanças → Bancos → Ver demonstração. No perfil de demonstração os três exemplos aparecem diretamente. Não precisas de criar contas para esta opção.

**Para consultar dados reais**, precisas de um computador com Node.js 24 e Git, do telemóvel e de duas contas pessoais gratuitas. O processo abaixo instala um conector privado teu. Não disponibiliza dados a outro perfil da casa. Se te pedirem um plano pago, cartão de pagamento para mudar de plano ou um contrato comercial, interrompe a configuração.

## 1. Criar o conector pessoal

1. Cria uma conta em [Cloudflare](https://dash.cloudflare.com/sign-up). Confirma **Workers Free** e configura um subdomínio workers.dev. Não é necessário comprar um domínio.
2. No computador abre o terminal. Obtém o código do LAB e autentica-te na conta gratuita. O comando de instalação cria um Worker com um nome aleatório e um Durable Object SQLite. Não é preciso instalar as dependências privadas da app.

```sh
git clone --depth 1 --single-branch --branch feature/houseapp-phase1-isolated-20270101 https://github.com/Fafrancisco/inventory-app.git casa-lab
cd casa-lab/houseapp/banking
npx --yes wrangler@4.177.0 login
node setup.mjs deploy
```

3. Guarda o endereço HTTPS terminado em workers.dev que aparece no terminal e mantém esta pasta. Até à configuração dos segredos, é normal o endereço devolver «Indisponível».

## 2. Registar uma aplicação na Enable Banking

1. Cria a tua conta na [Enable Banking](https://enablebanking.com/sign-in/). Lê as [condições de utilização pessoal](https://enablebanking.com/terms/).
2. Em **API applications**, regista uma aplicação **Production** para uso pessoal restrito. Escolhe exclusivamente **AIS** (consulta de informação). Se o painel não permitir restringir o acesso a AIS, não avances. O LAB bloqueia aplicações com acesso a iniciação de pagamentos. O modo Sandbox não dá acesso às tuas contas.
3. No endereço de retorno, usa o URL exato do teu Worker seguido de `/callback`. Por exemplo, para `https://house-lab-ais-exemplo.utilizador.workers.dev`, o retorno será `https://house-lab-ais-exemplo.utilizador.workers.dev/callback`. Usa os teus próprios dados e declarações no formulário.
4. Deixa o painel gerar a chave. Guarda o ficheiro original `<id>.pem` em local privado fora do projeto, sem o renomear. Não o envies por chat nem o coloques no GitHub ou no telemóvel.
5. Segue [Activate by linking accounts](https://enablebanking.com/docs/api/linked-accounts/) para associar apenas contas tuas e confirma que a aplicação ficou ativa em modo restrito. Esta associação e o consentimento pedido pelo LAB são passos distintos.

## 3. Associar o telemóvel

1. Entra no LAB com Google, desbloqueia Finanças e abre **Bancos**. Introduz o endereço do teu Worker sem `/callback`. Toca em **Gerar identificação deste dispositivo**.
2. Na mesma pasta do terminal, executa o comando abaixo. Usa o identificador PAIR_HASH apresentado na app e o caminho local do ficheiro PEM quando o programa pedir. Não introduzas os dados de acesso do banco.

```sh
node setup.mjs activate
```

3. Após confirmação, o programa envia a chave privada da aplicação, o identificador, a chave de cifragem e a configuração para os segredos do teu Worker através do Wrangler. O ficheiro PEM continua no computador. Não guardes estes valores em ficheiros de projeto. O identificador PAIR_HASH é um resumo, o segredo de emparelhamento fica no SecureStore do dispositivo.
4. Toca em **Validar conector gratuito**. A verificação confirma a identidade da aplicação, ambiente, estado ativo, serviço AIS e URL de retorno. O plano comercial e a titularidade dependem da tua confirmação, não são devolvidos pela API.
5. Autoriza um banco de cada vez. Confirma a identidade da instituição e os dados solicitados antes de aceitar. A autorização decorre no navegador e no banco. Após o retorno, fecha a página, desbloqueia o LAB e abre **Finanças → Bancos → Consultar estado das ligações**. Toca em **Atualizar saldo e movimentos**.

## Dados e limites

- O catálogo é consultado para clientes particulares em Portugal e, no caso da Trade Republic, também na Alemanha. Uma correspondência de catálogo não garante que o teu produto ou IBAN seja elegível. Não há substituição automática do ActivoBank pelo BCP.
- A autorização pede saldos e movimentos por até 90 dias, sujeita aos limites e à validade efetiva do banco. O conector opera com até oito contas por ligação. Por conta, mostra até 100 movimentos contabilizados da primeira página nos últimos 30 dias. Um aviso indica resultados parciais. São aceites EUR, USD, GBP e CHF com até duas casas decimais. O total só soma saldos EUR do mesmo tipo com cobertura completa das ligações ativas.
- A atualização automática é opcional, só funciona com Bancos aberto e desbloqueado e verifica se passaram seis horas. O limite local é de quatro atualizações por banco em 24 horas, com intervalo mínimo de um minuto. O banco pode aplicar limites inferiores. Cada consulta substitui a anterior. Só se excluem duplicados exatos com a mesma referência na mesma conta.
- A Trade Republic pode omitir descrições. Não se inferem comerciantes, juros ou Saveback. O módulo não consulta títulos nem envia pagamentos. [Limitações da Trade Republic](https://enablebanking.com/docs/markets/de/).
- A sessão e a última consulta ficam cifradas no Worker pessoal. O acesso é limitado ao segredo do dispositivo. O conector processa os dados em claro durante a consulta, com a chave de cifragem guardada separadamente como segredo do Worker. Não há envio de saldos ou movimentos bancários para a casa partilhada, o Supabase, o inventário ou as cópias locais. Uma consulta anterior pode permanecer visível até à próxima verificação ou expiração se revogares diretamente no banco.
- Para desligar, escolhe **Revogar acesso** por banco, confirma no banco e elimina a associação no painel da Enable Banking se necessário. Só depois usa **Desassociar dispositivo**. Se perderes o telemóvel, revoga na origem e desativa o Worker. A desassociação local, por si só, não revoga consentimentos. Usa um conector distinto para cada titular.

[Preços Workers](https://developers.cloudflare.com/workers/platform/pricing/) · [Limites de armazenamento](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Referência da API](https://enablebanking.com/docs/api/reference/)
