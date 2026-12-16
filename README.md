# LexVita AI Post-Sales

Serviço de consulta de andamento de processos previdenciários por webhook simulado de WhatsApp.

**Estado: etapa 1 implementada; etapa 2 aguardando aprovação.** Base NestJS, configuração validada, build, lint e testes de inicialização disponíveis. Banco, webhook de negócio, containers e adaptadores LLM ainda não foram implementados. Nenhum commit foi criado.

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

As evidências implementadas estão identificadas na matriz; os demais itens continuam planejados. A documentação está em português; código, símbolos e futuras mensagens de commit serão em inglês, preservando `consultar_andamento` e `transferir_para_atendente`.

## Progresso

| Etapa | Estado |
| --- | --- |
| Leitura e inspeção do ambiente | Concluída |
| Matriz, arquitetura, modelagem e ameaças | Propostas documentadas |
| Aprovação de decisões relevantes | A01–A08 aprovadas com ajustes registrados |
| Etapa 1: configuração, estrutura e testes de startup | Implementada |
| Etapa 2 e seguintes | Aguardando aprovação / não iniciadas |
| Docker Compose e validação ponta a ponta | Não iniciados |

## Executar a base local

Requisitos: Node.js 24.11 ou superior na linha 24 e npm 11. Versões exatas das dependências estão em `package-lock.json`.

```sh
npm ci
npm run check
```

`check` executa typecheck, lint, build e testes. `npm test` também faz o build antes dos testes; a suíte atual não usa banco, rede externa ou credenciais externas.

Para subir somente o endpoint de liveness, copie `.env.example` para `.env`, preencha `DATABASE_URL`, `WEBHOOK_SECRET` e `AUDIT_SECRET`, e execute:

```sh
npm run build
npm start
```

Use duas chaves independentes de 32 bytes em hexadecimal; há comando de geração no `.env.example`. Nenhum segredo recebe fallback fixo. A URL de MySQL é validada, mas ainda não há conexão ou consulta. `/health` retorna apenas `{"status":"ok"}`; não informa prontidão de banco ou LLM. O servidor escuta `127.0.0.1:3000` por padrão.

`LLM_PROVIDER=fake` é o padrão de configuração. `openai` exige `LLM_API_KEY` e `LLM_MODEL` explícitos; os adaptadores serão implementados na etapa de IA. Não há inferência nem classificador lexical nesta base.

O bootstrap automático de segredos e o Compose serão tratados na etapa 2. Docker/Compose/Podman não foram localizados nos caminhos e registros consultados; nenhum componente do sistema foi instalado ou alterado.
