// Lab-owned CSS must not override the pinned Story overlay's dark slide footer.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/app.css"), "utf8");
const broker = readFileSync(join(process.cwd(), "src/tabs/BrokerTab.jsx"), "utf8");

describe("consumer stylesheet ownership", () => {
  it("scopes legacy verdict styling to the Credential broker, not shared evidence or Story slides", () => {
    expect(broker).toContain('className="stack credential-broker"');
    expect(css).toContain(".credential-broker .verdict {");
    expect(css).toContain(".credential-broker .verdict .features li {");
    expect(css).not.toMatch(/^\.verdict(?:[\s.{[])/m);
  });
});
