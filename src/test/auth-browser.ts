// Drives the real Better Auth instance (src/lib/auth.ts) through its HTTP handler, as a browser
// would. For the database tests only.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const ORIGIN = "http://localhost:3000"; // BETTER_AUTH_URL of the db tests (vitest.config.ts)

type SessionAnswer = {
  user: { id: string; email: string; role: string; emailVerified: boolean };
} | null;

/** Keeps its cookies: one per person. */
export function browser(handler: (request: Request) => Promise<Response>) {
  const jar = new Map<string, string>();

  async function call(method: "GET" | "POST", path: string, body?: unknown) {
    const response = await handler(
      new Request(path.startsWith("http") ? path : `${ORIGIN}/api/auth${path}`, {
        method,
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const at = pair.indexOf("=");
      const value = pair.slice(at + 1);
      if (!value || /max-age=0/i.test(cookie)) jar.delete(pair.slice(0, at));
      else jar.set(pair.slice(0, at), value);
    }
    const text = await response.text();
    const json: unknown = text.startsWith("{") ? JSON.parse(text) : null;
    return { status: response.status, json, location: response.headers.get("location") };
  }

  return {
    get: (path: string) => call("GET", path),
    post: (path: string, body: unknown = {}) => call("POST", path, body),
    session: async () => (await call("GET", "/get-session")).json as SessionAnswer,
  };
}

export type Browser = ReturnType<typeof browser>;

// CBOR, just what a WebAuthn attestation needs.
const head = (major: number, n: number) =>
  Buffer.from(
    n < 24 ? [(major << 5) | n] : n < 256 ? [(major << 5) | 24, n] : [(major << 5) | 25, n >> 8, n],
  );
const bytes = (b: Buffer) => Buffer.concat([head(2, b.length), b]);
const text = (s: string) => Buffer.concat([head(3, s.length), Buffer.from(s)]);
const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest();

/** A software passkey (ES256, attestation "none"). */
export function passkey() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  const id = randomBytes(32);
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
    bytes(Buffer.from(x!, "base64url")),
    Buffer.from([0x22]),
    bytes(Buffer.from(y!, "base64url")),
  ]);
  const clientData = (type: string, challenge: string) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: ORIGIN, crossOrigin: false }));
  const answer = (response: Record<string, Buffer>) => ({
    id: id.toString("base64url"),
    rawId: id.toString("base64url"),
    type: "public-key",
    clientExtensionResults: {},
    response: Object.fromEntries(
      Object.entries(response).map(([key, value]) => [key, value.toString("base64url")]),
    ),
  });
  const challengeOf = (json: unknown) => (json as { challenge: string }).challenge;
  let counter = 0;

  return {
    /** Adds the passkey to the account signed in. */
    async register(b: Browser) {
      const options = await b.get("/passkey/generate-register-options");
      const authData = Buffer.concat([
        sha256("localhost"),
        Buffer.from([0x45, 0, 0, 0, counter]),
        Buffer.alloc(16),
        Buffer.from([0, id.length]),
        id,
        cose,
      ]);
      const response = answer({
        clientDataJSON: clientData("webauthn.create", challengeOf(options.json)),
        attestationObject: Buffer.concat([
          head(5, 3),
          text("fmt"),
          text("none"),
          text("attStmt"),
          head(5, 0),
          text("authData"),
          bytes(authData),
        ]),
      });
      return b.post("/passkey/verify-registration", { response });
    },
    async signIn(b: Browser) {
      const options = await b.get("/passkey/generate-authenticate-options");
      counter++;
      const authenticatorData = Buffer.concat([
        sha256("localhost"),
        Buffer.from([0x05, 0, 0, 0, counter]),
      ]);
      const clientDataJSON = clientData("webauthn.get", challengeOf(options.json));
      const signed = Buffer.concat([authenticatorData, sha256(clientDataJSON)]);
      const signature = sign("sha256", signed, privateKey);
      return b.post("/passkey/verify-authentication", {
        response: answer({ clientDataJSON, authenticatorData, signature }),
      });
    },
  };
}
