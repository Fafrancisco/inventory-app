# Piloto Android

**Produção pessoal desde 24 de dezembro de 2026:** o projeto Supabase `inventory-app` e o projeto Vercel `inventory-app-api` são os serviços reais da aplicação. Ambos eram anteriormente designados `inventory-app-dev`. O endereço atual da API é `https://inventory-app-api-ff.vercel.app`. Manter também `https://inventory-app-dev-three.vercel.app` funcional para as versões anteriores do APK. Não existe ambiente de desenvolvimento isolado. Não executar testes mutáveis, scripts de limpeza ou migrações não revistas sobre esses projetos. A Reward App utiliza um projeto separado e não deve ser alterada.

O identificador do APK atual é `pt.fafrancisco.aminhacasa.dev` e o esquema OAuth é `aminhacasa://auth/callback`. Aponta para os projetos Vercel e Supabase agora usados em produção. Os valores públicos de ambiente são compilados na app e não devem conter chaves de serviço. Alterar o identificador Android cria uma instalação distinta e não uma atualização da aplicação atual.

A chave de assinatura local do piloto é independente da reward-app e está fora do repositório, no diretório `private-signing` da pasta de trabalho Inventory App. A palavra-passe encontra-se no Porta-chaves do macOS, serviço `A Minha Casa Android Pilot Signing`, conta `inventory-pilot`. O ficheiro da chave e a palavra-passe devem ser guardados num local seguro e sujeitos a cópia de segurança antes de se depender deles para atualizações do piloto. Nunca incluir a chave ou a palavra-passe no Git.

O APK de piloto não é uma publicação na Play Store. O login Google exige configuração do OAuth Google e das URLs permitidas no Supabase, além de teste no Android instalado. A leitura de códigos físicos e o percurso entre dois dispositivos também exigem validação.

O workflow de assinatura em `.github/workflows/mobile-apk.yml` usa o endereço público de produção da API, duas variáveis públicas do Supabase e quatro segredos para assinatura, registados no GitHub. Os nomes das variáveis do Supabase contêm `DEV` por razões históricas e têm de apontar para o projeto de produção. A criação do APK local não configura automaticamente esses valores no GitHub. O workflow manual tem de estar disponível na branch predefinida para ser lançado pelo GitHub.

## Atualizações OTA

O APK 1.0.3 usa o projeto Expo `@fafrancisco/a-minha-casa`, canal `production` e runtime Android `1.0.3`. Verificar alterações e testes antes de publicar, pois os dispositivos com este APK recebem atualizações desse canal automaticamente. Para publicar uma atualização compatível, executar a partir de `mobile/`: `npx eas-cli@latest update --platform android --channel production --environment production --message "Descrição" --non-interactive`. As três variáveis `EXPO_PUBLIC_*` de produção estão configuradas no projeto Expo e são públicas no cliente.

Para alterações apenas de JavaScript ou recursos suportados, manter `expo.version` igual para continuar no mesmo runtime. Para alterações nativas (incluindo ícone, permissões, dependências nativas e SDK), incrementar a versão e o `versionCode`, compilar e distribuir um novo APK com a chave existente antes de publicar atualizações para o novo runtime. O APK 1.0.2 e anteriores não recebem OTA.
