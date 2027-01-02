# A Minha Casa · LAB 0.1.4

## 2.4.0 · Consolidação multibanco pessoal

Em Início → Consultar resumo multibanco ou Finanças → Bancos, uma abertura assinada consulta o conector. Mantêm-se o orçamento automático, os limites externos nas consultas manuais e a assinatura em primeiro plano. Não existe tarefa nativa com a aplicação fechada.

- Montantes em cêntimos. Só se somam saldos EUR do mesmo tipo. A cobertura incompleta apresenta um subtotal ou indisponibilidade. Trade Republic representa liquidez. O gráfico compara apenas dias com observações compatíveis de todas as contas selecionadas.
- O serviço fornece até 100 movimentos por conta nos últimos 30 dias. As janelas completas substituem o período sobreposto. Uma página parcial é identificada. Pares não ambíguos na mesma data com sinal oposto, mesma moeda e indicação de transferência são candidatos e mantêm-se na lista.
- Histórico separado por perfil, dispositivo e consentimento. O limite é de 180 dias e 3000 movimentos por conta, aplicado a cada atualização. Uma renovação pode reiniciar a série. Os blocos locais são cifrados com expo-crypto, com chaves aleatórias no armazenamento seguro da app-framework. A leitura da última fotografia exige um pedido assinado com dispositivo ativo, chave de sessão correspondente, prazo, contagem e data da consulta válidos. A cache em memória continua limitada a seis horas. O histórico não é enviado para a casa nem incluído na cópia do inventário.
- A revogação confirmada remove o histórico dessa ligação no dispositivo ao receber o painel atualizado. Para eliminar a cópia local de todas as ligações, abrir Consultas e revogação de acessos. As notas permanecem geridas individualmente. As consultas seguintes podem voltar a formar histórico.
- Validar em Android com perfil autorizado, alternância de utilizador, reinício, consentimento expirado, cancelamento da assinatura, consulta parcial, extrato repetido e remoção local. Regressão automática em tests/consolidate.test.mjs e tests/history.test.mjs.

## 2.3.1 · Nova interface

- Início mostra o registo financeiro da casa em modo de leitura. O gráfico reconstrói saldos diários ou mensais com base nas aberturas e movimentos registados. Exclui movimentos futuros até à respetiva data. O acesso pessoal aos bancos mantém-se em Finanças → Bancos.
- As marcas do carrinho são temporárias. Confirma cada reposição para atualizar o inventário e escolher a marca ou quantidade. A lista não contém preços.
- Mais reúne a conta, o modo escuro, as atualizações e as cópias locais. A preferência de tema aplica-se ao dispositivo.
- A preparação adapta os estilos e o inventário apenas na pasta gerada do LAB. O runtime Android continua a ser house-lab-014.

## 2.2.12 · Autorizar uma consulta

Em Finanças → Bancos, escolhe Autorizar consulta. O banco pode exigir autenticação própria independentemente da opção selecionada.

- Computador — abre a página /pc do Banking Service LAB indicada no telemóvel. Introduz aí o código pessoal dentro de três minutos. Completa o acesso de leitura em dez minutos a partir do pedido inicial. Nunca partilhes o código ou o endereço de autorização. Iniciar outro pedido substitui o anterior.
- Navegador do telemóvel — abre uma página do navegador Android através de expo-web-browser.
- Aplicação do banco — abre a ligação oficial através do Android, que pode encaminhar para o navegador se a app não suportar essa ligação.

O LAB usa os componentes nativos e o cliente HTTP da app-framework, com o modo de abertura incluído na assinatura. No computador só se introduz o código do LAB na página /pc. A app verifica o estado em primeiro plano e pede a leitura autenticada no fim. Se bloquear, regressa a Bancos. Cancelar o pedido invalida a passagem pendente, sem revogar uma sessão já concluída. A associação inicial da conta no portal da Enable Banking continua a ser necessária.

## 2.2.11 · Complementar sem criar movimentos

