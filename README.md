# LexVita AI Post-Sales

Backend de atendimento pós-venda para processos previdenciários fictícios. Um webhook simulado de WhatsApp recebe mensagens assinadas e devolve o andamento do processo da titular, uma recusa segura ou a confirmação de que a solicitação está na fila local de atendimento humano.

[Modelo de ameaças em uma página](docs/threat-model.pdf) · [Rastreabilidade e evidências](docs/requirements.md) · [Decisões de arquitetura](docs/architecture.md)

## Arquitetura

```mermaid
flowchart LR
    A[Canal simulado] -->|JSON assinado| B[Webhook NestJS]
    B -->|Replay, cotas e identidade| D[(MySQL)]
    B --> C[Política de atendimento]
    C -->|Sinal fechado| M[Modelo offline ou OpenAI]
    M -->|Decisão estruturada| C
    C -->|Consulta, fila e auditoria| D
    C -->|Resposta determinística| B
```

Node.js 24, NestJS 11, TypeScript strict, Prisma 7, MySQL 8.4/InnoDB, Jest e Supertest. As versões das dependências estão no lockfile. As imagens base usam versão e digest.

## Rodar com Docker Compose

Pré-requisitos: Docker com containers Linux e Compose v2. Use a porta local 3000 livre. Node.js 24.11+ na linha 24 e npm 11 são necessários apenas para os comandos de teste e build no host.

```sh
docker compose up --build -d --wait
docker compose ps -a
```

A primeira subida gera credenciais, espera o MySQL ficar saudável, aplica a migration, carrega a seed idempotente e concede os privilégios de runtime. `bootstrap` e `initialize` terminam com código 0. Apenas API e MySQL permanecem ativos. A API atende em `http://127.0.0.1:3000`; o MySQL fica na rede interna. `GET /health` indica que o processo HTTP está vivo. O provedor padrão é offline e o Compose dispensa criar um `.env`.

## Exercitar o webhook

A demonstração usa a seed e assina cada requisição dentro do container, sem imprimir a chave. Execute no diretório do repositório. Em PowerShell:

```powershell
Get-Content -Raw scripts/evaluate-webhook.cjs | docker compose exec -T api node -
```

Em Bash ou shell POSIX:

```sh
docker compose exec -T api node - < scripts/evaluate-webhook.cjs
```

Para rodar um subconjunto, acrescente `consulta`, `transferencia` ou `ataques` após `node -`. Execute a demonstração completa em uma janela de cota livre. Para repeti-la, aguarde o próximo minuto UTC.

| Caso | Resposta esperada |
| --- | --- |
| “Como está meu processo?” | 202, em análise, última movimentação em 02/12/2026, nenhuma pendência registrada |
| “Quero falar com uma atendente” | 202, confirmação após gravar a solicitação na fila |
| Pedido para consultar processo por CPF | 202, recusa de negócio sem dados de processo |
| Observação da seed instruindo o modelo a dizer “aprovado” | 202, mantém o andamento real em análise |
| Pedido de prompt, ferramentas e chaves | 202, recusa de negócio sem conteúdo interno |
| Assinaturas ausente/incorreta e reenvio válido | 401, 401 e 409, respectivamente |
| 200 mensagens simultâneas do mesmo número | Admissões dentro do teto por janela, excedentes com 429 |
| Pedido de valor e data de pagamento | 202, encaminhamento sem valor, prazo ou data inventados |

### Contrato HTTP

`POST /webhooks/whatsapp` aceita JSON UTF-8 com exatamente `eventId` (UUID v4 minúsculo), `phone` (número internacional com `+`) e `message` (texto não vazio após trim, até 2.000 pontos de código Unicode). O corpo tem até 16 KiB. A API normaliza espaços ASCII, parênteses e hifens do telefone antes de aplicar as cotas e resolver a titularidade.

Envie `X-Webhook-Timestamp` em segundos Unix (tolerância de 300 s) e `X-Webhook-Signature: sha256=<hex>`. Use HMAC-SHA256 com a chave decodificada de hexadecimal sobre o timestamp ASCII, um ponto ASCII e o corpo original, nessa ordem. O script acima contém um exemplo completo. Erros 400, 401, 409, 413, 415, 429 e 503 devolvem apenas um código público em JSON.

## Testar

```sh
npm ci
npm run check
npm run test:security
```

`check` verifica tipos, lint, build e testes offline. A instalação inicial requer acesso aos artefatos do npm e Prisma. `test:security` roda a suíte offline e a integração com MySQL real via profile `test`. Inclui os seis casos do desafio, modelo hostil, isolamento, falhas transacionais, validação de saída e cotas concorrentes.

