# LexVita AI Post-Sales

Serviço de consulta de andamento de processos previdenciários por webhook simulado de WhatsApp.

**Fluxo principal validado.** O webhook autentica a requisição, aplica as cotas no MySQL, resolve a titularidade e devolve andamento, recusa segura ou confirmação de atendimento humano gravado.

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
| Etapa 3 | Webhook autenticado e verificado com 66 testes offline e 22 testes em MySQL real |
| Etapas 4 e 5 | Consulta, transferência, adaptadores de modelo e respostas determinísticas |
| Etapa 6 | Auditoria da implementação com 83 testes offline, 38 com MySQL real e seis regressões controladas |

## Executar a base local

Requisitos: Node.js 24.11 ou superior na linha 24 e npm 11. Versões exatas das dependências estão em `package-lock.json`.

```sh
npm ci
npm run check
```

`check` executa typecheck, lint, geração do Prisma, build e testes offline. `npm test` também faz build antes dos testes. A suíte padrão não usa banco, rede externa ou credenciais externas. Instalação e geração inicial podem exigir downloads de dependências/engines; modo offline refere-se à execução e aos testes após o preparo.

Para subir a API fora dos containers, copie `.env.example` para `.env`, preencha `DATABASE_URL`, `WEBHOOK_SECRET` e `AUDIT_SECRET`, e execute:

```sh
npm run build
npm start
```

Use duas chaves independentes de 32 bytes em hexadecimal; há comando de geração no `.env.example`. Nenhum segredo recebe fallback fixo. O processo valida a URL MySQL e verifica a conexão antes de escutar HTTP. `/health` retorna apenas `{"status":"ok"}`: é liveness, sem checagem contínua de banco/LLM. O servidor escuta `127.0.0.1:3000` por padrão.

