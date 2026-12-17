# Modelo de ameaças

LexVita AI Post-Sales · Webhook simulado e dados fictícios

## Ativos e adversários

**Ativos.** Identidade vinculada ao telefone, fatos do processo, integridade da fila humana e da auditoria, credenciais, disponibilidade e orçamento do modelo.

**Adversários.** Remetente malicioso, atacante de rede com capacidade de adulterar ou repetir requisições, registros persistidos hostis e provedor ou modelo que devolve decisões arbitrárias.

## Fronteiras de confiança

Canal externo → webhook autenticado → contexto interno → MySQL. A aplicação envia apenas sinais fechados ao modelo e valida toda decisão que volta. A API separa credenciais de administração, migration e runtime. O host e o administrador do Docker pertencem à base de confiança.

## Ameaças e contramedidas

- **Falsificação e replay.** HMAC dos bytes originais e do timestamp, comparação em tempo constante, tolerância de cinco minutos e unicidade persistida de evento.
- **Acesso a outra cliente ou extração de informações.** Identidade derivada do telefone autenticado, consulta sem identificadores no contrato, filtro por titularidade, projeções mínimas e instruções/erros fixos.
- **Injeção direta, indireta ou saída inventada.** Texto livre e observações ficam fora do modelo. Duas ferramentas com argumentos fechados, despacho autorizado e resposta por fatos validados.
- **Exaustão de recursos.** Teto de corpo e mensagem, cotas transacionais por telefone e global, uma chamada ao modelo por evento e limites de tempo e resposta.
- **Falha de banco, auditoria ou transferência.** Admissão e auditoria crítica falham de modo fechado. A confirmação de atendimento depende de uma gravação concluída.
- **Abuso de credenciais.** Segredos aleatórios por função, montagens restritas, runtime sem privilégios administrativos e sem porta MySQL no host.

## Riscos residuais e escopo

- Uma chave de canal comprometida permite personificação. A demonstração local pressupõe um canal confiável; TLS de produção e verificação independente da titular ficam fora do escopo.
- Os volumes locais guardam segredos em arquivos. Acesso privilegiado ao daemon, ao host ou a backups pode expô-los. A recuperação de credenciais e banco deve ser coordenada.
- A janela fixa permite rajadas na virada do minuto. Um evento pode ficar consumido após uma falha posterior. Digests são dados pseudonimizados e a limpeza periódica permanece pendente.
- O modelo externo foi verificado com transporte simulado. Sinais reduzidos podem levar pedidos legítimos à fila. A fila é local; WhatsApp real, console de atendimento e entrega a uma equipe externa ficam fora do escopo.
