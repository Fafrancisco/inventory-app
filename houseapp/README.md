# A Minha Casa · Fase 1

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

- Identidade Android pt.fafrancisco.houseapp.lab e esquema houseapp-lab. O pacote com sufixo .dev da Inventory App já está em uso. OTA desativado e sem projeto EAS associado. A pasta de dados Android é distinta quando instalada como aplicação própria.
- O inventário funciona localmente após a entrada. Início mostra contagens. Inventário, Compras e Mais reutilizam o SQLite e os fluxos locais. A aplicação original mantém o modo partilhado e os separadores habituais.
- Finanças exige validação local do dispositivo. O acesso expira após 120 segundos de inatividade e ao perder foco. O estado em memória não sobrevive ao arranque. O ecrã protegido bloqueia capturas. Testar cancelamento, mudança de aplicação, biometria e credencial do dispositivo num Android com instalação própria.
- O desbloqueio local nunca concede direitos no servidor. A área não recebe dados financeiros. Nenhuma tabela de produção é alterada. O módulo financeiro permanece local e sem dados reais.

## Segurança e recuperação

db/access.sql destina-se exclusivamente ao ensaio local com PGlite. O teste reproduz a relação entre utilizador e casa e simula claims de sessão. O acesso depende de uma adesão explícita ao módulo, de uma sessão provisionada sem revogação e dentro do prazo, de aal2 e do módulo ativo. A saída da casa elimina as autorizações em cascata. As sessões são revogáveis pelo próprio titular. O registo inclui alterações de configuração, entradas no módulo por concessão de permissões e tentativas de revogação. A política não autoriza escrita pelo cliente.

O ensaio em db/backup.mjs usa uma chave independente de 32 bytes entregue pelo operador e AES-256-GCM. Restaura para uma instância vazia, com módulo desativado e dispositivos revogados. O teste usa uma chave efémera e rejeita alterações e chaves erradas. Não é uma rotina de backup da Inventory App nem do SQLite no Android.

## LAB 0.1.2 · ff-apps

O ficheiro db/house_lab_import.sql regista a migração única já aplicada. Nunca o executar como rotina de sincronização. A cópia inclui a casa, membros, produtos, artigos, locais, pedidos e movimentos de stock. Exclui credenciais, comandos e identificadores de sessão. Os movimentos ficam no servidor. A aplicação lê apenas os dados necessários ao inventário e à lista de compras.

A função nova public.house_lab_snapshot() usa os privilégios do chamador. Delega a leitura em house_lab.snapshot(), com caminho de pesquisa fixo. Exige autenticação Google, pertença inicial à cópia e pertença atual à casa original. Não existem permissões diretas de leitura ou escrita nas tabelas do LAB para clientes. A base, os recursos, o Auth e as políticas já existentes da Inventory App continuam partilhados. Um token do projeto mantém os direitos que as políticas originais lhe concedem. A app LAB só chama a função de leitura e fecha exclusivamente a sessão que abriu.

No painel Supabase, em Authentication → URL Configuration → Redirect URLs, acrescentar apenas `houseapp-lab://auth/callback`. Preservar Site URL, o callback da Inventory App e a configuração do fornecedor. Testar cancelamento e entrada no Android com cada uma das duas contas. A autenticação usa PKCE S256. Ao abrir a app, escolher Entrar com Google. Na primeira entrada, a importação local é atómica. Nas seguintes, as edições locais prevalecem. Sair da casa volta à demonstração. Não existe envio para produção nem sincronização das edições entre telemóveis.

Para retirar o acesso remoto do LAB, revogar EXECUTE nas duas funções para authenticated e remover apenas o endereço do LAB. Fechar o PR não remove dados nem acessos. Cópias já descarregadas continuam no dispositivo.

## Piloto Android LAB 0.1.2

A versão instalável destina-se a Android ARM64. O job lab-apk compila apenas o ramo de laboratório do repositório, com um certificado temporário exclusivo, sem chaves nem dados de produção. Uma compilação posterior com outra assinatura requer desinstalar exclusivamente a versão LAB, perdendo os dados de teste e cópias locais do LAB.

- Mais → Carregar artigos de exemplo cria cinco artigos e um pedido de compra manual. Repetir a carga inicial não duplica os artigos.
- Mais → Guardar cópia local pede a autenticação do dispositivo. A cópia da base SQLite fica protegida com AES-GCM e a chave guardada no SecureStore do LAB. Só existe uma cópia por perfil. Restaurar substitui os dados locais de compras e inventário, mantendo o registo de atividade separado.
- Finanças não contém contas reais. Confirmar o bloqueio ao mudar de separador, após 120 segundos sem atividade e ao sair da aplicação. Em Mais, verificar os últimos eventos locais.
- O ensaio PGlite continua independente. Não aplicar db/access.sql ao projeto ff-apps.
