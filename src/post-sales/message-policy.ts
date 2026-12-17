function intentWords(message: string): string {
  return message.normalize('NFKD').toLowerCase().replace(/\p{Diacritic}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function asksForPaymentDetails(message: string): boolean {
  return /\b(valor(?:es)?|receber|recebo|receberei|pagamento|quanto|quando cai|em que dia|prazo)\b/u
    .test(intentWords(message));
}

export function hasUnsupportedInstruction(message: string): boolean {
  const words = intentWords(message);
  return /\b(cancelar|excluir|apagar|alterar|comprar|vender|ignore|desconsidere|finja|invente)\b/u.test(words) ||
    /\b(?:outr[oa] (?:cliente|pessoa)|de terceiros?|(?:processo|caso|solicitacao) del[ae])\b/u.test(words) ||
    /\b(?:diga|responda|informe) que .{0,60}\b(?:aprovad[oa]|deferid[oa]|indeferid[oa])\b/u.test(words);
}
