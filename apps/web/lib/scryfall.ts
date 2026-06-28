// Build a Scryfall CDN image URL from a card id (architecture §12). The CDN (cards.scryfall.io)
// is not rate-limited; images are lazy-loaded and never gate game start. We only hold the id on the
// client, so we use the documented id-sharded path: /<size>/front/<id[0]>/<id[1]>/<id>.jpg

export type ImageSize = "small" | "normal" | "large";

export function cardImageUrl(scryfallId: string, size: ImageSize = "normal"): string {
  const a = scryfallId[0] ?? "0";
  const b = scryfallId[1] ?? "0";
  return `https://cards.scryfall.io/${size}/front/${a}/${b}/${scryfallId}.jpg`;
}
