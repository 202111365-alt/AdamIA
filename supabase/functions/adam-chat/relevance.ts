const common = new Set('para como cuando donde cuales cual desde sobre este esta estos tengo estan entre puede puedes dime explica analiza muestra quiero necesito mismo todos todo tengo notas archivo archivos texto documento ejemplo pregunta'.split(' '));

export function rankRelevant<T>(items: T[], query: string, textOf: (item: T) => string) {
  const terms = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().match(/[\p{L}\d]{3,}|\b\d{1,2}\b/gu) || [];
  const wanted = new Set(terms(query).filter(word => !common.has(word)));
  if (!wanted.size) return items;
  return items.map(item => {
    const candidates = new Set(terms(textOf(item)));
    return { item, score: [...wanted].reduce((total, word) => total + Number(candidates.has(word)), 0) };
  }).sort((a, b) => b.score - a.score).map(entry => entry.item);
}

export function extractRelevant<T>(segments: T[], question: string, limit: number, textOf: (item: T) => string) {
  const items = segments.map((item, index) => ({ item, index, text: textOf(item).trim() })).filter(entry => entry.text);
  const selected: typeof items = [];
  let remaining = limit;
  let clipped = false;
  for (const entry of rankRelevant(items, question, item => item.text)) {
    if (remaining <= 40) break;
    const text = entry.text.slice(0, remaining - 2);
    if (text.length < entry.text.length) clipped = true;
    selected.push({ ...entry, text });
    remaining -= text.length + 2;
  }
  return { pieces: selected.sort((a, b) => a.index - b.index), partial: clipped || selected.length < items.length };
}
