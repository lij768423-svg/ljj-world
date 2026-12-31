import assert from "node:assert/strict";
import test from "node:test";
import { usedWeights } from "../scripts/phosphor-weights.mjs";

const file = (body, icon = "Sun") => `import { ${icon} } from "@phosphor-icons/react/${icon}";\n${body}`;

test("collects the literal weights of an icon across files", () => {
  const used = usedWeights([file('<Sun size={15} weight="bold" />'), file('<Sun className="x" onClick={() => go()} weight="fill" />')]);
  assert.deepEqual([...used.get("Sun")].sort(), ["bold", "fill"]);
});

test("keeps every weight when a use cannot be read", () => {
  for (const body of ["<Sun size={15} />", "<Sun weight={weight} />", "const cells = [{ Icon: Sun }];", '<Sun weight="bold" /><Sun />']) {
    assert.equal(usedWeights([file(body)]).get("Sun"), null, body);
  }
  assert.equal(usedWeights([file("const Icon = Sun;"), file('<Sun weight="bold" />')]).get("Sun"), null);
});
