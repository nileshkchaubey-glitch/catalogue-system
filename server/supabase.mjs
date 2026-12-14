const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
export const uuid = (value) =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
export const validWorkspaceWriteKey = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export function supabaseClient(env, fetchUpstream) {
  const url = new URL(env.SUPABASE_URL);
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  // Both values are trusted Worker bindings, never derived from browser input.
  // The release operator records the approved origin independently of the URL.
  const approved = env.CATALOGUE_APPROVED_SUPABASE_ORIGIN;
  const originAllowed = approved === undefined
    ? loopback.has(url.hostname) && ["http:", "https:"].includes(url.protocol)
    : typeof approved === "string" &&
      /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(approved) &&
      url.origin === approved;
  if (
    !originAllowed ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
    typeof key !== "string" || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  ) throw Error("Invalid Supabase configuration");

  return async (path, { token, headers, ...options } = {}) => {
    const requestHeaders = new Headers(headers);
    requestHeaders.set("apikey", key);
    if (token) requestHeaders.set("Authorization", `Bearer ${token}`);
    const response = await fetchUpstream(url.origin + path, {
      ...options,
      headers: requestHeaders,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw Error("Unexpected Supabase redirect");
    }
    return response;
  };
}

export async function ownerProfile(supabase, token) {
  if (!token) return { status: 401 };
  const userResponse = await supabase("/auth/v1/user", { token });
  if ([401, 403].includes(userResponse.status)) return { status: 401 };
  if (!userResponse.ok) throw Error("Auth service unavailable");
  const user = await userResponse.json();
  if (!uuid(user?.id) || user.is_anonymous !== false || user.role !== "authenticated")
    return { status: 403 };

  const query = new URLSearchParams({
    owner_id: `eq.${user.id}`,
    select: "id,owner_id,business_name,currency",
    limit: "2",
  });
  const response = await supabase(`/rest/v1/business_profiles?${query}`, { token });
  if ([401, 403].includes(response.status)) return { status: response.status };
  if (!response.ok) throw Error("Profile service unavailable");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw Error("Invalid profile response");
  const row = rows[0];
  if (rows.length !== 1 || row?.owner_id !== user.id || !uuid(row.id) ||
      typeof row.business_name !== "string" || typeof row.currency !== "string")
    return { status: 403 };
  return {
    status: 200,
    ownerId: user.id,
    profile: { id: row.id, business_name: row.business_name, currency: row.currency },
  };
}

const workspacePath = "/rest/v1/catalogue_workspaces";
const saveWorkspacePath = "/rest/v1/rpc/save_catalogue_workspace";
const photoDigest = /^catalog-studio\/photos\/([a-f0-9]{64})$/;

export const sha256Hex = async (bytes) => Array.from(
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  byte => byte.toString(16).padStart(2, "0"),
).join("");

export async function readBody(body, limit) {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export const jpegBytes = (bytes) => bytes?.length >= 4 && bytes[0] === 255 && bytes[1] === 216 &&
  bytes.at(-2) === 255 && bytes.at(-1) === 217;

export async function catalogueRpc(supabase, token, name, body, writeKey) {
  const headers = { "Content-Type": "application/json" };
  if (writeKey) headers["X-Catalogue-Workspace-Write-Key"] = writeKey;
  return supabase(`/rest/v1/rpc/${name}`, { method: "POST", token, headers, body: JSON.stringify(body) });
}

export function supabaseWorkspace(supabase, { ownerId }, token, valid, workspaceWriteKey, relational = false) {
  const ownerFilter = `owner_id=eq.${ownerId}`;
  let current;

  async function fetchWorkspace() {
    if (relational) {
      const response = await catalogueRpc(supabase, token, "read_catalogue_records_document", {});
      if (!response.ok) throw Error("Workspace read failed");
      const { document, revision, active } = await response.json();
      if (active === false && document === null && revision === null) return null;
      if (typeof active !== "boolean" || !uuid(revision) || !valid(document))
        throw Error("Unexpected workspace record");
      return { etag: revision, active, json: async () => document };
    }
    const response = await supabase(`${workspacePath}?select=owner_id,revision,document&${ownerFilter}&limit=2`, { token });
    if (!response.ok) throw Error("Workspace read failed");
    const rows = await response.json();
    if (!Array.isArray(rows)) throw Error("Unexpected workspace record");
    if (rows.length === 0) return null;
    const { owner_id, revision, document } = rows[0] ?? {};
    if (rows.length !== 1 || owner_id !== ownerId || !uuid(revision) || !valid(document))
      throw Error("Unexpected workspace record");
    return { etag: revision, json: async () => document };
  }

  const workspace = () => current ??= fetchWorkspace();

  async function getPhoto(digest) {
    const response = await supabase(`/storage/v1/object/authenticated/catalogue-media/${ownerId}/${digest}.jpg`, { token });
    if (response.status === 404) return null;
    if (response.status === 400) {
      const details = await response.json().catch(() => null);
      if (String(details?.statusCode) === "404") return null;
    }
    if (!response.ok) throw Error("Photo read failed");
    if (response.headers.get("Content-Type")?.split(";")[0] !== "image/jpeg") {
      await response.body?.cancel();
      return null;
    }
    return { body: response.body };
  }

  async function verifyPhoto(digest) {
    const photo = await getPhoto(digest);
    if (!photo) return false;
    const bytes = await readBody(photo.body, 5 * 1024 * 1024);
    return jpegBytes(bytes) && await sha256Hex(bytes) === digest;
  }

  return {
    relational,
    verifyPhoto,
    async rateBasis(ids) {
      const response = await catalogueRpc(supabase, token, "read_catalogue_rate_basis", { variant_ids: ids });
      if (!response.ok) throw Error("Rate records unavailable");
      return response.json();
    },
    async saveRecords(expected, initial, changes) {
      if (!relational || !validWorkspaceWriteKey(workspaceWriteKey) || (expected !== null && !uuid(expected)))
        throw Error("Invalid record write configuration");
      const response = await catalogueRpc(supabase, token, "write_catalogue_records", {
        expected_revision: expected, initial_document: initial, changes,
      }, workspaceWriteKey);
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        if (payload?.code === "40001") return null;
        if (["23503", "23505", "23514", "22P02"].includes(payload?.code)) return { invalid: true };
        throw Error("Record write failed");
      }
      const revision = await response.json();
      if (revision === null) return null;
      if (!uuid(revision) || revision === expected) throw Error("Record write not confirmed");
      return { etag: revision };
    },
    head: workspace,
    async get(key) {
      const photo = photoDigest.exec(key);
      return photo ? getPhoto(photo[1]) : workspace();
    },
    async put(key, data, options) {
      const photo = photoDigest.exec(key);
      if (photo) {
        if (relational && (!jpegBytes(data) || await sha256Hex(data) !== photo[1]))
          throw Error("Invalid JPEG bytes");
        const response = await supabase(`/storage/v1/object/catalogue-media/${ownerId}/${photo[1]}.jpg`, {
          method: "POST",
          token,
          headers: { "Content-Type": "image/jpeg", "x-upsert": "false" },
          body: data,
        });
        if (response.ok) return { created: true };
        if (response.status === 409 || response.status === 400) {
          if (relational) {
            if (await verifyPhoto(photo[1])) return;
            throw Error("Stored JPEG bytes could not be verified");
          }
          const existing = await getPhoto(photo[1]);
          if (existing) {
            await existing.body?.cancel();
            return;
          }
        }
        throw Error("Photo upload failed");
      }

      const expected = options?.onlyIf?.etagMatches;
      if (!validWorkspaceWriteKey(workspaceWriteKey) ||
          (expected === undefined ? options?.onlyIf?.etagDoesNotMatch !== "*" : !uuid(expected)))
        throw Error("Invalid workspace write configuration");
      const response = await supabase(saveWorkspacePath, {
        method: "POST",
        token,
        headers: {
          "Content-Type": "application/json",
          "X-Catalogue-Workspace-Write-Key": workspaceWriteKey,
        },
        body: JSON.stringify({ expected_revision: expected ?? null, workspace_document: JSON.parse(data) }),
      });
      if (!response.ok) throw Error("Workspace write failed");
      const revision = await response.json();
      if (revision === null) return null;
      if (!uuid(revision) || revision === expected) throw Error("Workspace write not confirmed");
      return { etag: revision };
    },
  };
}
