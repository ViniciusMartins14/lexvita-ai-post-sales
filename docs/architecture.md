# Arquitetura implementada

A01–A06 aprovadas pelo participante em 16/12/2026. A07 aprovada com adaptadores **real e falso obrigatórios**, execução padrão offline e domínio independente do provedor. A08 implementada na etapa 2 por geração local de segredos em volumes separados por papel. Etapas 1 a 5 autorizadas e validadas no escopo do fluxo principal. A persistência/Compose foi validada em MySQL real; evidências em stage-2-validation.md.

## Abordagem

Monólito modular NestJS, TypeScript strict, MySQL e Prisma. HTTP, regras de aplicação, persistência e provedor de modelo ficam separados. Portas apenas nos limites substituíveis: modelo, repositórios e relógio. Sem microserviços, CQRS, event sourcing ou RAG.

NestJS fornece composição e testes por módulos; Prisma reduz SQL manual e oferece migrations e transações. O custo é geração de cliente e atenção à concorrência e às operações atômicas: tipagem do ORM não prova isolamento. Versões e compatibilidade serão verificadas em fontes oficiais antes da instalação, com lockfile. Jest/Supertest verificam comportamento por HTTP; nenhum banco em memória substitui MySQL nos testes de concorrência.

## Fluxo e protocolo

1. `POST /webhooks/whatsapp`, JSON estrito `{ eventId, phone, message }`. Telefone E.164; sem CPF, cliente ou processo no contrato.
2. Limitar corpo a 16 KiB antes do parsing; texto até 2.000 caracteres, com regra de contagem explícita. Cabeçalhos: `X-Webhook-Timestamp` (segundos Unix) e `X-Webhook-Signature` (`sha256=<hex>`).
3. Verificar HMAC-SHA256 sobre `timestamp + '.' + bytes originais`, incluindo timestamp na assinatura. Validar formato e tamanho antes de comparar em tempo constante. Rejeitar timestamp fora de ±5 minutos. Esses valores são propostas, não requisitos do enunciado.
4. Validar schema fechado. O telefone só é confiável depois da autenticação do canal. O canal simulado, detentor da chave, é responsável por atestar a origem desse telefone.
5. Reservar `eventId` com restrição única global por canal no MySQL; nunca fazer apenas `SELECT` seguido de `INSERT`. Expiração maior que a janela aceita, com margem. Duplicata é rejeitada, inclusive em instâncias concorrentes.
6. Consumir atomicamente até 10 mensagens por telefone e 100 no total por minuto UTC, antes de identificar cliente e chamar modelo. Os contadores ficam no banco; falha fecha o acesso. Eventos acima da cota continuam consumidos.
7. Resolver a cliente pelo telefone autenticado; criar contexto interno imutável. Desconhecida recebe mensagem genérica, sem revelar existência cadastral nem consultar outra identidade.
8. Recusar pedidos sensíveis e encaminhar comandos incompatíveis explícitos. Projetar as demais mensagens em uma sequência de até 32 conceitos públicos. Qualquer palavra sem correspondência ou caractere fora do conjunto admitido encaminha sem egress. A projeção controla privacidade sem decidir intenção. O texto original fica em memória para triagem e digest.
9. O modelo interpreta a sequência e devolve uma decisão estruturada: consulta com `{}`, transferência com motivo enum, ou recusa. A recusa é um resultado de controle. Parsing estrito de `unknown`; texto livre, argumentos extras e múltiplas chamadas são inválidos.
10. Dispatcher aceita exclusivamente `consultar_andamento` e `transferir_para_atendente`. A identidade vem do contexto do back-end, nunca dos argumentos. Consulta parametrizada contém titularidade obrigatória e seleciona apenas códigos de etapa/pendências e data.
11. Backend monta resposta a partir de templates e fatos validados. Campos livres e saída textual do modelo nunca chegam à resposta. Verificar tamanho, formato e uso exclusivo dos fatos autorizados antes da saída.
12. Registrar auditoria sanitizada. Responder JSON com status e mensagem do backend. O contrato HTTP está no README.

Uma chamada de modelo por evento, uma decisão aprovada, timeout de 5 s e orçamento de resposta estruturada limitado. Uma leitura sem fatos válidos permite um único fallback de transferência pelo backend. Sem loop autônomo ou retry automático do modelo. Timeout/falha solicita fallback humano apenas se o banco confirmar a criação do atendimento. Falha de persistência produz mensagem de indisponibilidade, sem afirmar encaminhamento.

O slide 6 permite tratar texto do canal como dado e protege CPF e senhas. O projeto conserva a projeção fechada porque filtros determinísticos não conseguem distinguir toda credencial ou dado pessoal sem marcador em texto livre. O adaptador serializa somente uma cópia dos elementos aprovados, evitando que um objeto recebido controle sua representação JSON. Solicitações legítimas fora do vocabulário seguem para a fila local sem chamada externa. A classificação lexical serve apenas como controle auxiliar, e os testes hostis verificam as barreiras de titularidade, argumentos e saída.

## Fronteiras de confiança