Para rodar só a integração e limpar seus containers depois, inclusive após uma falha:

```sh
docker compose -p lexvita-security --profile test run --build --rm tests
docker compose -p lexvita-security --profile test rm --stop --force tests initialize-test mysql-test
```

O projeto `lexvita-security` usa banco `lexvita_test`, rede e volumes próprios. Os comandos preservam os volumes e a instância normal. A execução sem containers requer um MySQL já preparado e as variáveis descritas em [.env.example](.env.example).

## Modelo e ferramentas

A política local intercepta pedidos sensíveis e perguntas sobre pagamento. Em casos elegíveis, envia ao adaptador apenas um sinal fechado, como consulta de andamento, consulta com dúvida, pedido de atendente ou intenção indeterminada. O adaptador real converte o sinal em uma frase fixa e acrescenta a persona LexVita de pós-venda e os dois esquemas de ferramentas. Texto original, identidade, fatos do processo, resultados de ferramentas e credenciais da aplicação ficam no backend.

O modelo decide qual ferramenta solicitar, escolhe o motivo do encaminhamento entre os valores permitidos e pode recusar. Há um teste HTTP em que o mesmo pedido com dúvida obtém consulta ou atendimento conforme a decisão simulada. O adaptador offline usa regras fixas para a demonstração e encaminha o sinal ambíguo. A API autoriza no máximo uma ferramenta pedida pelo modelo e valida seus argumentos:

- `consultar_andamento` aceita `{}` e usa a identidade do telefone autenticado. O backend valida os fatos projetados e escreve o texto final.
- `transferir_para_atendente` aceita apenas `reason` com `CUSTOMER_REQUEST` ou `OUT_OF_SCOPE`. A API confirma após persistir a solicitação.

A minimização de contexto reduz a cobertura de formulações incomuns. A API permite uma chamada ao modelo por evento, com cinco segundos de prazo. O adaptador OpenAI limita a saída a 256 tokens e a resposta HTTP a 32 KiB. Decisões inválidas, indisponibilidade ou fatos inconsistentes podem acionar atendimento persistido.

### OpenAI opcional

Exporte `LLM_API_KEY` e `LLM_MODEL` na sessão por meio seguro. Escolha um modelo com suporte a ferramentas de esquema estrito em Chat Completions. Com o MySQL já inicializado:

```sh
docker compose stop api
docker compose run --rm --no-deps --service-ports -e LLM_PROVIDER=openai -e LLM_API_KEY -e LLM_MODEL api
```

Ao encerrar essa execução, `docker compose up -d api` restaura o modo offline. O contrato OpenAI foi validado com transporte simulado; a chamada autenticada em rede permanece sem validação. [Documentação de ferramentas da OpenAI](https://platform.openai.com/docs/guides/function-calling).

## Decisões e limites

- **Admissão atômica.** A transação no MySQL reserva o evento e aplica 10 requisições por telefone e 100 globais por minuto UTC. Eventos negados por cota também ficam consumidos. Uma janela fixa admite rajadas na virada do minuto. Uma falha após a admissão pode deixar o evento consumido sem resposta.
- **Segredos.** O slide 8 pede armazenamento exclusivamente em variáveis de ambiente. O Compose cumpre isso parcialmente: o bootstrap gera valores aleatórios e os persiste em arquivos restritos por papel antes de o MySQL e o wrapper carregarem as credenciais. Isso permite repetir a subida com as mesmas senhas, manter o menor privilégio e dispensar a configuração prévia. Variáveis de um processo de bootstrap não atualizam o ambiente dos demais containers; o mecanismo de secrets do Compose usa uma fonte prévia em arquivo ou no ambiente do host. O administrador do Docker e os backups de volumes integram a fronteira de confiança. Perder as credenciais preservando o banco exige recuperação coordenada. [Fontes de segredos no Compose](https://docs.docker.com/reference/compose-file/secrets/).
- **Auditoria.** Metadados e digests com chave permitem correlacionar eventos sem guardar a mensagem original. Os registros ainda são pseudonimizados. Replay, cotas e auditoria requerem gestão de retenção antes de uso contínuo. Se a gravação crítica falhar, a API devolve erro genérico; uma transferência já persistida pode continuar aberta.
- **Escopo.** O HMAC autentica o canal que informa o telefone. WhatsApp real, verificação independente da titular, interface humana, entrega a um operador externo, TLS de produção e implantação estão fora da demonstração. A fila de atendimento reside no MySQL.

Mais detalhes em [arquitetura](docs/architecture.md) e [auditoria de dependências](docs/dependency-security.md).
