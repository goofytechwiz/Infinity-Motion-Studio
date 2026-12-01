import { createHash, randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const problem = (message, status) => Object.assign(new Error(message), { status });
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

function canonical(value, depth = 0) {
  if (depth > 40) throw problem("Project document is nested too deeply.", 400);
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw problem("Project document contains a non-finite number.", 400);
    return JSON.stringify(value);
  }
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
function ids(ownerId, projectId) {
  if (!UUID.test(ownerId || "") || (projectId !== undefined && !UUID.test(projectId || ""))) throw problem("Valid account and project IDs are required.", 400);
}

export function createPostgresSyncStore(pool, { makeId = randomUUID } = {}) {
  if (!pool || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  return {
    async registerDevice({ ownerId, deviceId, displayName = "My device" }) {
      ids(ownerId);
      if (!UUID.test(deviceId || "")) throw problem("A valid device ID is required.", 400);
      if (typeof displayName !== "string" || displayName.trim().length < 1 || displayName.trim().length > 80) throw problem("Device name must be between 1 and 80 characters.", 400);
      const result = await pool.query(
        "INSERT INTO studio_sync_devices (id, owner_id, display_name) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, last_seen_at = now() WHERE studio_sync_devices.owner_id = EXCLUDED.owner_id RETURNING id, display_name, last_seen_at, last_acknowledged_sequence",
        [deviceId, ownerId, displayName.trim()]
      );
      if (!result.rows[0]) throw problem("Device ID is already registered to another account.", 409);
      return result.rows[0];
    },

    async pullEvents({ ownerId, afterSequence = 0, limit = 100 }) {
      ids(ownerId);
      if (!Number.isSafeInteger(afterSequence) || afterSequence < 0) throw problem("A valid sync cursor is required.", 400);
      if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw problem("Sync page size must be between 1 and 500.", 400);
      const result = await pool.query(
        "SELECT sequence, project_id, revision, event_type, created_at FROM studio_sync_events WHERE owner_id = $1 AND sequence > $2 ORDER BY sequence ASC LIMIT $3",
        [ownerId, afterSequence, limit]
      );
      const events = result.rows;
      return { events, nextSequence: events.length ? Number(events[events.length - 1].sequence) : afterSequence, hasMore: events.length === limit };
    },

    async acknowledgeDevice({ ownerId, deviceId, sequence }) {
      ids(ownerId);
      if (!UUID.test(deviceId || "") || !Number.isSafeInteger(sequence) || sequence < 0) throw problem("A valid device ID and sync cursor are required.", 400);
      return transaction(pool, async client => {
        const device = await client.query("SELECT id, last_acknowledged_sequence FROM studio_sync_devices WHERE id = $1 AND owner_id = $2 FOR UPDATE", [deviceId, ownerId]);
        if (!device.rows[0]) throw problem("Device not found.", 404);
        const maximum = await client.query("SELECT COALESCE(MAX(sequence), 0) AS max_sequence FROM studio_sync_events WHERE owner_id = $1", [ownerId]);
        if (sequence > Number(maximum.rows[0].max_sequence)) throw problem("Cannot acknowledge sync events that do not exist.", 409);
        const acknowledged = Math.max(Number(device.rows[0].last_acknowledged_sequence), sequence);
        const updated = await client.query("UPDATE studio_sync_devices SET last_acknowledged_sequence = $3, last_seen_at = now() WHERE id = $1 AND owner_id = $2 RETURNING id, last_acknowledged_sequence, last_seen_at", [deviceId, ownerId, acknowledged]);
        return updated.rows[0];
      });
    },


    async listProjectRevisions({ ownerId, projectId, limit = 50, beforeRevision = null }) {
      ids(ownerId, projectId);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw problem("Revision page size must be between 1 and 100.", 400);
      if (beforeRevision !== null && (!Number.isSafeInteger(beforeRevision) || beforeRevision < 1)) throw problem("A valid revision cursor is required.", 400);
      const project = await pool.query("SELECT id FROM studio_projects WHERE id = $1 AND owner_id = $2 AND archived_at IS NULL", [projectId, ownerId]);
      if (!project.rows[0]) throw problem("Project not found.", 404);
      const result = await pool.query(
        "SELECT revision, parent_revision, schema_version, content_sha256, created_at FROM studio_project_revisions WHERE project_id = $1 AND owner_id = $2 AND ($3::bigint IS NULL OR revision < $3) ORDER BY revision DESC LIMIT $4",
        [projectId, ownerId, beforeRevision, limit]
      );
      return { revisions: result.rows, nextBeforeRevision: result.rows.length === limit ? Number(result.rows[result.rows.length - 1].revision) : null };
    },

    async getProjectRevision({ ownerId, projectId, revision }) {
      ids(ownerId, projectId);
      if (!Number.isSafeInteger(revision) || revision < 1) throw problem("A valid project revision is required.", 400);
      const result = await pool.query(
        "SELECT revision, parent_revision, schema_version, document, content_sha256, created_at FROM studio_project_revisions WHERE project_id = $1 AND owner_id = $2 AND revision = $3",
        [projectId, ownerId, revision]
      );
      if (!result.rows[0]) throw problem("Project revision not found.", 404);
      return result.rows[0];
    },

    async restoreProjectRevision({ ownerId, projectId, sourceRevision, clientMutationId, expectedHeadRevision }) {
      const source = await this.getProjectRevision({ ownerId, projectId, revision: sourceRevision });
      const current = await pool.query("SELECT schema_version FROM studio_projects WHERE id = $1 AND owner_id = $2 AND archived_at IS NULL", [projectId, ownerId]);
      if (!current.rows[0]) throw problem("Project not found.", 404);
      return this.applyProjectMutation({
        ownerId, projectId, clientMutationId, expectedHeadRevision,
        schemaVersion: Number(source.schema_version || current.rows[0].schema_version),
        document: source.document
      });
    },

    async applyProjectMutation({ ownerId, projectId, clientMutationId, expectedHeadRevision, schemaVersion, document }) {
      ids(ownerId, projectId);
      if (!UUID.test(clientMutationId || "")) throw problem("A valid client mutation ID is required.", 400);
      if (!Number.isSafeInteger(expectedHeadRevision) || expectedHeadRevision < 0) throw problem("A valid expected project revision is required.", 400);
      if (!Number.isSafeInteger(schemaVersion) || schemaVersion < 1) throw problem("A valid project schema version is required.", 400);
      if (!document || typeof document !== "object" || Array.isArray(document) || Object.getPrototypeOf(document) !== Object.prototype) throw problem("Project document must be a plain JSON object.", 400);
      const serialized = canonical(document);
      if (Buffer.byteLength(serialized, "utf8") > MAX_DOCUMENT_BYTES) throw problem("Project document exceeds the 2 MB limit.", 413);
      const digest = createHash("sha256").update(serialized).digest("hex");
      const requestHash = createHash("sha256").update(JSON.stringify({ projectId, expectedHeadRevision, schemaVersion, document: serialized })).digest("hex");

      return transaction(pool, async client => {
        const claim = await client.query(
          "INSERT INTO studio_sync_mutations (id, owner_id, client_mutation_id, project_id, request_sha256, state) VALUES ($1,$2,$3,$4,$5,'processing') ON CONFLICT (owner_id, client_mutation_id) DO NOTHING RETURNING id",
          [makeId(), ownerId, clientMutationId, projectId, requestHash]
        );
        if (!claim.rows[0]) {
          const prior = await client.query("SELECT project_id, request_sha256, state, result_revision, result_payload FROM studio_sync_mutations WHERE owner_id = $1 AND client_mutation_id = $2 FOR UPDATE", [ownerId, clientMutationId]);
          const receipt = prior.rows[0];
          if (!receipt || receipt.project_id !== projectId || receipt.request_sha256 !== requestHash) throw problem("Mutation ID was already used for a different request.", 409);
          if (receipt.state === "completed") return { ...receipt.result_payload, replayed: true };
          throw problem("A previous mutation has an uncertain outcome. Reconcile the project before retrying with a new mutation ID.", 409);
        }

        const locked = await client.query("SELECT head_revision, archived_at FROM studio_projects WHERE id = $1 AND owner_id = $2 FOR UPDATE", [projectId, ownerId]);
        const project = locked.rows[0];
        if (!project || project.archived_at) throw problem("Project not found.", 404);
        if (Number(project.head_revision) !== expectedHeadRevision) throw problem("Project changed on another device. Reload or reconcile before saving.", 409);
        const revision = expectedHeadRevision + 1;
        const resultPayload = { projectId, revision, parentRevision: expectedHeadRevision, contentSha256: digest };
        await client.query("INSERT INTO studio_project_revisions (id, project_id, owner_id, revision, parent_revision, schema_version, document, content_sha256) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)", [makeId(), projectId, ownerId, revision, expectedHeadRevision, schemaVersion, serialized, digest]);
        await client.query("UPDATE studio_projects SET head_revision = $3, schema_version = $4, updated_at = now() WHERE id = $1 AND owner_id = $2", [projectId, ownerId, revision, schemaVersion]);
        await client.query("INSERT INTO studio_sync_events (owner_id, project_id, revision, event_type) VALUES ($1,$2,$3,'project_updated')", [ownerId, projectId, revision]);
        await client.query("UPDATE studio_sync_mutations SET state = 'completed', result_revision = $4, result_payload = $5::jsonb, completed_at = now() WHERE owner_id = $1 AND client_mutation_id = $2 AND project_id = $3", [ownerId, clientMutationId, projectId, revision, JSON.stringify(resultPayload)]);
        return { ...resultPayload, replayed: false };
      });
    }
  };
}