| Fronteira | Dados não confiáveis | Validação/barreira |
| --- | --- | --- |
| Internet → HTTP | Bytes, headers, JSON e telefone declarado | Tamanho, HMAC, timestamp, schema; nenhuma chamada ao modelo antes da admissão |
| Canal → identidade | Telefone atestado por quem possui a chave | Vínculo interno; chave comprometida é risco residual |
| Aplicação → MySQL | Identificadores e campos persistidos | Parâmetros, predicados de titularidade, índices e projeção mínima |
| Banco → aplicação | Observações, códigos e datas | Allowlist e validação; texto livre excluído do fluxo de resposta |
| Aplicação → LLM → dispatcher | Sequência de conceitos públicos e decisão hostil | Allowlist de saída, sem texto original, identidade ou fatos do processo; schemas fechados e ferramentas mínimas |
| Aplicação → cliente/logs | Texto final, erros e metadados | Templates, validação de saída, auditoria sem conteúdo bruto |

## Organização dos componentes

```text
lexvita-ai-post-sales/
  README.md
  docs/
    requirements.md
    architecture.md
    threat-model.md
    implementation-plan.md
  src/
    main.ts
    app.module.ts
    config/                   # validação, limites e segredos
    webhook/                  # HTTP, raw body, HMAC, schema
    admission/                # replay, rate limiting e orçamento
    post-sales/
      domain/                 # contexto autenticado e telefone
      post-sales.service.ts   # orquestração e autorização de ferramentas
      model.ts                # contrato e validação de decisões
      model-input.ts          # fronteira de privacidade do provedor
      offline-model.ts
      openai-model.ts
    infrastructure/
      database/               # Prisma, repositórios, seed e auditoria
  prisma/
    schema.prisma
    migrations/
  test/
    integration/
    fixtures/
    *.spec.ts
  scripts/                    # bootstrap e simulador de canal
  Dockerfile
  compose.yaml
  .env.example
  package.json
  package-lock.json
  tsconfig.json
```

Etapa 1: configuração, composição NestJS, liveness e toolchain. Etapa 2: `prisma/`, repositórios em `infrastructure/database/`, admissão em `admission/`, contexto mínimo em `post-sales/domain/` e scripts/containers. Não foram criadas camadas de aplicação ou portas sem uso. O seed fica em `src/infrastructure/database/seed.ts`, compilado pelo mesmo build strict; CLI wrapper em `scripts/seed.cjs`.

## Modelo de dados proposto

| Entidade | Campos principais e restrições |
| --- | --- |
| `Customer` | `id` opaco PK, `phone` normalizado UNIQUE, `createdAt`; sem CPF ou senha no recorte |
| `BenefitProcess` | `id` PK, `customerId` FK UNIQUE para cardinalidade inicial 1:1, `stage` código fechado, `lastMovementDate` DATE, `internalObservation` TEXT não exposto |
| `ProcessPendingItem` | `id` PK, `processId` FK, `code` enum/allowlist; UNIQUE por processo/código; sem descrição livre na resposta |
| `InboundEvent` | `channel` + `eventId` UNIQUE, `receivedAt`, `expiresAt`, `payloadDigest`, `status`; sem mensagem ou telefone bruto |
| `RateLimitBucket` | `scope` + `subjectDigest` + `windowStart` UNIQUE, `count`, `expiresAt`; atualização condicional atômica, sem read-modify-write inseguro |
| `Handoff` | `id` PK, `customerId` FK, `eventId` UNIQUE/FK do evento, `reason` enum, `status`, `createdAt`; sem motivo livre vindo do modelo |
| `AuditEvent` | `id`, `eventId`, `action`, `decision`, `toolName` allowlist, `reasonCode`, `messageDigest`, `messageLength`, `durationMs`, `createdAt`; sem conteúdo bruto ou argumentos completos |

Usar HMAC com chave separada para pseudônimos/digests de telefone e mensagem. São dados pseudonimizados, não anônimos. Índices de expiração e limpeza em lotes limitados; retenção inicial proposta de 24 h para replay/cotas e 7 dias para auditoria, a confirmar. A limpeza nunca remove eventos ainda aceitos pela janela de timestamp. Datas de andamento são datas civis sem conversão indevida de timezone.

Toda leitura de processo será condicionada a `customerId` autorizado. MySQL não oferece automaticamente isolamento por linha para o usuário da aplicação: o predicado e os testes são parte obrigatória da barreira. Credencial de migrations separada da credencial de runtime; runtime sem DDL e sem acesso a tabelas desnecessárias. Replay e cota admitem escrita restrita.

Reserva de evento e execução não são uma transação longa envolvendo LLM. Uma queda após reservar pode consumir o evento sem resposta; é uma escolha conservadora de execução no máximo uma vez. Reenvio do mesmo evento será rejeitado. Garantias de entrega/exatamente uma vez ficam fora do recorte.

## Entrada HTTP na etapa 3

