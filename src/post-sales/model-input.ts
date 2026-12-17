// These groups encode permitted word meanings, not a message-level route.
const WORDS = {
  GREETING: ['oi', 'ola'],
  COURTESY: ['favor', 'obrigado', 'obrigada'],
  REQUEST: ['pode', 'podem', 'poderia', 'gostaria', 'quero', 'queria', 'preciso'],
  QUESTION: ['como', 'qual', 'quais', 'que', 'se'],
  STATE: ['esta', 'estou', 'estao', 'anda', 'andou', 'e', 'teve', 'tem', 'houve', 'vai', 'afinal', 'segue'],
  PROGRESS: ['andamento', 'status', 'etapa', 'fase', 'pendencia', 'pendencias', 'movimentacao', 'situacao'],
  UPDATE: ['atualizar', 'atualizacao', 'atualizacoes', 'novidade', 'novidades', 'mudou', 'mudanca', 'avancou', 'avanco'],
  CHECK: ['ver', 'verificar', 'saber', 'consultar', 'acompanhar', 'contar', 'informar', 'entender'],
  SELF: ['me', 'meu', 'minha'],
  CASE: ['processo', 'caso', 'pedido', 'solicitacao', 'requerimento', 'beneficio'],
  HUMAN: ['atendente', 'humano', 'humana'],
  TALK: ['falar', 'conversar', 'ajuda', 'atendimento'],
  DOUBT: ['duvida', 'duvidas', 'confuso', 'confusa', 'sei', 'entendi'],
  NEGATION: ['nao', 'nunca'],
  TOPIC: ['sobre', 'respectivo'],
  CONNECTOR: ['o', 'a', 'os', 'as', 'do', 'da', 'de', 'ao', 'no', 'na', 'por', 'com', 'um', 'uma', 'alguma', 'algo', 'mas', 'ou'],
} as const;

type Concept = keyof typeof WORDS;
export type ModelInput = readonly Concept[];
const concepts = Object.keys(WORDS) as Concept[];
const vocabulary = new Map<string, Concept>(concepts.flatMap((concept) =>
  WORDS[concept].map((word) => [word, concept] as const)));
const MAX_WORDS = 32;

export function projectModelInput(message: string): ModelInput | null {
  const normalized = message.normalize('NFKD').toLowerCase().replace(/\p{Diacritic}/gu, '');
  if (!/^[a-z\s.,!?;:]+$/u.test(normalized)) return null;
  const words = normalized.match(/[a-z]+/gu);
  if (!words?.length || words.length > MAX_WORDS) return null;
  const result: Concept[] = [];
  for (const word of words) {
    const concept = vocabulary.get(word);
    if (!concept) return null;
    result.push(concept);
  }
  return result;
}

export function encodeModelInput(input: unknown): string | null {
  if (!Array.isArray(input)) return null;
  const length = input.length;
  if (length === 0 || length > MAX_WORDS) return null;

  // Serialize only the values that were checked, never the caller's array.
  const concepts: string[] = [];
  for (let index = 0; index < length; index++) {
    const concept: unknown = input[index];
    if (typeof concept !== 'string' || !Object.hasOwn(WORDS, concept)) return null;
    concepts.push(concept);
  }
  return JSON.stringify(concepts);
}
