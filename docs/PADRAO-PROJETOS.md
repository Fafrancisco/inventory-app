# Padrão de desenvolvimento — proposta inicial

Este documento reúne decisões da Família em Pontos e desta aplicação. É um padrão em validação: antes de o copiar para novos projetos, confirmar os resultados dos pilotos e registar exceções no repositório de cada app.

## Base

- Cliente móvel: Expo, React Native e TypeScript, com versões compatíveis fixadas pelo lockfile. Ecrãs nativos e funções puras de domínio separadas das chamadas de rede.
- Identidade e dados partilhados: Supabase Auth e PostgreSQL, com projeto de desenvolvimento separado de produção. A autorização deve ser verificada no servidor e na base, não por nomes ou controlos da interface.
- Segredos: keystores, tokens, passwords e chaves privilegiadas apenas em armazenamento apropriado. Variáveis `EXPO_PUBLIC_` são públicas e nunca contêm credenciais privilegiadas.
- Interface: tokens e componentes consistentes, português europeu, acessibilidade, estados de carregamento/erro/vazio e validação em Android. A identidade visual é adaptada a cada produto.

## Trabalho e revisão

1. Cada alteração tem uma branch e PR com problema, comportamento, testes e riscos. Não escrever diretamente na `main`.
2. O CI instala pelo lockfile, executa TypeScript, testes relevantes e testes de base em PostgreSQL descartável. Testes de concorrência cobrem operações sensíveis.
3. Migrações são versionadas e testadas do zero e sobre cópias de ensaio. Backup e restauro devem ser testados antes de operar com dados reais.
4. Operações cujo resultado possa ser ambíguo usam identificadores idempotentes e estratégia explícita de reconciliação. O cliente nunca assume que um timeout significa falha.
5. O piloto usa dados fictícios, pelo menos duas contas e dois dispositivos; cobre sessão, acesso indevido, rede instável, reinício e recuperação.

## Distribuição

1. Fixar identificador Android, URL de retorno OAuth e nome antes do piloto que se pretende manter. Uma mudança do identificador corresponde a outra app.
2. Guardar a keystore e cópia de recuperação fora do repositório; assinar todas as versões destinadas a atualizar a mesma instalação com a chave apropriada.
3. Gerar uma APK assinada para piloto e um AAB para a Play Store quando essa distribuição for escolhida. O workflow deve ser manual até o piloto passar e não publica por si.
4. Ativar OTA apenas depois de configurar projeto, canal e política de runtime; atualizações nativas exigem nova compilação. Esta app ainda não tem OTA configurada.
5. Separar promoção para produção de migrações irreversíveis; monitorização, backups, processo de rollback e privacidade devem estar documentados e testados.

## Aplicação deste repositório

A primeira implementação em `mobile/` usa Expo e tem testes de domínio. `supabase/` contém migrações e testes isolados. O workflow de APK é manual e depende de credenciais próprias de teste. Falta validar autenticação Google e RLS num projeto real, verificar a APK assinada, testar dois dispositivos e decidir a configuração definitiva de produção. O serviço web antigo não herda automaticamente as proteções do backend novo.

## Verificação de dependências em 8 de dezembro de 2026

O `npm audit` reportou na aplicação web anterior 22 vulnerabilidades: 2 críticas, 9 altas e 11 moderadas; entre as dependências afetadas está o Next.js. Esta verificação não demonstra explorabilidade por si só, mas o serviço antigo não deve ser exposto sem atualização e nova validação. Na app móvel, o mesmo comando reportou 3 vulnerabilidades moderadas, sem altas ou críticas; a correção sugerida pelo npm implicava mudar de versão principal do Expo, pelo que não foi aplicada automaticamente. Rever as cadeias de dependências e executar novamente o audit antes da distribuição.