O Nest recebe os bytes originais via parser raw com limite de 16 KiB e sem descompressão. O controlador valida mídia, cabeçalhos singulares, HMAC e timestamp antes de decodificar e validar o JSON. O serviço de admissão calcula os digests sobre o telefone canônico e os bytes originais, chama AdmissionRepository e só resolve a cliente após sucesso transacional. O contexto interno segue para PostSalesService. O controlador publica somente a resposta composta pelo serviço. Falha no banco fecha o fluxo.

## Implementação da persistência (etapa 2)

Prisma/adapter 7.10.1; MySQL 8.4.13.1, Node e banco com digest fixado nas imagens. Cliente Prisma gerado em CommonJS com imports sem extensão, compatível com compilação e Jest. `DatabaseService` faz conexão e `SELECT 1` no bootstrap antes de escutar HTTP; a construção isolada da aplicação para os testes offline não tenta conectar.

`ProcessRepository` resolve a cliente somente por telefone fornecido pelo canal autenticado e retorna contexto com ID interno e digest. A consulta de andamento usa `where.customerId` e projeta somente fatos. Leitura e transferência também verificam se o ID da cliente corresponde ao digest do telefone; misturas de contextos são recusadas. Transferência exige evento ADMITTED com o digest desse contexto e é única por evento. Não há argumento de ID de processo. O contexto é exclusivo do back-end e não deve ser obtido de entrada do modelo ou HTTP.

`AdmissionRepository` usa relógio MySQL e transação Read Committed: registro único de evento, criação/trava de bucket por upsert SQL e incremento condicional `count < limite`. Todos os valores de negócio são parametrizados; os dois buckets são processados sempre na ordem telefone → global. Eventos acima da cota são persistidos como RATE_LIMITED. Falhas geram erro sanitizado e rollback. Limites complementares iniciais: 10/telefone e 100 globais por minuto fixo UTC. Uma recusa global pode consumir a cota do telefone de forma conservadora, sem custo de modelo.

O bootstrap de containers gera segredos aleatórios em volumes locais protegidos e os exporta ao ambiente dos processos. API monta apenas o volume de runtime; root/migrations ficam no provisionamento. O usuário de runtime tem SELECT de colunas mínimas de Customer/Process/PendingItem, leitura/escrita de admissão, INSERT/SELECT mínimo de Handoff/AuditEvent e nenhum DDL, DELETE ou alteração de fatos de processo. Observações livres estão bloqueadas também por privilégio de coluna. SQL administrativo de GRANT usa somente identificadores internos fechados; o protocolo textual com escaping do driver é restrito à inicialização e fixtures, porque o MySQL não prepara alguns comandos administrativos.

`AuditRepository` aceita apenas enums e metadados/digests validados, sem texto livre. A orquestração do webhook registra recusa sem cadastro e o fluxo de atendimento registra admissão, ferramenta e resultado. Expiração de admissão/cotas é registrada como 24 h e indexada; **limpeza automática e retenção de auditoria ainda não implementadas**. O replay não é liberado por expiração sem uma rotina explícita de limpeza. Migrations/grants/seed, concorrência e reinício foram verificados nos 15 testes reais e nos scripts de validação. Os grants UPDATE de runtime são restritos a InboundEvent.status e RateLimitBucket.count.

## Decisões aprovadas e respectivos trade-offs

| ID | Proposta recomendada | Alternativa / trade-off |
| --- | --- | --- |
| A01 | NestJS + Prisma + MySQL, módulos pequenos | Express reduz framework, exige mais convenções próprias; SQL direto aumenta controle e trabalho manual |
| A02 | Modelo classifica; ferramentas e texto final controlados pelo backend | Geração livre aumenta naturalidade e superfície de vazamento/invenção |
| A03 | Contrato HMAC/timestamp, 5 min, 16 KiB, 2.000 caracteres, 10/min; replay/cota no MySQL | Redis adiciona infraestrutura; outros limites alteram experiência e custo |
| A04 | Um processo por cliente; pendências por códigos fechados; sem CPF ou nome no recorte | Múltiplos processos e texto livre exigem regras adicionais |
| A05 | Transferência persistida localmente, motivos enum, resposta só após confirmação | Integração externa amplia escopo e demanda credenciais |
| A06 | Auditoria de mensagem por digest com chave + metadados, retenção 7 dias | Texto bruto preserva contexto, mas amplia tratamento de dados e risco |
| A07 | Adaptadores real e falso obrigatórios; padrão offline, com contrato comum e domínio independente | O adaptador OpenAI implementa Chat Completions com ferramentas estritas e foi testado com transporte simulado. A troca de provedor é feita por configuração |
| A08 | Bootstrap automático com segredos locais, sem segredo real versionado; escolher o mecanismo mais simples na etapa 2 | Evitar infraestrutura adicional; geração, isolamento de credenciais e ausência dos cinco segredos nos logs verificados em execução real |

A08 precisa garantir chave acessível apenas ao simulador autorizado, sem imprimir segredos nem expor endpoint que os devolva. Credenciais do banco também precisam de bootstrap seguro; nenhuma variável obrigatória pode receber fallback fixo versionado. A configuração da aplicação continua fail closed quando executada fora desse bootstrap.
