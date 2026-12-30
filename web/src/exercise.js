// The quick tap after a miss. It never touches the score: typing decides that.

const PARTS_EXTRA = 3;
const LINE_UP = 4;

// Common, easy to tell apart, and each with one plain meaning.
const FILLERS = [
  ["口", "mouth"], ["山", "mountain"], ["川", "river"], ["木", "tree"], ["日", "sun"], ["目", "eye"],
  ["田", "rice paddy"], ["火", "fire"], ["水", "water"], ["犬", "dog"], ["手", "hand"], ["車", "car"],
  ["女", "woman"], ["石", "stone"], ["虫", "insect"], ["耳", "ear"], ["力", "power"], ["王", "king"],
];
const KANA = [..."いうかきくこしじたちつとなにのひみもらりん"];
// The mix-ups worth practising: voiced pairs and long vowels.
const NEAR = {
  か: "が", き: "ぎ", く: "ぐ", け: "げ", こ: "ご", さ: "ざ", し: "じ", す: "ず", せ: "ぜ", そ: "ぞ", た: "だ", ち: "じ",
  つ: "っ", て: "で", と: "ど", は: "ば", ひ: "び", ふ: "ぶ", へ: "べ", ほ: "ぼ", っ: "つ", う: "お",
};
for (const [plain, voiced] of Object.entries(NEAR)) NEAR[voiced] ??= plain;

export function splitKana(reading) {
  return reading.match(/.[ゃゅょぁぃぅぇぉャュョァィゥェォ]?/gu) || [];
}

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const words = (text) => (text || "").toLowerCase().split(/[^a-z]+/).filter(Boolean);

// Glyphs that can't also be right: no shared character, no shared meaning.
function fillersFor(card, taken, count, random) {
  const meant = new Set((card.meanings || [card.meaning]).flatMap(words));
  const used = new Set([...(card.characters || ""), ...taken]);
  const out = [];
  const pool = [
    ...(card.similar || []).map((item) => [item.characters, item.meaning]),
    ...shuffled(FILLERS, random),
  ];
  for (const [glyph, meaning] of pool) {
    if (out.length >= count) break;
    if (!glyph || used.has(glyph) || [...glyph].some((char) => used.has(char)) || words(meaning).some((word) => meant.has(word))) continue;
    used.add(glyph);
    out.push(glyph);
  }
  return out;
}

function build(kind, answer, extras, random, ordered = false) {
  const tiles = shuffled([...answer, ...extras].map((label, id) => ({ id, label })), random);
  return { kind, answer, tiles, ordered };
}

export function exerciseFor(card, promptType, random = Math.random) {
  if (!card) return null;

  if (promptType === "reading") {
    const readings = card.readings || [];
    const target = (readings.find((item) => item.primary) || readings[0])?.reading;
    if (!target) return null;
    const answer = splitKana(target);
    const near = answer.map((kana) => NEAR[kana[0]]).filter(Boolean);
    const extras = [...new Set([...near, ...shuffled(KANA, random)])]
      .filter((kana) => !answer.includes(kana))
      .slice(0, Math.max(2, 4 - answer.length));
    return build("reading", answer, extras, random, true);
  }

  if (!card.characters) return null;
  const parts = [...new Set((card.components || []).map((item) => item.characters).filter(Boolean))];
  if (parts.length >= 2 && card.type === "kanji") {
    return build("parts", parts, fillersFor(card, parts, PARTS_EXTRA, random), random);
  }
  if (parts.length >= 2) {
    const answer = [...card.characters];
    return build("word", answer, fillersFor(card, parts, PARTS_EXTRA, random), random, true);
  }
  return build("spot", [card.characters], fillersFor(card, [], LINE_UP - 1, random), random);
}
