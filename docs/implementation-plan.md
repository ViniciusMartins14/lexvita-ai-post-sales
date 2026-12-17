# Backlog priorizado e critérios de aceite

## Inspeção em 16/12/2026

- Workspace de origem: `C:\Users\Martins\Documents\Codex\2026-12-16\fail-closed`, com `work/` e `outputs/`.
- Destino solicitado: `C:\Users\Martins\Desktop\projects\lexvita-ai-post-sales`. A pasta não existia; os projetos irmãos foram preservados.
- Nenhum `AGENTS.md` encontrado nos ancestrais consultados do destino.
- Ferramentas disponíveis: Node.js `v24.21.0`, npm `11.19.0`, Git `2.55.0.windows.3`.
- `docker`, `docker-compose`, `podman` e `podman-compose` não foram encontrados no PATH. Busca adicional em Program Files, Local Programs, WinGet/Links/Packages, Scoop, `.local`, Chocolatey e registros de instalação não localizou executável; nenhum serviço Docker/Podman foi localizado. `wsl --list --quiet` retornou sem distribuições. Nenhuma instalação ou alteração no sistema foi feita. Não há evidência de daemon/Compose funcional; instalação em local não consultado permanece possível.
- PPTX: 10 slides e 10 entradas de notas; texto extraído de todos, sem alterações na fonte.
- Etapa 1 agora tem dependências locais, aplicação base e testes. Nenhuma migration, container ou operação de negócio foi executada; resultados em `stage-1-report.md`.

## Etapas e gates

Prazo informado: 17/12/2026 às 09h19 de Brasília. Na revisão iniciada em 16/12 às 09h32 restavam cerca de **23 h 47 min** de tempo corrido, incluindo aprovações, pausas e entrega. Estimativa revisada de 14 h de implementação restante, com margem de cerca de 9 h nesse instante. Não é garantia de conclusão. Se houver bloqueios, simplificar controles complementares, sem cortar requisitos obrigatórios ou a integração real aprovada.

| Ordem | Objetivo / abordagem | Arquivos previstos | Aceite | Risco e trade-off | Commit sugerido, sem executar |
| --- | --- | --- | --- | --- | --- |
| 0 — concluída | Ler fontes e propor solução | README e `docs/` | Todos os requisitos, ataques, limites e decisões rastreados | Planejamento não comprova segurança implementada | `docs: define requirements and security architecture` |
| 1 — concluída | Base strict e configuração validada; verificar versões oficiais | `package.json`, lockfile, tsconfigs, `src/`, `.env.example`, testes/lint | Build, typecheck, lint e testes; evidências no relatório | Integrações não implementadas | `chore: bootstrap strict NestJS application` |
| 2 — concluída e validada | MySQL, migrations, seed hostil, replay/cotas e bootstrap Compose simples | `prisma/`, `infrastructure/database/`, `admission/`, Dockerfile, Compose, scripts | Build/lint/typecheck, 36 testes offline e 15 testes reais passam. Bootstrap vazio, privilégios e restart com volume verificados | Persistem limites de TLS local/retencão e dev dependencies; ver stage-2-validation.md | `feat: add persistence and atomic request admission` |
| 3 — implementada e validada | Segurança do webhook e contrato HTTP | `webhook/`, testes HTTP e de admissão | HMAC raw body, timestamp, schema, tamanho, replay e 200 eventos; rejeições não chamam modelo | Ordem dos middlewares e bytes originais são críticos | `feat: authenticate and limit webhook requests` |
| 4 — validada | Consulta isolada e transferência persistida | `post-sales/`, repositórios, templates, testes A/B | Etapa/data/pendências exatas; contexto sem IDs controlados pelo modelo; handoff idempotente | Cardinalidade 1:1 já aprovada | `feat: implement authorized post-sales tools` |
| 5 — validada | Adaptadores real e falso, contrato estruturado, falso hostil e saída fechada | `infrastructure/llm/`, dispatcher, validação, testes de contrato | Provedor real implementado sem alterar domínio; padrão/testes offline; ferramentas e argumentos hostis contidos, sem depender de detector lexical | Rede real não será necessária para testes; chamada externa só com credenciais disponíveis e escopo autorizado | `feat: add constrained real and fake language model adapters` |
| 6 — revisão complementar | Auditoria e casos S7 entregues com as etapas 4 e 5 | `infrastructure/audit/`, `test/security/`, scripts de suíte | Todos S7 e C01–C08; logs; falhas de DB; regressão ao remover barreiras | Não concentrar todos os testes nesta etapa; banco real obrigatório para concorrência | `test: cover adversarial and failure scenarios` |
| 7 — P0, 2 h | Verificação em ambiente limpo e documentação final | README, ameaças, matriz, scripts, Compose | Subida automática e comando único de testes reproduzidos; resultados/pendências reais; sem segredos versionados | Não declarar ponta a ponta se runtime não puder executar | `docs: document execution and verified security limits` |

