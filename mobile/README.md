# A Minha Casa — app Android em desenvolvimento

Instalar dependências com `npm ci`; executar `npm run typecheck`, `npm test` e `npx expo start` para desenvolvimento. Consultar `../docs/PLANO-REFORMULACAO.md` antes de configurar o backend.

O modo partilhado depende de um projeto Supabase de desenvolvimento, Google OAuth e uma instalação com esquema de autenticação configurado. O modo local é independente e os seus dados não são enviados para a casa partilhada. Ainda não existe APK de distribuição nem atualização automática.

## APK de piloto

O workflow manual **Android pilot APK** gera uma APK assinada para testes, depois de configurar as variáveis públicas `INVENTORY_DEV_SUPABASE_URL` e `INVENTORY_DEV_SUPABASE_ANON_KEY` e os segredos `INVENTORY_ANDROID_KEYSTORE_BASE64`, `INVENTORY_ANDROID_KEYSTORE_PASSWORD`, `INVENTORY_ANDROID_KEY_ALIAS` e `INVENTORY_ANDROID_KEY_PASSWORD` no GitHub. Usa uma keystore própria para esta app, guardada e copiada em segurança fora do repositório. O workflow não publica na Play Store e ainda tem de ser executado e validado.

O identificador `pt.fafrancisco.aminhacasa.dev` é provisório e só serve para piloto. Antes de distribuição definitiva, escolher identificador, URL de retorno OAuth e chave de assinatura; alterar o identificador após distribuição cria uma app distinta. Não reutilizar configurações ou segredos da reward-app. Esta versão não publica atualizações OTA.
