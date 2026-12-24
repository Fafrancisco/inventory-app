# A Minha Casa — app Android

**Produção pessoal:** os projetos Supabase `inventory-app` e Vercel `inventory-app-api` são usados para dados reais de produção. Ambos se chamavam `inventory-app-dev`; não existe um ambiente de desenvolvimento separado. Não executar testes destrutivos nem limpar dados nesses projetos.

Instalar dependências com `npm ci`; executar `npm run typecheck`, `npm test` e `npx expo start` para desenvolvimento. Consultar `../docs/PLANO-REFORMULACAO.md` antes de configurar o backend.

O modo partilhado depende do Supabase, Google OAuth e uma instalação com esquema de autenticação configurado. O modo local é independente e os seus dados não são enviados para a casa partilhada. A partir da versão 1.0.3, o APK assinado suporta atualizações OTA de JavaScript e recursos compatíveis através do canal Expo `production`.

## APK de piloto

O workflow manual **Android pilot APK** gera uma APK assinada para testes, depois de configurar as variáveis públicas `INVENTORY_DEV_SUPABASE_URL` e `INVENTORY_DEV_SUPABASE_ANON_KEY` e os segredos `INVENTORY_ANDROID_KEYSTORE_BASE64`, `INVENTORY_ANDROID_KEYSTORE_PASSWORD`, `INVENTORY_ANDROID_KEY_ALIAS` e `INVENTORY_ANDROID_KEY_PASSWORD` no GitHub. Usa uma keystore própria para esta app, guardada e copiada em segurança fora do repositório. O workflow não publica na Play Store e ainda tem de ser executado e validado.

O identificador instalado é `pt.fafrancisco.aminhacasa.dev`; o nome é histórico e alterá-lo cria uma app distinta, não uma atualização. Preservar a chave de assinatura e não reutilizar configurações ou segredos da Reward App.