Simplificações de controles adicionais: um único timeout e uma chamada por evento, sem retries/loop autônomo; um único provedor real inicial via HTTP nativo, sem SDK se não necessário; auditoria por eventos estruturados sem plataforma de observabilidade; limpeza por lote limitado, sem scheduler externo; sem framework de mutation testing, usando remoções controladas de barreiras; limite agregado simples, sem orçamento financeiro distribuído ou serviço adicional. Preservar testes hostis, HMAC/replay/cota atômicos, schema estrito, isolamento e respostas determinísticas.

Antes de cada etapa: objetivo, abordagem, arquivos e riscos; novas decisões arquiteturais relevantes precisam de aprovação. Ao concluir: alterações, testes com resultado real, riscos, progresso e mensagem de commit sugerida. Não fazer commits, pushes, publicação ou operações destrutivas sem autorização explícita.

## Estratégia de testes

1. Unitários para parser de decisão, políticas, templates, assinatura e validação de fatos. Falso modelo adversarial configurável, sem rede ou API key.
2. Integração MySQL para consultas por titularidade, unicidade de evento, atualização atômica de cota, idempotência de handoff, migrations e seed. Duas instâncias de serviço compartilham o banco nos casos de concorrência.
3. HTTP com Supertest sobre aplicação real: corpo bruto assinado e mutado, schema, tamanhos, rejeições, respostas e logs. Espiões demonstram ausência de chamadas ao modelo e repositório de negócio quando cabível; admissão usa o banco por necessidade.
4. Segurança cobre cada linha da matriz com fixtures A/B e sentinelas de CPF, senha e chave. Não registrar fixtures sensíveis em saída de erro de teste sem controle.
5. Regressão das barreiras: alterações locais controladas, restauradas antes da conclusão, comprovam que testes relevantes falham ao remover assinatura, titularidade, schema ou validação de saída. Não introduzir flags inseguras de produção.
6. Smoke Compose com banco vazio e nova subida sobre o mesmo volume. Comando único da suíte planejado: `docker compose --profile test run --rm tests`; só documentar como disponível depois de implementado e executado.

## Critério final de entrega

- D01–D18 e C01–C10 com evidências e estado atualizado na matriz.
- Testes sem credencial real; testes de concorrência e persistência em MySQL real.
- Compose inicializa migrations/seed e aplicação sem edição manual de arquivos.
- README contém protocolo de assinatura, exemplo do simulador, limites, comandos reais, decisões e limitações.
- Modelo de ameaças com conteúdo compatível com uma página; `.env.example` sem segredos reais.
- Sem alegações de entrega a atendente externo ou uso de LLM real quando operando em modo falso.
- Repositório local organizado; commit, remoto e publicação dependem de autorização posterior.

## Autorizações e próxima aprovação

A01–A08 aprovadas com ajustes. Etapa 1 autorizada, implementada e commitada em `02c0235` após autorização explícita e configuração de nome/e-mail apenas neste repositório. Etapa 2 autorizada, implementada e validada com MySQL real; commit autorizado após os checks finais. Runtime Docker já disponível e funcional nesta revisão. Etapa 3 validada e commitada em da0ffc5. Etapas 4 e 5 implementadas juntas e verificadas. As alterações das etapas 4 e 5 aguardam commit. Instalação ou alteração de ferramenta do sistema exige autorização específica; nenhuma foi realizada. Não fazer novos commits, pushes ou publicações sem autorização.
