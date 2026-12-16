# Validação real da etapa 2 — 16/12/2026

**Resultado: persistência e bootstrap aprovados nos cenários executados, com 51 testes aprovados (36 offline + 15 em MySQL real).** Etapa 3 não iniciada. Nenhum mock foi usado para demonstrar transações, concorrência ou privilégios.

## Ambiente verificado

| Item | Evidência observada |
| --- | --- |
| Windows | `OsName`: Windows 11 Pro, x64, build 26300; cerca de 15,3 GiB de RAM |
| WSL | 2.7.14.0; kernel 6.18.33.2-2; `docker-desktop` Running, versão 2; WSL 2 como padrão |
| Virtualização | `VirtualizationFirmwareEnabled=True`, `HypervisorPresent=True`; execução efetiva de containers Linux |
| Docker Desktop | 4.103.0, instalação existente em Program Files, encontrada no registro e PATH |
| Docker Engine | Client/server 29.10.2, contexto desktop-linux, linux/amd64 |
| Docker Compose | 5.8.1; configuração validada com `config --quiet` |
| Serviço Windows | LanmanServer Running, Automatic |
| MySQL | Imagem 8.4.13.1 com digest fixado; **SELECT VERSION() retorna 8.4.13** |

Nenhum runtime, distribuição, recurso do Windows, BIOS ou serviço foi instalado/reconfigurado pelo agente. O runtime já estava disponível nesta revisão, ao contrário das inspeções anteriores. Não há necessidade de executar comandos de instalação neste momento.

