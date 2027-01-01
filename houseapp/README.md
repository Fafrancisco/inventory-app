# A Minha Casa · Fase 1

Aplicação Android de laboratório separada da Inventory App. Usa dados fictícios ou criados no dispositivo. O catálogo de códigos de barras pode consultar o Open Food Facts. Não introduzir dados pessoais, contas bancárias ou chaves de produção.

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
- Apenas navegação local. Início mostra contagens. Inventário, Compras e Mais reutilizam o SQLite e os fluxos locais. A aplicação original mantém o modo partilhado e os separadores habituais.
- Finanças exige validação local do dispositivo. O acesso expira após 120 segundos de inatividade e ao perder foco. O estado em memória não sobrevive ao arranque. O ecrã protegido bloqueia capturas. Testar cancelamento, mudança de aplicação, biometria e credencial do dispositivo num Android com instalação própria.
- O desbloqueio local nunca concede direitos no servidor. A área não recebe dados financeiros. Nenhuma tabela de produção é alterada. O módulo financeiro começa desativado na base de testes.

## Segurança e recuperação

db/access.sql destina-se exclusivamente ao ensaio local com PGlite. O teste reproduz a relação entre utilizador e casa e simula claims de sessão. O acesso depende de uma adesão explícita ao módulo, de uma sessão provisionada sem revogação e dentro do prazo, de aal2 e do módulo ativo. A saída da casa elimina as autorizações em cascata. As sessões são revogáveis pelo próprio titular. O registo inclui alterações de configuração, entradas no módulo por concessão de permissões e tentativas de revogação. A política não autoriza escrita pelo cliente.

O ensaio em db/backup.mjs usa uma chave independente de 32 bytes entregue pelo operador e AES-256-GCM. Restaura para uma instância vazia, com módulo desativado e dispositivos revogados. O teste usa uma chave efémera e rejeita alterações e chaves erradas. Não é uma rotina de backup da Inventory App nem do SQLite no Android.

## Antes de ligar serviços

1. Disponibilizar projeto de testes separado, com autenticação individual, callback exclusivo, MFA e registo de dispositivos confiáveis. Validar o cancelamento e a expiração de sessão com JWT reais. Ligar a gestão de dispositivos e alertas de acesso à interface. Utilizar armazenamento de chaves independente, rotação e ensaios de recuperação periódicos.
2. Confirmar acesso aos pacotes privados @fafrancisco e validar a integração dos módulos compatíveis. Não copiar o código da framework.
3. Criar uma instalação Android isolada e validar em dispositivo. Verificar que o utilizador consegue alternar entre as duas aplicações sem partilhar dados, sessões ou atualizações. Validar scanner, pesquisa de compras, quantidades, múltiplas marcas e bloqueio. Não usar os segredos, o canal ou o fluxo de publicação da aplicação em produção.
4. Manter o PR em rascunho até concluir os ensaios e esclarecer a verificação Vercel pendente na base. Para descartar o laboratório basta fechar o PR sem merge. Não são necessárias reposições de dados.

## Piloto Android LAB 0.1.1

A versão instalável destina-se a Android ARM64. O job lab-apk compila apenas o ramo de laboratório do repositório, com um certificado temporário exclusivo, sem chaves nem dados de produção. Uma compilação posterior com outra assinatura requer desinstalar exclusivamente a versão LAB, perdendo os dados de teste e cópias locais do LAB.

- Mais → Carregar artigos de exemplo cria cinco artigos e um pedido de compra manual. Repetir a carga inicial não duplica os artigos.
- Mais → Guardar cópia local pede a autenticação do dispositivo. A cópia da base SQLite fica protegida com AES-GCM e a chave guardada no SecureStore do LAB. Só existe uma cópia por instalação. Restaurar substitui os dados locais de compras e inventário, mantendo o registo de atividade separado.
- Finanças não contém contas reais. Confirmar o bloqueio ao mudar de separador, após 120 segundos sem atividade e ao sair da aplicação. Em Mais, verificar os últimos eventos locais.
- O ensaio PGlite continua independente. Não há servidor Supabase, Google OAuth ou sincronização neste APK.
