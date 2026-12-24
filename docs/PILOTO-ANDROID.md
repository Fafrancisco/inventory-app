# Piloto Android

O identificador do piloto é `pt.fafrancisco.aminhacasa.dev` e o esquema OAuth é `aminhacasa://auth/callback`. O piloto aponta para os projetos de desenvolvimento Vercel e Supabase. Os valores públicos de ambiente são compilados na app e não devem conter chaves de serviço.

A chave de assinatura local do piloto é independente da reward-app e está fora do repositório, no diretório `private-signing` da pasta de trabalho Inventory App. A palavra-passe encontra-se no Porta-chaves do macOS, serviço `A Minha Casa Android Pilot Signing`, conta `inventory-pilot`. O ficheiro da chave e a palavra-passe devem ser guardados num local seguro e sujeitos a cópia de segurança antes de se depender deles para atualizações do piloto. Nunca incluir a chave ou a palavra-passe no Git.

O APK de piloto não é uma publicação na Play Store. O login Google exige configuração do OAuth Google e das URLs permitidas no Supabase, além de teste no Android instalado. A leitura de códigos físicos e o percurso entre dois dispositivos também exigem validação.

O workflow de assinatura em `.github/workflows/mobile-apk.yml` depende de três variáveis públicas de desenvolvimento e de quatro segredos para assinatura, registados no GitHub. A criação do APK local não configura automaticamente esses valores no GitHub. O workflow manual tem de estar disponível na branch predefinida para ser lançado pelo GitHub.
