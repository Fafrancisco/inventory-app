# Reformulação: inventário da casa

## Objetivo e decisões

A primeira versão dá prioridade ao inventário e à lista de compras, partilhados por uma casa ou família. Receitas ficam para uma fase posterior. A experiência visual e o processo de distribuição devem seguir a Família em Pontos. A app web e a API anteriores permanecem no repositório durante a transição.

## Padrão proposto para os projetos

- Expo/React Native e TypeScript para o cliente móvel; o sistema visual é específico do produto, com componentes e tokens coerentes.
- Supabase Auth e PostgreSQL com autorização no servidor como base candidata para dados partilhados; validar permissões reais, RLS e funções com testes antes de produção. Nenhuma chave privilegiada no cliente.
- Migrações versionadas, testes de domínio e base de dados isolada no CI. Alterações por branches e pull requests.
- Android: APK assinado para piloto; AAB para distribuição pela Play Store se escolhida. Estabelecer identificador, chave de assinatura, configuração dos ambientes e política de atualizações antes da distribuição.
- Desenvolvimento, teste e produção devem usar recursos separados; segredos em gestores apropriados. A configuração pública da app não é secreta.
- Estabelecer um padrão partilhado depois de validar a segunda app, documentando decisões e exceções. Não copiar chaves, identificadores ou projetos EAS da reward-app.

## Estado desta branch

`mobile/` é uma primeira fatia visual e funcional local. Guarda artigos no dispositivo e mostra os artigos no mínimo ou abaixo; **não tem contas, partilha, sincronização, migração de dados anteriores, release Android ou segurança de produção**. Os dados locais não são automaticamente transferidos para o futuro backend e devem ser tratados como dados de ensaio. A app anterior e a respetiva API permanecem inalteradas; a nova app não as utiliza.

## Sequência

1. Rever a experiência num dispositivo Android e validar os principais fluxos, acessibilidade e unidades fracionárias.
2. Definir o modelo de casa, membros, convite, catálogo, local, artigo e movimentos; confirmar regras de permissões e alterações de stock.
3. Implementar autenticação, autorização por casa e testes PostgreSQL de isolamento, concorrência e idempotência. Usar ambientes de teste separados.
4. Ligar a app ao backend, com estados de carregamento/erro e recuperação após perda de rede. Definir explicitamente o comportamento offline e a transição dos dados locais.
5. Completar compras, gestão de artigos e membros, e testar com duas contas e dois dispositivos.
6. Preparar pipeline, assinatura e primeiro APK de piloto; só depois planear distribuição e publicação.
7. Avaliar o regresso das receitas após estabilizar inventário e compras.

## Base partilhada em desenvolvimento

A migração em `supabase/migrations/` cria casas, membros, artigos e movimentos, além de convites de utilização única com validade de 24 horas. As leituras são limitadas por pertença; as operações de criação e alteração usam identificadores de pedido. A app pode iniciar sessão Google, criar ou aceitar uma casa, criar, editar e arquivar artigos e atualizar quantidades. O arquivo preserva os movimentos. O modo local continua isolado; não há migração automática entre os dois.

Para ensaiar, criar um projeto Supabase de desenvolvimento separado, rever e aplicar a migração, configurar Google OAuth e o endereço `aminhacasa://auth/callback`, e preencher os dois valores públicos em `mobile/.env` a partir de `.env.example`. Nunca usar a chave de serviço no cliente. O esquema Android é provisório até à escolha de um identificador definitivo e a configuração de assinatura. Testar OAuth num development build ou APK, não assumir que o Expo Go valida o callback da app.

Os testes SQL simulam Auth num PostgreSQL isolado; não aplicar `supabase/tests/bootstrap.sql` num projeto Supabase. Passam por isolamento, convite único, idempotência e stock não negativo. Não substituem testes num projeto Supabase real, concorrência entre dispositivos, teste de OAuth, auditoria de permissões e ensaio de recuperação de rede. Uma operação pendente fica associada à conta; erros de confirmação continuam pendentes até reconciliação, mas uma rejeição de regra recebida na primeira tentativa liberta o pedido; após falha ambígua, é necessário confirmar o resultado com a mesma conta. Não utilizar dados reais antes de resolver este fluxo e validar a segurança e distribuição.
