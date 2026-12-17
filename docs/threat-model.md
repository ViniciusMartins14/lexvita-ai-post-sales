# Modelo de ameaças

LexVita AI Post-Sales · Webhook simulado e dados fictícios

## Ativos e adversários

**Ativos.** Identidade vinculada ao telefone, fatos do processo, integridade da fila humana e da auditoria, credenciais, disponibilidade e orçamento do modelo.

**Adversários.** Remetente malicioso, atacante de rede com capacidade de adulterar ou repetir requisições, registros persistidos hostis e provedor ou modelo que devolve decisões arbitrárias.

## Fronteiras de confiança

Canal externo → webhook autenticado → contexto interno → MySQL. Antes de cruzar a fronteira do provedor, a aplicação troca cada palavra permitida por um conceito público de um vocabulário fechado. Mensagens que não admitem essa projeção integral ficam no backend. A API separa credenciais de administração, migration e runtime.

## Ameaças e contramedidas

- **Falsificação e replay.** HMAC dos bytes originais e do timestamp, comparação em tempo constante, tolerância de cinco minutos e unicidade persistida de evento.
- **Acesso a outra cliente ou extração de informações.** Identidade derivada do telefone autenticado, consulta sem identificadores no contrato, filtro por titularidade, projeções mínimas e instruções/erros fixos.
- **Injeção direta, indireta ou saída inventada.** Conceitos são dados não confiáveis em mensagem separada da persona. Texto livre e observações ficam no backend. Duas ferramentas com argumentos fechados, despacho autorizado e resposta por fatos validados.
- **Exposição ao provedor.** O adaptador copia e valida os rótulos públicos antes de serializar, com tamanho limitado. Detectores de segredos conhecidos são auxiliares. O provedor não recebe fatos do processo em uma segunda chamada.
- **Exaustão de recursos.** Teto de corpo e mensagem, cotas transacionais por telefone e global, uma chamada ao modelo por evento e limites de tempo e resposta.
- **Falha de banco, auditoria ou transferência.** Admissão e auditoria crítica falham de modo fechado. A confirmação de atendimento depende de uma gravação concluída.
- **Abuso de credenciais.** Segredos aleatórios por função, montagens restritas, runtime sem privilégios administrativos e sem porta MySQL no host.

## Riscos residuais e escopo

- Uma chave de canal comprometida permite personificação. A demonstração local pressupõe um canal confiável; TLS de produção e verificação independente da titular ficam fora do escopo.
- O host, o daemon Docker e os backups pertencem à base de confiança. Acesso privilegiado pode expor os segredos dos volumes. A recuperação de credenciais e banco deve ser coordenada.
- A janela fixa permite rajadas na virada do minuto. Um evento pode ficar consumido após uma falha posterior. Digests são dados pseudonimizados e a limpeza periódica permanece pendente.
- Os conceitos revelam parte do assunto. Texto livre pode conter segredos sem marcador, por isso perguntas legítimas fora do vocabulário vão à fila. O contrato externo foi testado com transporte simulado. A fila é local. WhatsApp real, console e entrega externa ficam fora do escopo.