Em Finanças → Bancos → Trade Republic, atualiza uma vez para obter a identificação opaca desta conta e abre Ver movimentos → Complementar com extrato. O seletor Android pode bloquear a app. Regressa à mesma conta em dois minutos e escolhe Rever extrato selecionado. Confirma as descrições antes de aplicar. O importador geral de Extratos continua separado e cria lançamentos no livro da casa.

- EUR, até 2 MB e 300 movimentos. CSV ou primeira folha XLSX com Data, Descrição e Valor com sinal ou colunas de entrada e saída. PDF com texto simples ou mapas Unicode suportados, data e valor com sinal ou variação confirmada pelo saldo anterior. A primeira linha sem sinal e sem saldo anterior é ignorada. Sem OCR, documentos protegidos ou garantia de leitura de todos os modelos.
- Apenas datas de contabilização e montantes com sinal que coincidam uma única vez de cada lado numa consulta completa. Confere a conta escolhida. Não se comparam IBAN. Não se criam movimentos. Notas e descrições anteriores são preservadas.
- As notas ficam no armazenamento seguro da app-framework deste dispositivo, separadas por utilizador, dispositivo e ligação. Quando o banco não fornece referência, a associação depende de a combinação de data, moeda e valor continuar única. Ao renovar a ligação, o identificador pode mudar. Para eliminar notas, usa Limpar notas desta conta antes de revogar o acesso. O ficheiro não é enviado ao servidor nem guardado no livro partilhado.
- Os diagnósticos distinguem saldo ausente, inválido, ambíguo e não suportado. Saldos indicativos não entram no total. Sem alteração de permissões bancárias ou de dependências nativas.


## OTA 2.2.6 · Retomar a sessão

Com uma sessão guardada, o pedido de desbloqueio aparece ao abrir, ao regressar do segundo plano e após o tempo de inatividade. Cancelar permite repetir manualmente. O cadeado manual mantém a casa fechada. Testar o regresso a Finanças → Bancos e a Mais → Definições. A app só memoriza os nomes dos ecrãs no mesmo processo e para o mesmo perfil. Não recupera dados dos formulários nem repete operações.

## Bancos e dispositivos · Protocolo v2

Instala o APK ARM64 0.1.4 sobre a versão 0.1.3, sem remover a aplicação. O novo módulo nativo usa Android Keystore com biometria forte por pedido (Android 11 ou superior). O runtime OTA passa a house-lab-014. A versão 0.1.3 não consegue autorizar pedidos bancários v2.

