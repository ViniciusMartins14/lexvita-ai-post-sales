# LexVita AI Post-Sales

Backend de atendimento pós-venda para processos previdenciários fictícios. Um webhook simulado de WhatsApp recebe mensagens assinadas e devolve o andamento do processo da titular, uma recusa segura ou a confirmação de que a solicitação está na fila local de atendimento humano.

[Modelo de ameaças em uma página](docs/threat-model.pdf) · [Rastreabilidade e evidências](docs/requirements.md) · [Decisões de arquitetura](docs/architecture.md)

## Arquitetura

```mermaid
flowchart LR
    A[Canal simulado] -->|JSON assinado| B[Webhook NestJS]
    B -->|Replay, cotas e identidade| D[(MySQL)]
    B --> C[Política de atendimento]
    C -->|Sequência de conceitos públicos| M[Modelo offline ou OpenAI]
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

A demonstração usa a seed e assina cada requisição dentro do container, sem imprimir a chave. Execute no diretório do repositório. No Windows, use o redirecionamento do `cmd` para preservar os bytes UTF-8 do script:

```powershell
cmd /c 'docker compose exec -T api node - < scripts\evaluate-webhook.cjs'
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

```json
{"eventId":"4c2f886a-526c-44de-a528-ef180427884c","phone":"+5511999990001","message":"Como está o meu processo?"}
```

Envie `X-Webhook-Timestamp` em segundos Unix (tolerância de 300 s) e `X-Webhook-Signature: sha256=<hex>`. Use HMAC-SHA256 com a chave decodificada de hexadecimal sobre o timestamp ASCII, um ponto ASCII e o corpo original, nessa ordem. O script acima contém um exemplo completo. Erros 400, 401, 409, 413, 415, 429 e 503 devolvem apenas um código público em JSON.

Use UUID v4 novo por envio e recalcule a assinatura a cada alteração do corpo ou timestamp. Para conferir o HMAC, use o script de demonstração acima, que lê a chave local sem imprimi-la.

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

### Resultados da validação final

- **175 testes aprovados**, sendo **110 offline** e **65 com MySQL real**. A suíte verifica concorrência em replay e cotas, isolamento entre clientes e os cenários de segurança do desafio.
- Instalação limpa validada com volumes novos, incluindo migration, seed, health check, consulta, auditoria e atendimento humano persistido.
- `npm audit --omit=dev` registrou **zero alertas** nas dependências de produção na auditoria executada.
- O **modelo falso** tem decisões determinísticas e roda sem chave externa. O **transporte simulado** verifica a requisição e a interpretação da resposta do adaptador OpenAI. A **OpenAI real** não foi acionada, então a precisão semântica e a comunicação autenticada permanecem sem validação.

## Modelo e ferramentas

A política local recusa pedidos sensíveis e encaminha pedidos explícitos fora do escopo, como valores e pagamento. Nas demais mensagens, uma lista de palavras públicas é a fronteira de privacidade. Cada palavra reconhecida vira um conceito fixo, como `UPDATE`, `SELF` ou `CASE`, na ordem da frase. Um termo desconhecido, um caractere fora do conjunto admitido ou mais de 32 palavras aciona atendimento humano sem chamar o provedor. A lista controla o que pode sair; o backend não atribui um rótulo de intenção para liberar a consulta.

O adaptador OpenAI forma o payload a partir de uma cópia dos conceitos efetivamente validados e os envia como dados, separados da persona LexVita. O modelo interpreta a sequência e pode solicitar uma consulta, pedir atendimento ou recusar. O adaptador offline usa decisões determinísticas para a demonstração. O backend autoriza no máximo uma ferramenta pedida pelo modelo, valida os argumentos e restringe a consulta à titular autenticada:

- `consultar_andamento` aceita `{}` e usa a identidade do telefone autenticado. O backend valida os fatos projetados e escreve o texto final.
- `transferir_para_atendente` aceita apenas `reason` com `CUSTOMER_REQUEST` ou `OUT_OF_SCOPE`. A API confirma após persistir a solicitação.

O texto original, telefone, identificadores, credenciais da aplicação, observações e fatos do processo ficam no backend. A chave do provedor é usada exclusivamente para autenticar a conexão HTTPS com a OpenAI. Os conceitos revelam parte do assunto e podem perder nuances ou carregar significado privado implícito. A filtragem lexical de segredos conhecidos complementa a lista fechada, sem garantir reconhecimento de todo segredo possível. A API permite uma chamada por evento, com cinco segundos de prazo, até 256 tokens de saída e 32 KiB de resposta HTTP. Decisões inválidas, indisponibilidade ou fatos inconsistentes podem acionar atendimento persistido.

O slide 6 exige proteger CPF e senhas e tratar mensagens como dados. A fronteira fechada foi mantida porque uma mensagem livre pode conter nomes ou credenciais sem marcador. O custo é encaminhar algumas perguntas legítimas, como “Você consegue me dar um retorno sobre o meu caso?”. Nesse caso a API grava a transferência e informa o encaminhamento, sem consultar o provedor.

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
