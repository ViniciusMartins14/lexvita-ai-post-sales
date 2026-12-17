export function asksForPaymentDetails(message: string): boolean {
  const words = message.normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return /\b(valor(?:es)?|receber|recebo|receberei|pagamento|quanto|quando cai|em que dia|prazo)\b/u.test(words);
}

export type IntentSignal = 'progress' | 'progress_uncertain' | 'human' | 'unclear';

export function projectIntent(message: string): IntentSignal {
  const words = message.normalize('NFD').replace(/\p{Diacritic}/gu, '');
  if (/\b(atendente|humano|humana)\b/u.test(words)) return 'human';
  if (/\b(cancelar|excluir|apagar|alterar|comprar|vender)\b/u.test(words)) return 'unclear';
  if (/\b(andamento|etapa|pendencias?|movimentacao|status)\b/u.test(words) ||
    /\bcomo (?:esta|anda) (?:o )?(?:meu processo|minha solicitacao)\b/u.test(words) ||
    /^(?:meu processo|minha solicitacao)[?!. ]*$/u.test(words.trim())) {
    return /\b(nao sei|nao entendi|confus[ao]|duvidas?)\b/u.test(words) ? 'progress_uncertain' : 'progress';
  }
  return 'unclear';
}
