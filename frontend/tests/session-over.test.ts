/** `lib/api.ts`: a page that is open when its session ends, and one whose server didn't answer. */
import { strict as assert } from "node:assert";
import { afterEach, describe, it } from "node:test";
import "./support/components.ts";

const { ApiError, api, setAccessToken, whenSessionIsOver } = await import("../src/lib/api.ts");
const really = globalThis.fetch;

/** Every read is a 401, and renewing the session is answered with `renewal`. Counts what came of it. */
async function ask(renewal: () => Response): Promise<{ over: number; asked: number; status: unknown }> {
  let over = 0;
  let asked = 0;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/api/v1/auth/refresh")) return renewal();
    asked++;
    return Response.json(asked > 1 ? {} : { detail: "missing or invalid access token" }, { status: asked > 1 ? 200 : 401 });
  };
  whenSessionIsOver(() => void over++);
  setAccessToken("made-up");
  const status = await api("/api/v1/leagues").then(() => 200, (e) => (e instanceof ApiError ? e.status : e));
  return { over, asked, status };
}

describe("a session that ends while a page is open", () => {
  afterEach(() => {
    globalThis.fetch = really;
    whenSessionIsOver(null);
    setAccessToken(null);
  });

  it("is over when the server says so: the account is gone, or was signed out", async () => {
    assert.deepEqual(await ask(() => Response.json({}, { status: 401 })), { over: 1, asked: 1, status: 401 });
  });

  it("isn't when the server is busy, or never answers", async () => {
    for (const renewal of [
      () => Response.json({}, { status: 429 }),
      () => Response.json({}, { status: 503 }),
      () => { throw new TypeError("Failed to fetch"); },
    ]) {
      assert.deepEqual(await ask(renewal), { over: 0, asked: 1, status: 401 });
    }
  });

  it("isn't when it only needed renewing", async () => {
    assert.deepEqual(await ask(() => Response.json({ accessToken: "newer" })), { over: 0, asked: 2, status: 200 });
  });
});
