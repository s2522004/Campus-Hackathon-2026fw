import { completionFixtures, demoAvatar, emptyManifest, scenes } from "../out/tests/lib/mock/avatarFixtures.js";
import { completionSchema, eventSchema, growthSchema } from "../out/tests/types/avatar-contract.js";

const examples = { ...scenes, completeResponse: completionFixtures.complete, undoResponse: completionFixtures.undo };
const name = process.argv[2] ?? "completeResponse";
if (!Object.hasOwn(examples, name)) {
  console.error("例を選んでください", Object.keys(examples).join(", "));
  process.exitCode = 1;
} else {
  const example = examples[name];
  if ("occurrence" in example) completionSchema.parse(example);
  growthSchema.parse(example.growth);
  example.events.forEach(event => eventSchema.parse(event));
  console.log(JSON.stringify({ avatar: demoAvatar, manifest: emptyManifest, example }, null, 2));
}