O serviço independente é mantido em [banking-service](https://github.com/Fafrancisco/banking-service). O diretório banking deste repositório documenta o protótipo v1 descontinuado e serve apenas para testes históricos. Não o publiques nem uses as chaves do protótipo.

- Em Finanças → Bancos, identifica o dispositivo principal e segue o guia do conector. Usa um autenticador independente e guarda o código de recuperação fora do telemóvel. Confirma o plano gratuito e usa apenas contas próprias em modo restrito AIS.
- Num segundo dispositivo entra no mesmo perfil Google e pede o registo com o código do autenticador. Em dez minutos verifica os pedidos no principal, compara o identificador completo e aprova com biometria. No segundo toca em Verificar acesso. É necessário verificar manualmente os pedidos.
- Testa a revogação individual, o bloqueio geral, a opção de recuperação e a saída durante uma confirmação antes de associares bancos reais. Recuperar retira acesso a todas as chaves anteriores, consome o código de recuperação e requer um novo código do autenticador para reabrir as consultas.
- O cliente usa a sessão da app-framework, o ciclo de vida do workspace e o cliente HTTP da framework. O Worker confirma as assinaturas e o identificador de perfil. Não recebe o token do Supabase. O cliente oficial exige biometria. Não há atestação remota do hardware. Na OTA 2.2.7, a abertura de Bancos reúne a verificação, o catálogo e a leitura das ligações autorizadas numa única assinatura. A app conserva durante até seis horas uma cópia cifrada em memória. A nova leitura da cópia exige a chave da sessão devolvida pelo conector após validação. Sair da conta limpa a cópia. O SecureStore guarda a identificação do dispositivo confirmado, sem saldos ou movimentos. O bloqueio não apaga informação já apresentada noutro dispositivo nem cancela consentimentos no banco.

## Histórico das fases anteriores

Aplicação Android de laboratório separada da Inventory App. O modo de demonstração e cada conta da casa utilizam bases SQLite separadas. O catálogo de códigos de barras pode consultar o Open Food Facts. Não introduzir dados bancários nem credenciais de serviço.

## Executar e validar

A partir de houseapp, num checkout com mobile/ ao lado e Node 24, executar

```sh
npm ci --ignore-scripts
npm run check
CI=1 EXPO_OFFLINE=1 node_modules/.bin/expo export --platform android
```

O último passo gera um bundle Hermes. Não produz um APK. A pasta src/inventory é gerada a partir do grafo de imports do componente local em mobile/src, sem duplicação de código versionado. Alterar a fonte em mobile e repetir npm run check.

## Separação

- Identidade Android pt.fafrancisco.houseapp.lab e esquema houseapp-lab. O pacote com sufixo .dev da Inventory App já está em uso. OTA ativo no canal lab do projeto Expo @fafrancisco/houseapp-isolated-lab. A pasta de dados Android é distinta quando instalada como aplicação própria.
- O inventário funciona localmente após a entrada. Início mostra contagens. Inventário, Compras e Mais reutilizam o SQLite e os fluxos locais. A aplicação original mantém o modo partilhado e os separadores habituais.
- 2.2.5 · O desbloqueio é único para a casa. Ao mudar de separador, Finanças desmonta e limpa os dados do ecrã. O bloqueio manual, dois minutos sem interação ou a passagem para segundo plano fecham a casa. Cada pedido ao conector mantém a assinatura independente.
- 2.2.10 · Até quatro leituras automáticas bem-sucedidas por banco em 24 horas. Atualizar manualmente usa um pedido assinado distinto e transmite IP e cabeçalhos técnicos à Enable Banking. Só o prazo externo comunicado para a consulta manual desativa o botão por tempo. Os controlos de segurança continuam ativos.
- 2.2.9 · O LAB permite capturas de ecrã em Finanças. Oculta dados pessoais, IBAN, saldos e códigos antes de partilhar imagens. A alteração não controla as aplicações dos bancos.
- O desbloqueio local nunca concede direitos no servidor. Aplicam-se as permissões adicionais descritas na Fase 2.

## Segurança e recuperação

db/access.sql destina-se exclusivamente ao ensaio local com PGlite. O teste reproduz a relação entre utilizador e casa e simula claims de sessão. O acesso depende de uma adesão explícita ao módulo, de uma sessão provisionada sem revogação e dentro do prazo, de aal2 e do módulo ativo. A saída da casa elimina as autorizações em cascata. As sessões são revogáveis pelo próprio titular. O registo inclui alterações de configuração, entradas no módulo por concessão de permissões e tentativas de revogação. A política não autoriza escrita pelo cliente.

O ensaio em db/backup.mjs usa uma chave independente de 32 bytes entregue pelo operador e AES-256-GCM. Restaura para uma instância vazia, com módulo desativado e dispositivos revogados. O teste usa uma chave efémera e rejeita alterações e chaves erradas. Não é uma rotina de backup da Inventory App nem do SQLite no Android.

## LAB 0.1.2 · ff-apps

O ficheiro db/house_lab_import.sql regista a migração única já aplicada. Nunca o executar como rotina de sincronização. A cópia inclui a casa, membros, produtos, artigos, locais, pedidos e movimentos de stock. Exclui credenciais, comandos e identificadores de sessão. Os movimentos ficam no servidor. A aplicação lê apenas os dados necessários ao inventário e à lista de compras.

A função nova public.house_lab_snapshot() usa os privilégios do chamador. Delega a leitura em house_lab.snapshot(), com caminho de pesquisa fixo. Exige autenticação Google, pertença inicial à cópia e pertença atual à casa original. Não existem permissões diretas de leitura ou escrita nas tabelas do LAB para clientes. A base, os recursos, o Auth e as políticas já existentes da Inventory App continuam partilhados. Um token do projeto mantém os direitos que as políticas originais lhe concedem. A versão anterior à sincronização usava apenas a leitura inicial.

No painel Supabase, em Authentication → URL Configuration → Redirect URLs, acrescentar apenas `houseapp-lab://auth/callback`. Preservar Site URL, o callback da Inventory App e a configuração do fornecedor. Testar cancelamento e entrada no Android com cada uma das duas contas. A autenticação usa PKCE S256. Ao abrir a app, escolher Entrar com Google. Na primeira entrada, a importação local é atómica. Sair da conta volta à demonstração. Não existe envio de inventário para produção.

### OTA de sincronização do LAB

A migração db/house_lab_sync.sql acrescenta house_lab.shared_state e a RPC public.house_lab_sync. A leitura valida a sessão Google ativa e as duas adesões à casa. A escrita exige a revisão atual. Uma cópia inicial fica disponível para distinguir alterações locais antigas. A aplicação pede confirmação antes de partilhar essas alterações. Edições de artigos diferentes podem ser combinadas. Alterações divergentes do mesmo artigo e dos seus códigos de barras são decididas no Início. Quantidades representam valores finais, pelo que alterações idênticas contam uma vez. Restaurar uma cópia na casa pode propagar essa reposição.

O LAB guarda a sessão no SecureStore do Android. Ao reabrir ou regressar do segundo plano, desbloquear por biometria forte ou credencial do dispositivo. A abertura exige rede para confirmar a autorização. Com a casa aberta, alterações locais persistem em SQLite e são tentadas de novo após uma falha. A consulta automática ocorre a cada 15 segundos em primeiro plano. Os formulários em edição adiam a atualização. Finanças mantém o bloqueio próprio.

Para retirar o acesso remoto do LAB, revogar EXECUTE nas funções públicas e internas de leitura e sincronização para authenticated e remover apenas o endereço do LAB. Fechar o PR não remove dados nem acessos. Cópias já descarregadas continuam no dispositivo.

## Piloto Android LAB 0.1.3

A versão instalável destina-se a Android ARM64. A partir da versão 0.1.3, a credencial houseapp-lab fica guardada em Expo Credentials. O processo falha se a assinatura ou o projeto mudar, se faltar a chave ou se o plano deixar de ser Free. Preservar esta credencial. Desinstalar apenas o LAB anterior à 0.1.3 apaga as edições locais e cópias dessa instalação.

### Entregas isoladas

- APK inicial [0.1.3](https://github.com/Fafrancisco/inventory-app/releases/tag/house-lab-v0.1.3). A assinatura é verificada antes da publicação. SHA-256 do certificado Android `c3937697fbff71db51451bfb7f17343d03174658389a995a10afafa22338a131`.
- Para publicar uma atualização compatível, alterar houseapp/release-ota.txt com o código final no ramo de laboratório. O workflow valida o projeto e publica no canal lab, ambiente preview e runtime house-lab-013. Sem mudar esse ficheiro, um push normal de código não publica OTA.
- Em Mais → Atualizações, verificar a versão incorporada no primeiro arranque e depois reiniciar para ver o identificador da atualização aplicada. Validar também o arranque sem rede e a persistência de dados. Para recuperar uma atualização anterior, republicar o grupo compatível no canal lab do mesmo projeto.
- Para uma nova versão nativa, atualizar a versão, versionCode, runtime e verificações correspondentes, nome e tag do pré-lançamento no workflow de entrega e houseapp/release-android.txt. Manter a mesma assinatura. Os workflows LAB têm um ramo explícito e não publicam no canal da Inventory App.
- Os ficheiros de assinatura e as palavras-passe nunca devem entrar no Git nem nos artefactos. O processo de assinatura lê apenas a credencial Android do LAB e elimina o ficheiro temporário no fim.

- Mais → Carregar artigos de exemplo cria cinco artigos e um pedido de compra manual. Repetir a carga inicial não duplica os artigos.
- Mais → Guardar cópia local pede a autenticação do dispositivo. A cópia da base SQLite fica protegida com AES-GCM e a chave guardada no SecureStore do LAB. Só existe uma cópia por perfil. Restaurar substitui os dados locais de compras e inventário, mantendo o registo de atividade separado.
- Testar o cancelamento da entrada, o regresso a Finanças sem nova autenticação, o bloqueio da casa a partir de Finanças e o regresso do segundo plano. Verificar que o modo de demonstração só apresenta exemplos e que os pedidos bancários continuam a exigir assinatura.
- O ensaio PGlite continua independente. Não aplicar db/access.sql ao projeto ff-apps.

## Fase 1.1 · App Framework 0.5.0

O LAB usa dependências privadas exatas do GitHub Packages. Para instalar, autorizar a leitura dos pacotes core, http, auth, auth-expo, workspace e sync no repositório consumidor. Configurar a autenticação local do npm fora do Git. O token de Actions só é necessário durante npm ci. Evitar caches públicos com pacotes privados.

- auth-expo e auth tratam do PKCE Google, validação do retorno, SecureStore, renovação de sessão e encerramento local. http valida a origem. A migração da sessão 0.1.3 ocorre após desbloqueio e confirma a leitura antes de remover a entrada antiga.
- core coordena a inicialização e invalida tentativas antigas. workspace limita o acesso ao período em que a casa está aberta. O backend continua a resolver e autorizar a única casa da conta em cada pedido.
- sync coordena leituras e valida revisões. O LAB mantém o SQLite e a lógica de inventário, a associação de códigos de barras, o controlo de concorrência das escritas e as escolhas de resolução de conflitos.
- A biometria do Android e a entrega Expo Updates continuam nos adaptadores do LAB. Não há migração de dados no servidor nem atualização de dependências nativas nesta fase.

Para entregas seguintes manter os pacotes privados, validar instalação limpa e alterar release-ota.txt apenas na revisão testada. Uma entrega de um bundle Hermes previamente compilado e validado não substitui o ensaio de instalação do consumidor no GitHub.

## Fase 2 · Finanças de teste

Apenas dados fictícios em euros. No modo de demonstração a sessão é temporária. No modo Google os dois adultos autorizados veem as mesmas contas de teste. A autorização local não equivale a MFA na API. Nenhuma ligação bancária, consentimento real ou pagamento. As quotas bancárias e renovações só se aplicam quando existir um prestador validado.

- Aplicar db/house_lab_finance.sql uma vez no LAB. A migração começa sem permissões de utilizador. Atribuir finance_grants individualmente após validação com o titular. Para revogar, desativar enabled. Para suspender todo o módulo, desativar todas as concessões. O inventário usa uma função independente.
- A sessão e o workspace vêm da app-framework. O coordenador de leitura verifica a revisão à abertura, por pedido e a cada minuto com o ecrã desbloqueado. A API valida sessão Google, associação ativa e autorização financeira em cada pedido. O cliente mantém o histórico em memória, fora do SQLite e da cópia de inventário. As escritas são condicionadas à revisão. Em caso de dúvida, consultar o histórico antes de repetir. A anulação preserva o lote original. Limites por casa de teste de 10 000 eventos e 20 000 linhas.
- Adicionar uma conta, abrir Extratos e usar o exemplo fictício. Confirmar no segundo dispositivo, importar novamente e verificar as duas exclusões. Anular no histórico e verificar os saldos. As transferências introduzidas manualmente têm duas pernas ligadas. Movimentos importados não têm reconciliação automática entre contas.
- Até 2 MB e 300 movimentos. CSV com Data, Descrição, Valor e Referência opcional ou colunas Débito e Crédito. Excel XLSX com primeira folha simples e datas no sistema de 1900. PDF de texto simples com data, descrição e valor assinado na mesma linha, sem OCR ou cifra. O leitor pode omitir linhas de formatos diferentes. Validar sempre contra o original. O ficheiro não é enviado. O seletor Android pode exigir desbloquear novamente e abrir Finanças em dois minutos.

## Fase 2.1 · Integração da framework 0.5.0 no LAB

Os 12 pacotes aplicáveis são dependências diretas com versão fixa. O GitHub Actions do repositório consumidor precisa de leitura de cada pacote. O código da framework permanece no repositório privado.

- core, auth, auth-expo, http, workspace e sync gerem operações simultâneas, sessão Google, validação da origem HTTPS, identidade da casa e leituras por revisão. As verificações do Android passam pelo adaptador src/device.ts. A autorização no servidor é independente do desbloqueio.
- ui-native fornece o tema, navegação inferior, botões, campos, erros, cartões, cabeçalhos e barras de progresso. O passo prepare adapta os controlos do inventário apenas na árvore gerada do LAB. O override de peer limita-se a ui-native 0.5.0, declarado para RN 0.88.1 e consumido com o RN 0.88.2 do APK. Testar no dispositivo os cinco separadores, teclado, leitor de ecrã, scanner, autenticação e bloqueio.
- storage mantém apenas as duas contagens do início durante cinco minutos como alternativa em caso de falha. A base de inventário, a versão usada na comparação de conflitos e os backups conservam os formatos originais.
- commands associa um UUID a cada gravação financeira. Aplicar db/house_lab_receipts.sql depois de db/house_lab_finance.sql. O SecureStore guarda metadados do pedido sem movimentos. Quando a resposta se perde, a próxima leitura verifica o recibo e fecha o pedido sem reenviar o conteúdo. A versão anterior da API continua disponível para o APK e as OTAs anteriores.
- testing fornece armazenamento em memória e controlo de concorrência nos testes. config é a base de TypeScript com resolução do Expo. release verifica a identidade Android e a impressão das dependências Expo e React Native no lockfile da tag house-lab-v0.1.3. Esta verificação é parcial e não substitui uma validação nativa quando se adicionam módulos ou se altera o projeto Android.
- server é exclusivo de servidores Node. O LAB usa RPC PostgreSQL com controlo de sessão e permissões no Supabase. O cliente continua a usar as APIs Expo para biometria, instalação de OTA e reinício.

## Fase 2.2 · Bancos pessoais

[Configuração e limites do conector AIS](banking/README.md). O separador Bancos é privado e separado do livro de teste da casa. O registo de contas manuais já existente mantém os nomes definidos pelo utilizador. Os novos exemplos usam ActivoBank, Bankinter e Trade Republic. O conector não é publicado no Supabase nem pelo workflow OTA. A demonstração é local. Para ligação real são necessários o Worker pessoal gratuito, a aplicação restrita da Enable Banking e a autorização do titular.

## 2.4.3 · Cofre e extratos anuais

Finanças → Bancos → Abrir ou criar cofre. O utilizador guarda a chave aleatória de recuperação antes de ativar. A chave não é enviada ao servidor. O armazenamento seguro da app-framework fica associado ao perfil e dispositivo. Um segundo dispositivo autorizado precisa da chave original. Sem esta e sem acesso a um dispositivo com a chave não há recuperação.

O cofre é pessoal, independente das contas partilhadas. A aplicação cifra no dispositivo o conteúdo normalizado e comprimido e envia um único bloco autenticado por revisão. A função de acesso exige sessão Google ativa, membro e permissão financeira LAB. As versões em conflito exigem reabertura. Limites por utilizador de 8 MB descomprimidos e 1 MB cifrado. O botão Guardar consultas envia os movimentos disponíveis. Reabrir lê a versão mais recente. O ficheiro PDF, as notas pessoais e os saldos atuais não são enviados como parte da sincronização das consultas. O saldo dos extratos confirmados integra o bloco cifrado. Apagar a memória local ou revogar o banco não elimina o cofre remoto.

Escolher a conta correta antes de importar. Os PDFs do Bankinter e da Trade Republic têm leitores dedicados. O ActivoBank requer texto UTF-8 com disposição das colunas preservada ou uma tabela normalizada CSV/XLSX. PDF protegido sem suporte direto. Os formatos tabulares utilizam o leitor genérico até 300 linhas. O primeiro saldo do Bankinter é inferido. A importação bloqueia intervalos sobrepostos entre ficheiros na mesma conta. As correspondências com as consultas são heurísticas e preservam as duas fontes para reversão. Não se associam automaticamente contas após mudança de consentimento. O período 2026 filtra os movimentos. O gráfico mantém apenas as observações reais do dispositivo.
