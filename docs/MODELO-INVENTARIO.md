# Modelo de inventário

**Estado dos ambientes:** o Supabase `inventory-app` e o Vercel `inventory-app-api`, anteriormente designados `inventory-app-dev`, são utilizados como produção pessoal e podem conter dados reais. As referências a dados descartáveis e a ambientes de desenvolvimento neste documento descrevem o trabalho anterior e não autorizam apagar ou modificar dados de produção para testes.

A primeira versão utilizável começa com dados novos. Os artigos locais e partilhados existentes são dados de desenvolvimento e não precisam de ser convertidos. O esquema inicial deverá ser versionado para permitir criar ambientes novos de forma reproduzível.

## Conceitos

- **Casa** tem membros e preferências próprias.
- **Artigo da casa** é o que aparece no inventário e nas compras, por exemplo arroz agulha. Tem nome, categoria, ícone, local e mínimo definido em embalagens.
- **Produto comercial** identifica uma embalagem específica por código de barras. Guarda nome, marca e formato quando conhecidos. O código de barras é texto para preservar zeros iniciais.
- **Associação** liga um produto comercial a um artigo, por casa. A mesma embalagem pode ser classificada de forma diferente por casas diferentes. Uma associação tem de ser confirmada antes de acrescentar stock.
- **Lote** regista embalagens do mesmo produto, respetiva quantidade e validade opcional. Também permite embalagens sem produto identificado, para introdução manual. O artigo associado fica registado no lote.
- **Movimento** regista entradas, saídas e correções, quem as fez e um identificador de pedido para repetição segura. Uma operação pode afetar vários lotes e todos os seus movimentos são atómicos.

## Regras

O stock de um artigo resulta da soma das embalagens dos seus lotes. Produtos de marcas diferentes são agrupados apenas depois de associados ao mesmo artigo da casa. As quantidades por peso e volume são apresentadas separadamente e só incluem embalagens cujo formato seja conhecido. Formatos desconhecidos ficam visíveis no detalhe. Não se somam gramas com mililitros nem se assume que uma embalagem aberta está cheia.

Ao consumir, o utilizador pode selecionar o lote. Uma sugestão de lote por validade requer confirmação ou uma preferência explícita, pois a aplicação não sabe qual foi efetivamente consumido. O stock nunca fica negativo. As alterações simultâneas e repetições de pedidos têm de ser testadas.

O catálogo comercial não contém dados pessoais. Associações, lotes, movimentos, preferências e artigos pertencem a uma casa. Leituras e escritas têm de verificar pertença à casa, incluindo referências entre tabelas. A aplicação local precisa de uma representação equivalente, com a sua própria base de dados.

## Implementação pendente

Construir esquema inicial e operações transacionais, testes de isolamento e concorrência, base local e integração da interface. A função de resumo em `mobile/src/product-model.ts` é uma primeira peça de domínio e ainda não está ligada à aplicação. Não representa stock de embalagens abertas.

## Ambiente de desenvolvimento

Existe um projeto Supabase dedicado chamado `inventory-app-dev`, na região Frankfurt. O esquema versionado até `20261219122000` foi aplicado ao projeto vazio. O painel identifica a branch principal do projeto como produção, embora este projeto esteja destinado a desenvolvimento. O acesso Google ainda não está configurado. A API foi validada com duas contas de ensaio descartáveis, cuja remoção foi confirmada.

O projeto Vercel `inventory-app-dev` foi criado em `ff-hub`. A API isolada em `api-service/` está publicada no endereço principal do projeto de desenvolvimento e configurada com o Supabase de desenvolvimento. A Vercel chama a este ambiente Production, apesar de ser um projeto dedicado a desenvolvimento. A chave pública é usada com o token do utilizador, sem chave de serviço. A validação com contas de ensaio confirmou criação por scan, repetição segura e isolamento. As pré-visualizações exigem autenticação Vercel. O segredo de bypass de automação criado durante o teste com `vercel curl` foi revogado e a sua remoção confirmada no painel Vercel. O acesso Google e os testes num Android instalado ainda faltam.