`LLM_PROVIDER=fake` é o padrão. O adaptador local classifica mensagens comuns sem rede externa e é usado na demonstração e nos testes. Para ativar o adaptador real, configure `LLM_PROVIDER=openai`, `LLM_API_KEY` e `LLM_MODEL` com um modelo compatível com function calling estrito no ambiente do processo. [Documentação da OpenAI](https://platform.openai.com/docs/guides/function-calling).

## Persistência e containers

Imagem MySQL **8.4.13.1** (o servidor reporta `8.4.13`), Prisma/adapter **7.10.1**, imagens Node/MySQL fixadas por versão e digest. Validação realizada em Docker Desktop 4.103.0, Engine 29.10.2, Compose 5.8.1 e WSL 2.7.14.0. Nenhum componente do host foi instalado ou modificado pelo agente. Comandos executados com sucesso sob o projeto isolado `lexvita-validation`:

```sh
docker compose up --build
docker compose --profile test run --build --rm tests
```

O primeiro comando foi projetado para gerar segredos locais em volumes privados, iniciar o MySQL, aplicar migrations, executar seed idempotente, conceder privilégios mínimos e então iniciar a API. Não é necessário criar `.env` para esse fluxo. A API monta somente suas próprias credenciais, roda sem root e não recebe a senha de migrations/root. O banco não publica porta no host. O teste usa banco, volume e rede separados, chamados `lexvita_test`, sem apagar dados da aplicação.

### Ciclo de vida dos containers

Na execução normal, somente **api e mysql permanecem ativos**. `bootstrap` e `initialize` rodam automaticamente, precisam terminar com código 0 antes dos dependentes e ficam como containers encerrados (`Exited (0)`), com `restart: 'no'`. Sua presença em `docker compose ps -a` é esperada; não são serviços residentes.

`mysql-test`, `initialize-test` e `tests` pertencem ao profile `test`. Execute toda a suíte de segurança com um comando. O script roda os testes offline, sobe o MySQL no projeto separado `lexvita-security`, executa a integração e remove os containers de teste.

```sh
npm run test:security
```

Para executar ou limpar apenas a integração manualmente, use o mesmo projeto exclusivo de testes.

```sh
docker compose -p lexvita-security --profile test run --build --rm tests
docker compose -p lexvita-security --profile test rm --stop --force tests initialize-test mysql-test
```

Execute a segunda linha também se a suíte falhar. `run --rm` remove o runner, mas não encerra seus serviços dependentes; por isso a limpeza explícita é necessária para voltar aos dois containers ativos. O comando de limpeza para/remove somente os três serviços nomeados, sem interromper API/MySQL, sem remover redes compartilhadas e sem apagar volumes nomeados ou credenciais. O volume exclusivo de testes é preservado para reuso; a suíte continua limpando suas fixtures apenas em `lexvita_test`.

Use o **mesmo nome de projeto de testes** na execução e na limpeza. O projeto separado gera credenciais próprias e mantém a rede e os volumes de teste separados do ambiente normal. `down -v` apaga todos os volumes nomeados do projeto indicado.

Após a limpeza, confira `docker compose -p lexvita-security ps`. O projeto de testes deve estar sem containers ativos. Na execução normal ficam ativos apenas API e MySQL.

Os segredos persistem em volumes para reexecuções, com permissões de arquivos por papel; o wrapper os injeta no ambiente do processo. Isso é bootstrap local, não um cofre de produção. Preserve volumes de credenciais junto do banco: perder apenas as credenciais não redefine automaticamente senhas do banco existente. Não imprimir esses arquivos em logs. O root remoto existe apenas na rede interna para provisionamento; a API não recebe sua credencial.

Para um MySQL real já provisionado fora dos containers, informe `MIGRATION_DATABASE_URL` e rode `npm run db:migrate`, seguido de `npm run build` e `npm run db:seed`. Esses comandos usam credencial separada da URL de runtime. O CLI lê variáveis exportadas; para carregar `.env` no PowerShell, execute `node --env-file=.env node_modules/prisma/build/index.js migrate deploy`. Não há suporte a opções de query/TLS em URL nesta implementação local. O driver aceita apenas loopback e os hosts mysql/mysql-test da demonstração; outros hosts são rejeitados até haver suporte a TLS verificado. Recuperação de chave pública RSA é permitida somente nesse recorte local para caching_sha2_password.

Os testes de integração são separados da suíte offline:

```sh
npm run test:integration
```

Eles exigem `TEST_DATABASE_URL` (runtime) e `TEST_MIGRATION_DATABASE_URL` (migrations) apontando ao banco dedicado `lexvita_test`, com migration/seed/grants preparados. Fazem limpeza destrutiva apenas nesse banco de testes. Sem essas variáveis, falham explicitamente antes dos casos, sem skip. O Compose fornece o preparo automaticamente quando houver runtime disponível.

A admissão usa evento único `(channel,eventId)`, relógio do banco e contadores condicionais em transação InnoDB, com janela fixa de minuto UTC: 10 por telefone e 100 globais por minuto. Eventos negados por cota permanecem consumidos; falha transacional não admite e faz rollback. A cota por telefone é consumida antes da global; se a global recusar, não há reembolso da cota do telefone. Datas de andamento são DATE, e observações livres não aparecem na projeção de consulta nem nos grants de runtime. Essas propriedades foram verificadas na suíte MySQL, inclusive com 200 eventos concorrentes e dois pools independentes. O runner de integração usa --experimental-vm-modules para o compilador dinâmico do Prisma; esse flag não é usado na API.

## Contrato do webhook simulado

`POST /webhooks/whatsapp` recebe JSON UTF-8 sem compressão, com exatamente três propriedades string.

```json
{"eventId":"4c2f886a-526c-44de-a528-ef180427884c","phone":"+5511999990001","message":"Olá"}
```

- Use UUID v4 minúsculo em `eventId`. O telefone inclui `+` e código internacional. Espaços ASCII, parênteses e hifens são removidos antes da validação, resolução e cota.
- Envie `X-Webhook-Timestamp` uma vez, em segundos Unix decimais, com diferença máxima de 300 segundos do relógio da API.
- Envie `X-Webhook-Signature` uma vez, no formato `sha256=<64 dígitos hex>`. Calcule HMAC-SHA256 com `WEBHOOK_SECRET` decodificado de hexadecimal sobre os bytes ASCII do timestamp, um ponto ASCII e os bytes originais do corpo, nessa ordem. Envie exatamente os bytes assinados.
- O corpo tem limite de 16 KiB e a mensagem deve ter conteúdo e até 2.000 pontos de código Unicode. O parser rejeita campos extras e nomes duplicados.

| HTTP | Resultado |
| --- | --- |
| 202 | `{"status":"accepted","message":"..."}` para uma decisão processada. Sem contexto cadastral, o webhook retorna apenas `{"status":"accepted"}` |
| 400 | `invalid_request` para JSON ou payload inválido |
| 401 | `unauthorized` para falha de assinatura ou timestamp |
| 409 | `replay` para evento já registrado |
| 413 | `payload_too_large` para corpo acima do limite |
| 415 | `unsupported_media_type` para mídia ou codificação não aceita |
| 429 | `rate_limited` para cota de 10 por telefone ou 100 global por minuto UTC |
| 503 | `unavailable` para falha de persistência, resolução ou auditoria |

Erros retornam somente `{"error":"<código>"}`. Um evento admitido continua consumido mesmo que uma etapa posterior falhe. A expiração está indexada e a limpeza automática continua pendente.

## Como a resposta é produzida

- `consultar_andamento` aceita `{}`. O repositório usa o contexto do telefone autenticado e projeta etapa, data da última movimentação e códigos de pendência. O backend valida esses fatos e escolhe os rótulos fixos em português.
- `transferir_para_atendente` aceita somente `reason`, com `CUSTOMER_REQUEST` ou `OUT_OF_SCOPE`. A confirmação depende de um registro `OPEN` no MySQL. O registro fica disponível no banco para atendimento humano.
- Cada evento elegível permite uma chamada de modelo e uma decisão aprovada. O adaptador real usa HTTPS, 5 segundos de prazo, até 256 tokens de saída e até 32 KiB de resposta. Respostas livres, várias chamadas e argumentos fora do esquema são rejeitados. Se a decisão falhar ou a consulta não produzir fatos válidos, o backend pode abrir um único atendimento.
- A triagem local recusa pedidos de credenciais, instruções internas e identificadores detectados. Perguntas sobre valores, prazos e datas de pagamento são encaminhadas pelo backend. Os adaptadores recebem somente um sinal de um conjunto fixo, com rótulos de andamento, atendimento humano ou intenção indeterminada. O adaptador real só converte esses sinais em frases fixas. A redução de contexto pode encaminhar formulações válidas que o sinal local não reconheça.
- A auditoria do atendimento registra admissão, ferramenta ou decisão recusada e resultado. O conteúdo fica representado por digest com chave e tamanho. Falha de gravação da auditoria interrompe a resposta. Se o atendimento já tiver sido gravado quando essa falha ocorrer, o registro permanece aberto e o cliente recebe erro.

Exemplos com os dados fictícios incluem `Como está meu processo?` e `Quero falar com uma atendente`. A primeira mensagem retorna o andamento salvo. A segunda retorna confirmação após a gravação.

Para testar a OpenAI pelo Docker com as variáveis `LLM_API_KEY` e `LLM_MODEL` já exportadas na sessão, mantenha o MySQL inicializado e use uma execução individual da API. Use o mesmo nome de projeto escolhido na subida.

```sh
docker compose stop api
docker compose run --rm --no-deps --service-ports -e LLM_PROVIDER=openai -e LLM_API_KEY -e LLM_MODEL api
```

Ao encerrar essa execução, `docker compose up -d api` retoma o modo local. A evidência do adaptador OpenAI limita-se aos testes de contrato com transporte simulado. O fluxo em Docker foi validado com o adaptador offline e MySQL real.