`Get-WindowsOptionalFeature` exigiu elevação e não foi repetido com privilégios maiores. CIM reportou False em SLAT/VMMonitorModeExtensions; essa flag isolada não foi usada para declarar incompatibilidade, pois WSL 2 e containers Linux funcionaram efetivamente. O campo legado WindowsProductName disse Windows 10 Pro, mas OsName/build identificaram Windows 11 Pro. A compatibilidade operacional foi confirmada, sem certificar individualmente o suporte de cada build Windows pelo fabricante. Requisitos de referência: [Docker Desktop para Windows](https://docs.docker.com/desktop/setup/install/windows-install/).

## Bootstrap limpo e persistência após reinício

Foi utilizado o projeto isolado **lexvita-validation**. Antes da primeira subida, `compose ps -a` e a busca de volumes pelo label desse projeto estavam vazios. Não foi criado `.env`, usuário SQL ou arquivo de segredo manualmente.

1. `docker compose -p lexvita-validation up --build -d --wait --wait-timeout 240`: imagens construídas, bootstrap exit 0, MySQL healthy, initializer exit 0, API healthy.
2. Consulta ao banco confirmou uma migration concluída: `20261216130000_initial`, duas clientes, dois processos e uma pendência. A observação maliciosa foi mantida sem alterar a etapa real.
3. `scripts/verify-persistence.cjs` executou o seed duas vezes e comparou todos os registros antes/depois: nenhuma alteração, inclusive createdAt e observação.
4. Containers e redes foram removidos com `down`, **sem -v**; nova subida sem build nem preparação manual reutilizou os volumes. Migrations/seed/grants rodaram novamente e a API voltou healthy.
5. O mesmo helper após reinício confirmou a migration única e o mesmo checksum dos dados, além da idempotência em mais duas execuções de seed.

Checksum antes e depois: `030dc4e05db8a89510919b81852dc2c252962930dae6c0b9fae9d0fafc0f0568`. Ele cobre registros fictícios ordenados de clientes, processos e pendências; não é hash de credenciais. `/health` respondeu `{"status":"ok"}` antes e depois. Isso valida a inicialização/persistência desta etapa; o fluxo WhatsApp/LLM ainda não existe.

## Credenciais e privilégios efetivos

O helper confirmou três senhas distintas, sem imprimi-las. `CURRENT_USER()` retornou `lexvita_migrate@%` e `lexvita_runtime@%` nos respectivos clientes. A API roda com UID 1000; seu único arquivo de segredos contém as chaves runtime/webhook/audit, e `/run/initialize` não está montado.

SHOW GRANTS e tentativas reais no banco confirmaram:

- Leitura permitida apenas das colunas necessárias de Customer/BenefitProcess/ProcessPendingItem; internalObservation negada.
- Criação de tabela, alteração cadastral, alteração da etapa e acesso a `_prisma_migrations` negados ao runtime.
- UPDATE de InboundEvent limitado a **status** e de RateLimitBucket a **count**. Alterar subjectDigest ou scope foi negado pelo MySQL, mesmo em comandos sem linhas afetadas.
- Escrita de handoff/auditoria e admissão funcionam com essas permissões, conforme a suíte real.
- API não monta o volume de inicialização/root/migration; MySQL não publica a porta 3306 no host. Root remoto permanece restrito à rede interna e ao provisionamento por credencial separada.

O MySQL não fornece isolamento automático por cliente nessas permissões: esse vínculo continua no código do repositório e será integrado à autenticação do canal na etapa 3.

## Revisão e correções realizadas

| Encontrado | Correção / evidência |
| --- | --- |
| Jest não conseguia carregar os imports dinâmicos do compilador Prisma | Primeira execução real reportou 15 falhas em beforeAll por falta de `--experimental-vm-modules`. Flag adicionado apenas ao runner de integração, conforme [documentação do Jest](https://jestjs.io/docs/ecmascript-modules); API permanece sem esse flag. Nova execução passou |
| Contexto interno podia combinar ID de B com digest de A caso montado incorretamente | Repositório verifica o vínculo entre customerId e HMAC do telefone antes de ler andamento ou persistir handoff. Contextos misturados são recusados por testes reais |
| Spread de input de admissão aceitava campos extras no objeto enviado ao Prisma | Cópia explícita de eventId/subjectDigest/payloadDigest; teste passa canal extra e confirma persistência em whatsapp |
| UPDATE de admissão estava concedido à tabela inteira | Grants restritos às duas colunas efetivamente usadas; tentativas sobre colunas imutáveis falham e os 15 testes continuam passando |

As asserções existentes não foram afrouxadas. O teste de cota por telefone foi ampliado de 60 para **200 requisições concorrentes**, com dois pools independentes. Não houve alteração de limites ou aumento de permissões para fazer testes passarem.

## Resultados completos

Após o reinício, repetidos:

| Comando / verificação | Resultado |
| --- | --- |
| `docker compose ... config --quiet` | Exit 0 |
| Build Docker tooling/runtime e startup | Passaram; API/MySQL healthy |
| `npm run check` | Exit 0: typecheck, lint sem warnings, geração Prisma, build e 36 testes offline em quatro suítes |
| `docker compose ... --profile test run --rm tests` | Exit 0: **15/15 testes reais**, duração final reportada 15,618 s |
| Scripts de verificação e `node --check` | Passaram |
| `npm audit --omit=dev` | Zero vulnerabilidades conhecidas |
| Auditoria completa | Permanecem 18 moderadas documentadas em dependency-security.md; nenhum audit fix --force |
| Logs de bootstrap/serviços | Busca pelos cinco segredos gerados: **zero valores encontrados**, amostras de 12.364 bytes antes e 4.515 bytes depois do reinício |
| Arquivos candidatos ao commit | Varredura pelos mesmos cinco valores: nenhuma ocorrência no código/documentação/lockfile inspecionados |

Há um ExperimentalWarning esperado no runner de integração por VM Modules; ele não foi suprimido. Não é aviso de lint nem é emitido pela API por essa flag. Instalação de pacotes OpenSSL/CA ocorreu somente nas imagens Docker, não no Windows.

Os 15 casos reais executados são:

1. Migration/seed e contagens do banco de teste provisionado.
2. Isolamento A/B, projeção mínima, cliente desconhecida e contexto misturado.
3. Observação maliciosa preservada, etapa real e bloqueio de leitura pelo runtime.
4. Seed idempotente que preserva fatos já modificados.
5. FKs e unicidade de processo por cliente.
6. Evento único e replay sequencial; canal extra ignorado.
7. **30 replays concorrentes: uma admissão e 29 replays**, em dois pools.
8. **200 eventos concorrentes**: contadores dentro de 5 por janela na fixture; a segunda cliente continua com sua cota própria.
9. Cota global de 4 por janela na fixture entre 20 sujeitos distintos.
10. Handoff persistente e idempotente, vinculado ao evento/sujeito correto; mistura de cliente recusada.
11. Handoff recusado para evento RATE_LIMITED.
12. Trigger MySQL rejeita UPDATE de cota: erro sanitizado, rollback de evento e buckets, sem admissão; após remover a falha o evento pode ser admitido.
13. Credencial de banco inválida: admissão e handoff falham fechados.
14. Metadados de auditoria persistidos sem texto bruto; evento inexistente viola FK e não cria registro.
15. Identidades SQL distintas e negação real de DDL, dados sensíveis, escrita cadastral e UPDATE de colunas imutáveis.

## Concorrência e riscos residuais

INSERT com chave única resolve a disputa por evento no banco; o perdedor recebe replay sem consumir nova cota. Criação/trava de bucket e incremento condicional ocorrem na mesma transação InnoDB. A ordem telefone → global é constante, evitando inversões nesses dois recursos. O sucesso só é devolvido após commit; erro de driver, timeout ou rollback nunca se converte em admissão e não há retry na aplicação. Não foram reportados deadlocks nas execuções da suíte; não foi induzido um deadlock dedicado. O teste com trigger comprova rollback real, e não uma simulação do retorno de erro.

Limitações que permanecem:

- Janela fixa UTC, com possibilidade de rajada na fronteira entre minutos; a garantia é por bucket, não janela móvel. Uma recusa global pode consumir a cota do telefone conservadoramente.
- Crash após reservar evento pode consumir sua execução sem resposta; não há exactly-once ou reenvio automático.
- Limpeza automática/retencão ainda pendente; expirações estão gravadas e indexadas. Isso não reabre eventos automaticamente.
- Rede local da demonstração sem TLS; hosts remotos são rejeitados até implementação de TLS verificado. Recuperação de chave pública RSA é limitada ao recorte local documentado.
- Segredos persistidos em volumes privados dependem da segurança do host e de preservação conjunta com o banco. A varredura confirma ausência dos cinco valores conhecidos nos logs inspecionados, sem prometer cobertura de todo vazamento possível.
- Os 18 alertas moderados das ferramentas de desenvolvimento continuam sendo risco conhecido. Nenhum novo alerta alto foi mantido.
- HMAC/timestamp/limites HTTP e identidade atestada pelo canal serão etapa 3; IA/ferramentas e respostas determinísticas ainda exigem implementação. Esta validação não prova o fluxo completo do desafio.

O commit `feat: add MySQL persistence and atomic request admission` está autorizado pelo participante após estas verificações. Nenhum push/publicação e nenhuma implementação da etapa 3 foram realizados.
