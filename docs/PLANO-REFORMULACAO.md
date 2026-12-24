# Reformulação: inventário da casa

## Objetivo e decisões

A primeira versão dá prioridade ao inventário e à lista de compras, partilhados por uma casa ou família. Receitas ficam para uma fase posterior. O processo de distribuição segue a Família em Pontos. A Minha Casa tem uma identidade própria, com fundo branco, ações em azul e alertas de stock em âmbar. A app web e a API anteriores permanecem no repositório durante a transição.

## Padrão proposto para os projetos

- Expo/React Native e TypeScript para o cliente móvel; o sistema visual é específico do produto, com componentes e tokens coerentes.
- Supabase Auth e PostgreSQL com autorização no servidor como base candidata para dados partilhados; validar permissões reais, RLS e funções com testes antes de produção. Nenhuma chave privilegiada no cliente.
- Migrações versionadas, testes de domínio e base de dados isolada no CI. Alterações por branches e pull requests.
- Android: APK assinado para piloto; AAB para distribuição pela Play Store se escolhida. Estabelecer identificador, chave de assinatura, configuração dos ambientes e política de atualizações antes da distribuição.
- Desenvolvimento, teste e produção devem usar recursos separados; segredos em gestores apropriados. A configuração pública da app não é secreta.
- Estabelecer um padrão partilhado depois de validar a segunda app, documentando decisões e exceções. Não copiar chaves, identificadores ou projetos EAS da reward-app.

## Estado desta branch

A app móvel tem um inventário local em SQLite e um modo partilhado que depende da configuração de autenticação e serviços. Os dados locais ficam separados. Ainda falta validar a partilha entre dispositivos, a recuperação de falhas de rede e a distribuição assinada.

## Percurso no Android

1. Abrir o inventário local ou entrar com Google para criar uma casa ou aceitar um convite.
2. Em **Inventário**, adicionar um artigo, definir a unidade e o mínimo. Pesquisar por nome e local. Tocar em + ou − para ajustar uma unidade, na quantidade para indicar uma fração ou no nome para editar.
3. Em **Compras**, tocar em **Comprei** e indicar a quantidade adquirida. O artigo sai da lista quando o total ultrapassa o mínimo.
4. Em **Casa**, gerir membros, partilhar um convite ou mudar de casa. Em modo local, voltar ao início a partir deste separador.
5. No modo partilhado, puxar a lista para baixo para obter alterações de outras pessoas.

## Base partilhada em desenvolvimento

A migração em `supabase/migrations/` cria casas, membros, artigos e movimentos, além de convites de utilização única com validade de 24 horas. As leituras são limitadas por pertença; as operações de criação e alteração usam identificadores de pedido. A app pode iniciar sessão Google, criar ou aceitar uma casa, criar, editar e arquivar artigos e atualizar quantidades. O arquivo preserva os movimentos. O modo local continua isolado; não há migração automática entre os dois.

Para ensaiar, criar um projeto Supabase de desenvolvimento separado, rever e aplicar a migração, configurar Google OAuth e o endereço `aminhacasa://auth/callback`, e preencher os três valores públicos em `mobile/.env` a partir de `mobile/.env.example`. Configurar `SUPABASE_URL` e `SUPABASE_ANON_KEY` no ambiente Vercel de teste. Usar a origem HTTPS desse ambiente como `EXPO_PUBLIC_API_URL`. A rota `/api/inventory-command` trata criação de casas, criação e gestão de artigos e ajustes. Leituras, autenticação, convites e membros usam o Supabase diretamente. Nunca usar a chave de serviço no cliente. O esquema Android é provisório até à escolha de um identificador definitivo e a configuração de assinatura. Testar OAuth num development build ou APK, não assumir que o Expo Go valida o callback da app.

Os testes SQL simulam Auth num PostgreSQL isolado; não aplicar `supabase/tests/bootstrap.sql` num projeto Supabase. Passam por isolamento, convite único, idempotência e stock não negativo. Não substituem testes num projeto Supabase real, concorrência entre dispositivos, teste de OAuth, auditoria de permissões e ensaio de recuperação de rede. Uma operação pendente fica associada à conta; erros de confirmação continuam pendentes até reconciliação, mas uma rejeição de regra recebida na primeira tentativa liberta o pedido; após falha ambígua, é necessário confirmar o resultado com a mesma conta. Não utilizar dados reais antes de resolver este fluxo e validar a segurança e distribuição.
