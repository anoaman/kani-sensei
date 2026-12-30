import { api } from "./api.js";

// Where a round gets its questions and sends its answers. The drill screen treats them all the
// same: load() gives a queue of { item, prompt_type }, answer() grades one, and `again` on the
// result is the entry to bring back after a miss.

export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Today's set, or one queue of a level. Scored: this is what moves items.
export function courseRound({ daily = false, level, mode }, client = api) {
  return {
    async load() {
      const data = daily ? await client.daily() : await client.courseQueue(level, mode);
      const items = data.items || [];
      const queue = items.flatMap((item) => (item.prompts || ["meaning"]).map((prompt_type) => ({ item, prompt_type })));
      return { queue: shuffle(queue), size: items.length, today: daily ? data : null };
    },
    async answer(entry, body) {
      const result = await client.courseAnswer({ subject_id: entry.item.subject_id, prompt_type: entry.prompt_type, ...body });
      return result.retry ? result : { ...result, again: result.correct ? null : entry };
    },
  };
}

// Extra rounds. The server picks the questions and hands back a new one for each miss.
export function practiceRound({ min, max, count = 10, types, pool = "decay" }, client = api) {
  let session = null;
  return {
    async load() {
      const drill = await client.startDrill({
        min_level: min, max_level: max, count, object_types: types, pool, kind: "recall", modes: ["meaning", "reading"],
      });
      session = drill.session_id;
      const queue = drill.questions.map((question) => ({
        question_id: question.id,
        prompt_type: question.prompt_type,
        item: { characters: question.characters, type: question.object_type, level: question.level, stage_name: `Level ${question.level}` },
      }));
      return { queue, size: queue.length, today: null };
    },
    async answer(entry, { second_look: _, ...body }) { // the server counts second looks itself here
      const result = await client.answerDrill({ session_id: session, question_id: entry.question_id, ...body });
      if (result.retry) return result;
      return {
        ...result,
        subject_id: result.reveal?.subject_id,
        inspect: result.inspect && { ...result.inspect, srs_name: null }, // the old WaniKani stage, not the course's
        again: result.requeued ? { ...entry, question_id: result.requeued.id } : null,
      };
    },
  };
}

const within = (value, low, high, fallback) => (Number(value) >= 1 ? Math.min(high, Math.max(low, Math.round(Number(value)))) : fallback);

export function practiceFromQuery(search) {
  const query = new URLSearchParams(search);
  const min = within(query.get("min"), 1, 60, 1);
  const types = (query.get("types") || "").split(",").filter(Boolean);
  return {
    min,
    max: Math.max(min, within(query.get("max"), 1, 60, min)),
    count: within(query.get("count"), 1, 40, 10),
    types: types.length ? types : ["radical", "kanji", "vocabulary"],
    pool: query.get("pool") || "decay",
  };
}
