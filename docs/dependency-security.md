# Dependências: impacto e tratamento de alertas

Auditoria local de 16/12/2026: **18 entradas moderadas**, nenhuma alta/crítica; `npm audit --omit=dev`: **zero vulnerabilidades conhecidas**. É um retrato do banco de advisories, não uma prova de ausência de falhas.

Rechecagem da candidata em 17/12/2026 com npm 11.19.0 manteve os mesmos totais: zero alertas de produção e 18 moderados na árvore completa. O lockfile permaneceu igual.

Os 18 pacotes sinalizados são: `@jest/core`, `@jest/expect`, `@jest/globals`, `@jest/reporters`, `@jest/transform`, `babel-jest`, `babel-plugin-istanbul`, `glob`, `jest`, `jest-circus`, `jest-cli`, `jest-config`, `jest-resolve-dependencies`, `jest-runner`, `jest-runtime`, `jest-snapshot`, `minimatch` e `test-exclude`. A contagem inclui propagação na árvore do Jest; não significa 18 falhas independentes na API.

| Advisory | Impacto / pré-condição | Correção publicada |
| --- | --- | --- |
| [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | Traversal pode continuar após abort, consumindo CPU/I/O | `glob` 13.0.7 ou 14.0.2 para esta falha; insuficiente para os demais alertas |
| [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) | Padrões ignore hostis podem provocar expansão e custo excessivo de CPU | `glob` 14.0.6 |
| [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) | Raiz com chaves pode invalidar exclusões e retornar arquivos que deveriam ser ignorados | `glob` 14.0.6 |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Padrão controlado por atacante com otimização elevada amplifica CPU/memória | `minimatch` 11.0.1 para esta falha; considerar também a seguinte |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | Escape pode ampliar/esvaziar correspondências e quebrar exclusões ou allowlists | `minimatch` 11.0.8 |

Mensagens HTTP não alimentam padrões de arquivos ou Jest. Os padrões de teste são internos e fixos; o checkout atual não contém chaves no caminho. Não foi demonstrada exploração remota desses advisories na API. Há risco de desenvolvimento/CI ao executar ferramentas sobre configurações, diretórios ou fontes hostis. Não confiar em glob ou `.gitignore` como barreira de proteção de segredos.

O runtime Docker usa `npm ci --omit=dev`. Tooling, inicialização e testes incluem as ferramentas e permanecem abrangidos pelo risco; não possuem porta HTTP pública. Manter fontes de execução confiáveis, segredos fora do contexto Docker e lockfile fixado. Reavaliar releases do Jest/cobertura que adotem correções; substituir transitivas por outro major exige validação de APIs e não foi feito. A tentativa de downgrade indicada pelo audit na etapa 1 ainda resolveu transitivas vulneráveis. Nenhum `npm audit fix --force` foi executado.

## Correção direcionada no CLI Prisma

Prisma 7.10.1 fixa `effect` 3.20.0 em `@prisma/config`, trazendo três entradas altas propagadas por [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw), ReDoS em certos schemas de template literals com entrada hostil. Corrigido desde `effect` 3.22.1.

Aplicado override restrito a `@prisma/config` → `effect` **3.22.6**, no mesmo major. A árvore instalada confirma o override, e o audit voltou a 18 moderadas e zero altas/críticas. Geração, validação do schema, diff offline, build e testes são verificados com essa resolução; migrations em MySQL e os 15 testes reais foram executados com sucesso. Não houve downgrade do Prisma nem adoção de release candidate.
