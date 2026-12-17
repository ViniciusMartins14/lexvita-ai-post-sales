# Modelo inicial de ameaças

**Escopo:** uma API de pós-venda, webhook simulado, MySQL e modelo substituível. Ativos: vínculo telefone/cliente, andamento, disponibilidade/orçamento do modelo, segredos e integridade da auditoria. Adversários: remetente malicioso, atacante de rede, conteúdo persistido hostil e modelo comprometido. A matriz abaixo é o alvo de segurança; implementação/evidências parciais estão em `requirements.md`. Na etapa 2, persistência e bootstrap foram validados em MySQL real: 15 testes, restart com volumes e privilégios efetivos; evidências em stage-2-validation.md. Na etapa 3, a entrada HTTP, admissão concorrente e falhas no MySQL foram verificadas. Nas etapas 4 e 5, o fluxo HTTP completo foi validado com MySQL e modelo hostil. O adaptador externo teve o contrato verificado com transporte simulado. A barreira de autorização fica no contexto interno, na lista de operações e na validação de argumentos e fatos.

| Ameaça / fronteira | Contramedida proposta | Evidência exigida |
| --- | --- | --- |
| Falsificar telefone/corpo na entrada | HMAC dos bytes originais e timestamp assinado; comparação segura | Assinatura ausente/errada, corpo alterado e timestamp inválido não chamam modelo |
| Repetir requisição ou concorrer em instâncias | Chave única de evento no MySQL e janela de tempo | Replay sequencial e concorrente executam no máximo uma vez |
| Acessar outra cliente por mensagem ou modelo | Identidade interna; argumentos sem identificador; consulta com titularidade | A/B isoladas mesmo com CPF, IDs e argumentos extras |
| Injection direta ou em campo do banco | Sem SQL/ferramenta genérica; texto livre não governa autorização; observação excluída | Ataques S7 e modelo hostil não mudam etapa nem consultam B |
| Extrair prompt, ferramentas, CPF ou senha | Minimização antes do LLM; templates fechados; erros e auditoria sanitizados | Sentinelas não aparecem em payload ao modelo, HTTP nem logs |
| Modelo inventar data/valor ou executar operações extras | Decisão estrita, duas ferramentas, um despacho, respostas por fatos validados | Saída hostil, ferramenta desconhecida, múltiplas chamadas e dados inválidos bloqueados |
| Flood ou modelo travado gerar custo/indisponibilidade | Limites de bytes/texto, cota atômica por telefone, teto agregado, concorrência e timeout | 200 eventos e execuções simultâneas respeitam teto; chamada cancelada/limitada |
| Falha de banco ou auditoria permitir bypass | Admissão e registro crítico fail closed; handoff só confirmado após persistir | Falhas injetadas não chamam LLM sem admissão nem afirmam transferência inexistente |
| SQL injection e privilégio excessivo | Consultas parametrizadas, projeções mínimas, conta runtime sem DDL | Integração MySQL e inspeção de permissões |

**Fronteiras:** Internet → canal autenticado → contexto interno → banco; aplicação → modelo externo → dispatcher; aplicação → resposta/auditoria. HMAC autentica o canal que atesta o telefone; não comprova por si só posse do telefone pela pessoa. Digests com chave reduzem exposição e continuam sendo dados pseudonimizados. A expiração está indexada e a limpeza automática segue pendente.

**Limites e riscos residuais:** chave do canal comprometida permite personificação; invasão do host/banco e abuso por operador privilegiado exigem controles operacionais adicionais. Sem WhatsApp real, autenticação independente da cliente, frontend ou deploy. O provedor recebe sinais fixos de intenção no lugar do texto original. Isso reduz a cobertura de formulações pouco familiares e preserva a opção de atendimento humano. O fluxo externo foi verificado com transporte simulado. Classificação de intenção pode errar; autorização e conteúdo final continuam limitados no código. Queda após reservar evento pode perder resposta, sem reexecutar. Encaminhamento é um registro local, sem equipe externa conectada. TLS e gestão operacional de chaves são necessários fora da demonstração local.

Este documento é o conteúdo inicial destinado à entrega de uma página; a paginação será validada no formato final, se houver exportação.
