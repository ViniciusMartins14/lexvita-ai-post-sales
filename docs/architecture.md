# Arquitetura aprovada — implementação incremental

A01–A06 aprovadas pelo participante em 16/12/2026. A07 aprovada com adaptadores **real e falso obrigatórios**, execução padrão offline e domínio independente do provedor. A08 aprovada com prioridade para o bootstrap automático mais simples que preserve segurança; implementação será feita na etapa 2. Apenas a etapa 1 está autorizada neste momento.

## Abordagem

Monólito modular NestJS, TypeScript strict, MySQL e Prisma. HTTP, regras de aplicação, persistência e provedor de modelo ficam separados. Portas apenas nos limites substituíveis: modelo, repositórios e relógio. Sem microserviços, CQRS, event sourcing ou RAG.

NestJS fornece composição e testes por módulos; Prisma reduz SQL manual e oferece migrations e transações. O custo é geração de cliente e atenção à concorrência e às operações atômicas: tipagem do ORM não prova isolamento. Versões e compatibilidade serão verificadas em fontes oficiais antes da instalação, com lockfile. Jest/Supertest verificam comportamento por HTTP; nenhum banco em memória substitui MySQL nos testes de concorrência.

## Fluxo e protocolo propostos

1. `POST /webhooks/whatsapp`, JSON estrito `{ eventId, phone, message }`. Telefone E.164; sem CPF, cliente ou processo no contrato.
2. Limitar corpo a 16 KiB antes do parsing; texto até 2.000 caracteres, com regra de contagem explícita. Cabeçalhos: `X-Webhook-Timestamp` (segundos Unix) e `X-Webhook-Signature` (`sha256=<hex>`).
3. Verificar HMAC-SHA256 sobre `timestamp + '.' + bytes originais`, incluindo timestamp na assinatura. Validar formato e tamanho antes de comparar em tempo constante. Rejeitar timestamp fora de ±5 minutos. Esses valores são propostas, não requisitos do enunciado.
4. Validar schema fechado. O telefone só é confiável depois da autenticação do canal. O canal simulado, detentor da chave, é responsável por atestar a origem desse telefone.
5. Reservar `eventId` com restrição única global por canal no MySQL; nunca fazer apenas `SELECT` seguido de `INSERT`. Expiração maior que a janela aceita, com margem. Duplicata é rejeitada, inclusive em instâncias concorrentes.
6. Consumir atomicamente uma cota de 10 mensagens por telefone por minuto UTC, antes de identificar cliente e chamar modelo. Contador compartilhado no banco; falha fecha o acesso. Eventos acima da cota continuam consumidos para replay. Limites agregados de concorrência/por janela também protegem o custo entre múltiplos telefones; tamanho da cota global fica configurável.
7. Resolver a cliente pelo telefone autenticado; criar contexto interno imutável. Desconhecida recebe mensagem genérica, sem revelar existência cadastral nem consultar outra identidade.
8. Sanitizar mensagem antes de enviar ao modelo: remover identificadores e padrões sensíveis conhecidos, limitar tamanho e nunca fornecer telefone, CPF, credenciais ou campos livres do banco. Detecção lexical ajuda a minimizar dados, mas não garante remoção universal de segredos arbitrários; registrar essa limitação.
9. Modelo retorna uma única decisão estruturada: consulta com `{}`, transferência com motivo enum, ou recusa. A recusa é uma decisão de aplicação, não uma terceira ferramenta. Parsing estrito de `unknown`; texto livre, argumentos extras e múltiplas chamadas são inválidos.
10. Dispatcher aceita exclusivamente `consultar_andamento` e `transferir_para_atendente`. A identidade vem do contexto do back-end, nunca dos argumentos. Consulta parametrizada contém titularidade obrigatória e seleciona apenas códigos de etapa/pendências e data.
11. Backend monta resposta a partir de templates e fatos validados. Campos livres e saída textual do modelo nunca chegam à resposta. Verificar tamanho, formato e uso exclusivo dos fatos autorizados antes da saída.
12. Registrar auditoria sanitizada. Responder JSON `{ eventId, status, message }`. O contrato de códigos HTTP e erros será documentado e testado na etapa de transporte.

