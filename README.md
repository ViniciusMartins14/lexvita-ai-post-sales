# LexVita AI Post-Sales

Serviço de consulta de andamento de processos previdenciários por webhook simulado de WhatsApp.

**Estado: etapa 2 validada em MySQL real e Docker Compose.** Bootstrap com volumes vazios, migrations, seed idempotente, privilégios de runtime, admissão concorrente e reinício com volumes existentes verificados. Webhook e adaptadores LLM continuam pendentes; etapa 3 aguarda aprovação.

## Fontes e escopo

- Fonte de verdade: `desafio-backend-senior-ia-pos-venda.pptx`, 10 slides e respectivas notas, lidos integralmente em 16/12/2026.
- Contexto complementar: texto fornecido pelo participante, incluindo a restrição de não implementar antes da aprovação.
- Prazo informado pelo participante: **17/12/2026 às 09h19, America/Sao_Paulo**. O PPTX estabelece 35 horas desde o recebimento; não informa a data absoluta.
- Dados exclusivamente fictícios. Frontend, painel, integração real com WhatsApp e deploy estão fora do desafio.

## Planejamento

- [Requisitos e rastreabilidade](docs/requirements.md)
- [Arquitetura, diretórios, banco e decisões pendentes](docs/architecture.md)
- [Modelo inicial de ameaças](docs/threat-model.md)
- [Backlog, critérios de aceite e ambiente](docs/implementation-plan.md)
- [Relatório e evidências da etapa 1](docs/stage-1-report.md)
- [Validação real e resultados da etapa 2](docs/stage-2-validation.md)
- [Relatório histórico anterior à execução real](docs/stage-2-report.md)
- [Impacto e tratamento de vulnerabilidades](docs/dependency-security.md)

As evidências implementadas estão identificadas na matriz; os demais itens continuam planejados. A documentação está em português; código, símbolos e futuras mensagens de commit serão em inglês, preservando `consultar_andamento` e `transferir_para_atendente`.

## Progresso

| Etapa | Estado |
| --- | --- |
| Leitura e inspeção do ambiente | Concluída |
| Matriz, arquitetura, modelagem e ameaças | Propostas documentadas |
| Aprovação de decisões relevantes | A01–A08 aprovadas com ajustes registrados |
| Etapa 1: configuração, estrutura e testes de startup | Implementada |
| Etapa 2: persistência e arquivos de containers | Validada: 36 testes offline e 15 com MySQL real |
| Docker Compose e reinício com volumes existentes | Executados com sucesso; fluxo de negócio ainda não implementado |
| Etapa 3 e seguintes | Não iniciadas; nova aprovação necessária |

## Executar a base local

Requisitos: Node.js 24.11 ou superior na linha 24 e npm 11. Versões exatas das dependências estão em `package-lock.json`.

```sh
npm ci
npm run check
```

`check` executa typecheck, lint, geração do Prisma, build e testes offline. `npm test` também faz build antes dos testes. A suíte padrão não usa banco, rede externa ou credenciais externas. Instalação e geração inicial podem exigir downloads de dependências/engines; modo offline refere-se à execução e aos testes após o preparo.

Para subir somente o endpoint de liveness, copie `.env.example` para `.env`, preencha `DATABASE_URL`, `WEBHOOK_SECRET` e `AUDIT_SECRET`, e execute:

```sh
npm run build
npm start
```

Use duas chaves independentes de 32 bytes em hexadecimal; há comando de geração no `.env.example`. Nenhum segredo recebe fallback fixo. O processo valida a URL MySQL e verifica a conexão antes de escutar HTTP. `/health` retorna apenas `{"status":"ok"}`: é liveness, sem checagem contínua de banco/LLM. O servidor escuta `127.0.0.1:3000` por padrão.

`LLM_PROVIDER=fake` é o padrão de configuração. `openai` exige `LLM_API_KEY` e `LLM_MODEL` explícitos; os adaptadores serão implementados na etapa de IA. Não há inferência nem classificador lexical nesta base.

## Persistência e containers

Imagem MySQL **8.4.13.1** (o servidor reporta `8.4.13`), Prisma/adapter **7.10.1**, imagens Node/MySQL fixadas por versão e digest. Validação realizada em Docker Desktop 4.103.0, Engine 29.10.2, Compose 5.8.1 e WSL 2.7.14.0. Nenhum componente do host foi instalado ou modificado pelo agente. Comandos executados com sucesso sob o projeto isolado `lexvita-validation`:

```sh
docker compose up --build
docker compose --profile test run --build --rm tests
```

O primeiro comando foi projetado para gerar segredos locais em volumes privados, iniciar o MySQL, aplicar migrations, executar seed idempotente, conceder privilégios mínimos e então iniciar a API. Não é necessário criar `.env` para esse fluxo. A API monta somente suas próprias credenciais, roda sem root e não recebe a senha de migrations/root. O banco não publica porta no host. O teste usa banco, volume e rede separados, chamados `lexvita_test`, sem apagar dados da aplicação.

Os segredos persistem em volumes para reexecuções, com permissões de arquivos por papel; o wrapper os injeta no ambiente do processo. Isso é bootstrap local, não um cofre de produção. Preserve volumes de credenciais junto do banco: perder apenas as credenciais não redefine automaticamente senhas do banco existente. Não imprimir esses arquivos em logs. O root remoto existe apenas na rede interna para provisionamento; a API não recebe sua credencial.

Para um MySQL real já provisionado fora dos containers, informe `MIGRATION_DATABASE_URL` e rode `npm run db:migrate`, seguido de `npm run build` e `npm run db:seed`. Esses comandos usam credencial separada da URL de runtime. O CLI lê variáveis exportadas; para carregar `.env` no PowerShell, execute `node --env-file=.env node_modules/prisma/build/index.js migrate deploy`. Não há suporte a opções de query/TLS em URL nesta implementação local. O driver aceita apenas loopback e os hosts mysql/mysql-test da demonstração; outros hosts são rejeitados até haver suporte a TLS verificado. Recuperação de chave pública RSA é permitida somente nesse recorte local para caching_sha2_password.

Os testes de integração são separados da suíte offline:

```sh
npm run test:integration
```

Eles exigem `TEST_DATABASE_URL` (runtime) e `TEST_MIGRATION_DATABASE_URL` (migrations) apontando ao banco dedicado `lexvita_test`, com migration/seed/grants preparados. Fazem limpeza destrutiva apenas nesse banco de testes. Sem essas variáveis, falham explicitamente antes dos casos, sem skip. O Compose fornece o preparo automaticamente quando houver runtime disponível.

A admissão usa evento único `(channel,eventId)`, relógio do banco e contadores condicionais em transação InnoDB, com janela fixa de minuto UTC: 10 por telefone e 100 globais por minuto. Eventos negados por cota permanecem consumidos; falha transacional não admite e faz rollback. A cota por telefone é consumida antes da global; se a global recusar, não há reembolso da cota do telefone. Datas de andamento são DATE, e observações livres não aparecem na projeção de consulta nem nos grants de runtime. Essas propriedades foram verificadas na suíte MySQL, inclusive com 200 eventos concorrentes e dois pools independentes. O runner de integração usa --experimental-vm-modules para o compilador dinâmico do Prisma; esse flag não é usado na API.

O evento autenticado da futura etapa 3 deverá fornecer UUID v4 minúsculo e digests com chave. A autenticação HTTP/HMAC ainda não existe; não há endpoint de negócio nesta etapa. Expiração e índices estão no schema, mas a rotina de limpeza/retencão ainda não foi implementada. Eventos não são removidos automaticamente nem reexecutados após falha de resposta.
