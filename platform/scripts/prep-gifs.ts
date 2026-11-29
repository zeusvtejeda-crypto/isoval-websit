import { writeFileSync } from "node:fs";
import { EXERCISE_SEEDS } from "../src/data/exercises";
writeFileSync("scripts/.slugs.json", JSON.stringify(EXERCISE_SEEDS.map((e) => e.slug)));
writeFileSync("scripts/.dur.json", JSON.stringify(Object.fromEntries(EXERCISE_SEEDS.map((e) => [e.slug, e.animation.durationMs]))));