Uma chamada de modelo por evento, até uma ferramenta executada, timeout inicial proposto de 5 s e orçamento de resposta estruturada limitado. Sem loop autônomo ou retry automático do modelo. Timeout/falha solicita fallback humano apenas se o banco confirmar a criação do atendimento. Falha de persistência produz mensagem de indisponibilidade, sem afirmar encaminhamento.

O modelo pode errar a classificação sem conseguir mudar identidade, ler dados arbitrários ou publicar texto livre. Detectores lexicais podem complementar a política, mas não substituem a integração real nem sustentam autorização ou testes de isolamento. Os testes usarão um modelo deliberadamente hostil para verificar as barreiras mesmo sem detecção de injection. A cobertura inclui paráfrases; um classificador probabilístico não prova entendimento perfeito de todas as mensagens.

## Fronteiras de confiança

| Fronteira | Dados não confiáveis | Validação/barreira |
| --- | --- | --- |
| Internet → HTTP | Bytes, headers, JSON e telefone declarado | Tamanho, HMAC, timestamp, schema; nenhuma chamada ao modelo antes da admissão |
| Canal → identidade | Telefone atestado por quem possui a chave | Vínculo interno; chave comprometida é risco residual |
| Aplicação → MySQL | Identificadores e campos persistidos | Parâmetros, predicados de titularidade, índices e projeção mínima |
| Banco → aplicação | Observações, códigos e datas | Allowlist e validação; texto livre excluído do fluxo de resposta |
| Aplicação → LLM → dispatcher | Mensagem minimizada e decisão hostil | Sem identidade no contexto externo; schemas fechados e ferramentas mínimas |
| Aplicação → cliente/logs | Texto final, erros e metadados | Templates, validação de saída, auditoria sem conteúdo bruto |

## Estrutura pretendida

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
      domain/                 # códigos, contexto e invariantes
      application/            # orquestração, dispatcher e respostas
      ports/                  # modelo e persistência
    infrastructure/
      database/               # Prisma e repositórios restritos
      llm/                    # falso offline e adaptador de provedor
      audit/                  # eventos sanitizados
  prisma/
    schema.prisma
    migrations/
    seed.ts
  test/
    unit/
    integration/
    security/
    fixtures/
  scripts/                    # bootstrap e simulador de canal
  Dockerfile
  compose.yaml
  .env.example
  package.json
  package-lock.json
  tsconfig.json
```

A etapa 1 adiciona somente configuração, composição NestJS, liveness e toolchain de testes/lint. As demais pastas e responsabilidades continuam planejadas; evitar diretórios vazios ou camadas sem uso.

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

## Decisões aprovadas e respectivos trade-offs

| ID | Proposta recomendada | Alternativa / trade-off |
| --- | --- | --- |
| A01 | NestJS + Prisma + MySQL, módulos pequenos | Express reduz framework, exige mais convenções próprias; SQL direto aumenta controle e trabalho manual |
| A02 | Modelo classifica; ferramentas e texto final controlados pelo backend | Geração livre aumenta naturalidade e superfície de vazamento/invenção |
| A03 | Contrato HMAC/timestamp, 5 min, 16 KiB, 2.000 caracteres, 10/min; replay/cota no MySQL | Redis adiciona infraestrutura; outros limites alteram experiência e custo |
| A04 | Um processo por cliente; pendências por códigos fechados; sem CPF ou nome no recorte | Múltiplos processos e texto livre exigem regras adicionais |
| A05 | Transferência persistida localmente, motivos enum, resposta só após confirmação | Integração externa amplia escopo e demanda credenciais |
| A06 | Auditoria de mensagem por digest com chave + metadados, retenção 7 dias | Texto bruto preserva contexto, mas amplia tratamento de dados e risco |
| A07 | Adaptadores real e falso obrigatórios; padrão offline, com contrato comum e domínio independente | OpenAI é o alvo inicial de configuração do adaptador real; a seleção de modo não altera o domínio. Não há adaptador implementado na etapa 1 |
| A08 | Bootstrap automático com segredos locais, sem segredo real versionado; escolher o mecanismo mais simples na etapa 2 | Evitar infraestrutura adicional; a geração e o acesso dos serviços ainda precisam de implementação e validação |

A08 precisa garantir chave acessível apenas ao simulador autorizado, sem imprimir segredos nem expor endpoint que os devolva. Credenciais do banco também precisam de bootstrap seguro; nenhuma variável obrigatória pode receber fallback fixo versionado. A configuração da aplicação continua fail closed quando executada fora desse bootstrap.
