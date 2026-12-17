export function asksForPaymentDetails(message: string): boolean {
  const words = message.normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return /\b(valor(?:es)?|receber|recebo|receberei|pagamento|quanto|quando cai|em que dia|prazo)\b/u.test(words);
}
