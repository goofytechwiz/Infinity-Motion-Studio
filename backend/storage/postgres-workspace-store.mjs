import { createHash, randomUUID } from "node:crypto";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const problem = (message, status) => Object.assign(new Error(message), { status });
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
function canonical(value, depth = 0) {
  if (depth > 40) throw problem("Project document is nested too deeply.", 400);
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") { if (!Number.isFinite(value)) throw problem("Project document contains a non-finite number.", 400); return JSON.stringify(value); }
  if (Array.isArray(value)) return "[" + value.map(item => canonical(item, depth + 1)).join(",") + "]";
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) throw problem("Project document must contain only plain JSON data.", 400);
  const keys = Object.keys(value).sort();
  if (keys.some(key => ["__proto__", "prototype", "constructor"].includes(key))) throw problem("Project document contains a forbidden property.", 400);
  return "{" + keys.map(key => JSON.stringify(key) + ":" + canonical(value[key], depth + 1)).join(",") + "}";
}
async function transaction(pool, work) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await work(client); await client.query("COMMIT"); return result; }
  catch (error) { try { await client.query("ROLLBACK"); } catch {} throw error; }
  finally { client.release(); }
}
function requireIds(ownerId, projectId) {
  if (!UUID.test(ownerId || "") || (projectId !== undefined && !UUID.test(projectId || ""))) throw problem("Valid authenticated account and project IDs are required.", 400);
}
export function createPostgresWorkspaceStore(pool, { makeId = randomUUID } = {}) {
  if (!pool || typeof pool.connect !== "function" || typeof makeId !== "function") throw new TypeError("A PostgreSQL pool and ID generator are required.");
  return {
    async listProjects({ ownerId, limit = 50 }) {
      requireIds(ownerId);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw problem("Project page size must be between 1 and 100.", 400);
      const result = await pool.query("SELECT id, title, project_type, schema_version, head_revision, archived_at, created_at, updated_at FROM studio_projects WHERE owner_id = $1 AND archived_at IS NULL ORDER BY updated_at DESC, id LIMIT $2", [ownerId, limit]);
      return result.rows;
    },
    async getProject({ ownerId, projectId }) {
      requireIds(ownerId, projectId);
      const result = await pool.query("SELECT p.id, p.title, p.project_type, p.schema_version, p.head_revision, p.archived_at, p.created_at, p.updated_at, r.document, r.content_sha256 FROM studio_projects p LEFT JOIN studio_project_revisions r ON r.project_id = p.id AND r.owner_id = p.owner_id AND r.revision = p.head_revision WHERE p.id = $1 AND p.owner_id = $2", [projectId, ownerId]);
      if (!result.rows[0]) throw problem("Project not found.", 404);
      return result.rows[0];
    },
    async saveProjectRevision({ ownerId, projectId, expectedHeadRevision, schemaVersion, document }) {
      requireIds(ownerId, projectId);
      if (!Number.isSafeInteger(expectedHeadRevision) || expectedHeadRevision < 0) throw problem("A valid expected project revision is required.", 400);
      if (!Number.isSafeInteger(schemaVersion) || schemaVersion < 1) throw problem("A valid project schema version is required.", 400);
      if (!document || typeof document !== "object" || Array.isArray(document) || Object.getPrototypeOf(document) !== Object.prototype) throw problem("Project document must be a plain JSON object.", 400);
      const serialized = canonical(document);
      if (Buffer.byteLength(serialized, "utf8") > MAX_DOCUMENT_BYTES) throw problem("Project document exceeds the 2 MB limit.", 413);
      const digest = createHash("sha256").update(serialized).digest("hex");
      return transaction(pool, async client => {
        const locked = await client.query("SELECT head_revision, schema_version, archived_at FROM studio_projects WHERE id = $1 AND owner_id = $2 FOR UPDATE", [projectId, ownerId]);
        const project = locked.rows[0];
        if (!project || project.archived_at) throw problem("Project not found.", 404);
        if (Number(project.head_revision) !== expectedHeadRevision) throw problem("Project changed on another device. Reload or reconcile before saving.", 409);
        const nextRevision = expectedHeadRevision + 1;
        await client.query("INSERT INTO studio_project_revisions (id, project_id, owner_id, revision, parent_revision, schema_version, document, content_sha256) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)", [makeId(), projectId, ownerId, nextRevision, expectedHeadRevision, schemaVersion, serialized, digest]);
        await client.query("UPDATE studio_projects SET head_revision = $3, schema_version = $4, updated_at = now() WHERE id = $1 AND owner_id = $2", [projectId, ownerId, nextRevision, schemaVersion]);
        await client.query("INSERT INTO studio_sync_events (owner_id, project_id, revision, event_type) VALUES ($1, $2, $3, 'project_updated')", [ownerId, projectId, nextRevision]);
        return { projectId, revision: nextRevision, parentRevision: expectedHeadRevision, contentSha256: digest };
      });
    }
  };
}
