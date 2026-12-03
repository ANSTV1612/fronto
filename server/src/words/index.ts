import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CategoryInfo, DeckWord } from '@fronto/shared';

interface WordFile {
  categories: { id: string; label: string; emoji: string; words: DeckWord[] }[];
}

function locate(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // src/words → ../../data ; dist → ../data
  for (const p of [resolve(here, '../../data/words.fr.json'), resolve(here, '../data/words.fr.json'), resolve(process.cwd(), 'data/words.fr.json')]) {
    try {
      readFileSync(p);
      return p;
    } catch {
      /* next */
    }
  }
  throw new Error('words.fr.json introuvable');
}

export class WordBank {
  private readonly cats: WordFile['categories'];
  constructor(file: WordFile = JSON.parse(readFileSync(locate(), 'utf-8')) as WordFile) {
    this.cats = file.categories;
  }

  categories(): CategoryInfo[] {
    return this.cats.map((c) => ({ id: c.id, label: c.label, emoji: c.emoji, count: c.words.length }));
  }

  has(id: string) {
    return this.cats.some((c) => c.id === id);
  }

  /**
   * Tire `n` mots de la catégorie en évitant `used` (mots déjà joués dans la partie) et `exclude`.
   * Les mots ne sont marqués « joués » que lorsqu'ils sont réellement affichés (voir markUsed).
   * Si la catégorie est épuisée, complète avec des mots déjà joués.
   */
  draw(categoryId: string, n: number, used: Set<string>, random: () => number = Math.random, exclude: Set<string> = new Set()): DeckWord[] {
    const cat = this.cats.find((c) => c.id === categoryId);
    if (!cat) return [];
    const shuffle = (a: DeckWord[]) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [a[i], a[j]] = [a[j]!, a[i]!];
      }
      return a;
    };
    const fresh = shuffle(cat.words.filter((w) => !used.has(w.id) && !exclude.has(w.id)));
    const recycled = shuffle(cat.words.filter((w) => used.has(w.id) && !exclude.has(w.id)));
    return [...fresh, ...recycled].slice(0, n);
  }
}
