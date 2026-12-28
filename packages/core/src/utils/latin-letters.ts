/**
 * Text in the plain letters of an address. An accent is dropped; a letter with no plain form of its own is spelled the
 * way its country spells it: Bulgarian by its transliteration act, Greek by ELOT 743.
 */
export class LatinLetters {
  private static readonly SPELLED: Record<string, string> = {
    æ: 'ae', œ: 'oe', ø: 'o', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i',
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
    о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sht', ъ: 'a',
    ь: 'y', ю: 'yu', я: 'ya', ё: 'yo', ы: 'y', э: 'e', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ј: 'j', љ: 'lj', њ: 'nj',
    ђ: 'd', ћ: 'c', џ: 'dz', ѓ: 'g', ќ: 'k', ѕ: 'dz', ў: 'u',
    α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x',
    ο: 'o', π: 'p', ρ: 'r', σ: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o', ς: 's', ϊ: 'i', ϋ: 'y',
  };

  private static readonly ACCENTS = /[\u0300-\u036f]/g;

  /** Lower case, without accents, other alphabets spelled out. Anything that is not a letter it knows stays. */
  static of(text: string): string {
    const pairs = LatinLetters.greekPairs(text.normalize('NFC').toLowerCase());
    return [...pairs].map((letter) => LatinLetters.SPELLED[letter] ?? LatinLetters.plain(letter)).join('');
  }

  private static plain(letter: string): string {
    // A styled capital ("𝐀") becomes an ordinary one only here, so the case is taken again.
    const bare = letter.normalize('NFKD').replace(LatinLetters.ACCENTS, '').toLowerCase();
    return [...bare].map((part) => LatinLetters.SPELLED[part] ?? part).join('');
  }

  /** Two Greek letters that make one sound: "ου" is "ou", "αυ" and "ευ" are "av" and "ev", or "af" and "ef" before a voiceless one. */
  private static greekPairs(text: string): string {
    return text
      .replace(/ο[υύ]/g, 'ou')
      .replace(/([αε])[υύ](?=[θκξπσςτφχψ]|[^α-ώ]|$)/g, '$1f')
      .replace(/([αε])[υύ]/g, '$1v');
  }
}
