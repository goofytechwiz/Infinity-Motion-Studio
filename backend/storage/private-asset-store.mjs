import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/i;
const MAX_BYTES = 250 * 1024 * 1024;
const MIME = {
  image: /^(image\/(jpeg|png|webp|gif|avif))$/,
  video: /^(video\/(mp4|webm|quicktime))$/,
  audio: /^(audio\/(mpeg|mp4|wav|webm|ogg|aac|flac))$/,
  document: /^(application\/(pdf|json)|text\/(plain|markdown))$/,
  other: /^(application\/octet-stream)$/
};
const fail = (message, status) => Object.assign(new Error(message), { status });
const validId = value => UUID.test(value || "");
function safeName(value) {
  if (typeof value !== "string") throw fail("A file name is required.", 400);
  const name = value.normalize("NFKC").replace(/[\\/\0-\x1f\x7f]/g, "_").trim();
  if (!name || name.length > 255 || name === "." || name === "..") throw fail("The file name is invalid.", 400);
  return name;
}
function validUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:" ? url.toString() : null; }
  catch { return null; }
}
function validateAsset({ mediaType, contentType, byteSize, sha256 }) {
  if (!Object.hasOwn(MIME, mediaType) || typeof contentType !== "string" || !MIME[mediaType].test(contentType)) throw fail("That media type is not allowed.", 415);
  if (!Number.isSafeInteger(byteSize) || byteSize < 1 || byteSize > MAX_BYTES) throw fail("Files must be between 1 byte and 250 MB.", 413);
  if (sha256 !== undefined && sha256 !== null && !SHA256.test(sha256)) throw fail("The SHA-256 checksum is invalid.", 400);
}
async function transaction(pool, work) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await work(client); await client.query("COMMIT"); return result; }
  catch (error) { try { await client.query("ROLLBACK"); } catch {} throw error; }
  finally { client.release(); }
}
export function createPrivateAssetStore(pool, storage, scanner, { makeId = randomUUID, uploadTtlSeconds = 300, downloadTtlSeconds = 120 } = {}) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool is required.");
  for (const method of ["signUpload", "signDownload", "headObject", "deleteObject"]) if (typeof storage?.[method] !== "function") throw new TypeError("A private object-storage adapter with " + method + "() is required.");
  if (typeof scanner?.scanObject !== "function") throw new TypeError("A malware scanner with scanObject() is required; assets must fail closed until scanning is configured.");
  if (typeof makeId !== "function" || !Number.isInteger(uploadTtlSeconds) || uploadTtlSeconds < 30 || uploadTtlSeconds > 300 || !Number.isInteger(downloadTtlSeconds) || downloadTtlSeconds < 30 || downloadTtlSeconds > 300) throw new TypeError("Asset IDs and short signed-URL lifetimes are required.");
  return {
    async beginUpload({ ownerId, projectId, originalName, mediaType, contentType, byteSize, sha256 }) {
      if (!validId(ownerId) || !validId(projectId)) throw fail("A verified account and project are required.", 400);
      validateAsset({ mediaType, contentType, byteSize, sha256 });
      const name = safeName(originalName);
      const project = await pool.query("SELECT id FROM studio_projects WHERE id = $1 AND owner_id = $2 AND archived_at IS NULL", [projectId, ownerId]);
      if (!project.rows[0]) throw fail("Project not found.", 404);
      const id = makeId();
      if (!validId(id)) throw new TypeError("The asset ID generator must return a UUID.");
      const objectKey = "private/" + ownerId + "/" + projectId + "/" + id;
      const signed = await storage.signUpload({ objectKey, contentType, byteSize, expiresInSeconds: uploadTtlSeconds });
      const uploadUrl = validUrl(signed?.url);
      if (!uploadUrl) throw fail("Private storage did not return a secure upload URL.", 502);
      await pool.query("INSERT INTO studio_assets (id, project_id, owner_id, object_key, original_name, media_type, content_type, byte_size, sha256, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending')", [id, projectId, ownerId, objectKey, name, mediaType, contentType, byteSize, sha256 || null]);
      return { assetId: id, uploadUrl, expiresInSeconds: uploadTtlSeconds, requiredHeaders: { "Content-Type": contentType } };
    },

    async completeUpload({ ownerId, projectId, assetId }) {
      if (!validId(ownerId) || !validId(projectId) || !validId(assetId)) throw fail("Valid account, project and asset IDs are required.", 400);
      const found = await pool.query("SELECT id, object_key, content_type, byte_size, sha256, status FROM studio_assets WHERE id = $1 AND project_id = $2 AND owner_id = $3", [assetId, projectId, ownerId]);
      const asset = found.rows[0];
      if (!asset) throw fail("Asset not found.", 404);
      if (asset.status === "available") return { assetId, status: "available" };
      if (!["pending", "quarantined"].includes(asset.status)) throw fail("This asset cannot be completed.", 409);
      const head = await storage.headObject({ objectKey: asset.object_key });
      if (!head || Number(head.byteSize) !== Number(asset.byte_size) || head.contentType !== asset.content_type || (asset.sha256 && String(head.sha256 || "").toLowerCase() !== asset.sha256)) {
        throw fail("Uploaded file verification failed. The asset remains private and unavailable.", 422);
      }

      // Quarantine before scanning. Scanner outages and ambiguous verdicts fail closed.
      await transaction(pool, async client => {
        const locked = await client.query("SELECT status FROM studio_assets WHERE id = $1 AND project_id = $2 AND owner_id = $3 FOR UPDATE", [assetId, projectId, ownerId]);
        if (!locked.rows[0]) throw fail("Asset not found.", 404);
        if (locked.rows[0].status === "available") return;
        if (!["pending", "quarantined"].includes(locked.rows[0].status)) throw fail("This asset cannot be completed.", 409);
        await client.query("UPDATE studio_assets SET status = 'quarantined', updated_at = now() WHERE id = $1 AND project_id = $2 AND owner_id = $3", [assetId, projectId, ownerId]);
      });

      let verdict;
      try {
        verdict = await scanner.scanObject({ objectKey: asset.object_key, contentType: asset.content_type, byteSize: Number(asset.byte_size), sha256: head.sha256 || asset.sha256 || null });
      } catch {
        throw fail("Security scanning is temporarily unavailable. The asset remains quarantined.", 503);
      }
      if (!verdict || verdict.clean !== true) throw fail("The asset did not pass security scanning and remains quarantined.", 422);

      return transaction(pool, async client => {
        const locked = await client.query("SELECT status FROM studio_assets WHERE id = $1 AND project_id = $2 AND owner_id = $3 FOR UPDATE", [assetId, projectId, ownerId]);
        if (!locked.rows[0]) throw fail("Asset not found.", 404);
        if (locked.rows[0].status === "available") return { assetId, status: "available" };
        if (locked.rows[0].status !== "quarantined") throw fail("This asset cannot be promoted.", 409);
        await client.query("UPDATE studio_assets SET status = 'available', sha256 = COALESCE(sha256, $4), updated_at = now() WHERE id = $1 AND project_id = $2 AND owner_id = $3", [assetId, projectId, ownerId, head.sha256 || null]);
        const current = await client.query("SELECT head_revision FROM studio_projects WHERE id = $1 AND owner_id = $2 AND archived_at IS NULL FOR UPDATE", [projectId, ownerId]);
        if (!current.rows[0]) throw fail("Project not found.", 404);
        const revision = Math.max(1, Number(current.rows[0].head_revision));
        await client.query("INSERT INTO studio_sync_events (owner_id, project_id, revision, event_type) VALUES ($1,$2,$3,'asset_added')", [ownerId, projectId, revision]);
        return { assetId, status: "available" };
      });
    },

    async createDownloadUrl({ ownerId, projectId, assetId }) {
      if (!validId(ownerId) || !validId(projectId) || !validId(assetId)) throw fail("Valid account, project and asset IDs are required.", 400);
      const found = await pool.query("SELECT object_key, original_name, content_type FROM studio_assets WHERE id = $1 AND project_id = $2 AND owner_id = $3 AND status = 'available'", [assetId, projectId, ownerId]);
      const asset = found.rows[0];
      if (!asset) throw fail("Asset not found.", 404);
      const signed = await storage.signDownload({ objectKey: asset.object_key, expiresInSeconds: downloadTtlSeconds, responseContentType: asset.content_type, responseContentDisposition: "attachment; filename*=UTF-8''" + encodeURIComponent(asset.original_name) });
      const downloadUrl = validUrl(signed?.url);
      if (!downloadUrl) throw fail("Private storage did not return a secure download URL.", 502);
      return { downloadUrl, expiresInSeconds: downloadTtlSeconds };
    },

    async deleteAsset({ ownerId, projectId, assetId }) {
      if (!validId(ownerId) || !validId(projectId) || !validId(assetId)) throw fail("Valid account, project and asset IDs are required.", 400);
      const claimed = await pool.query("UPDATE studio_assets SET status = 'deleting', updated_at = now() WHERE id = $1 AND project_id = $2 AND owner_id = $3 AND status IN ('pending','quarantined','available','deleting') RETURNING object_key", [assetId, projectId, ownerId]);
      if (!claimed.rows[0]) {
        const existing = await pool.query("SELECT status FROM studio_assets WHERE id = $1 AND project_id = $2 AND owner_id = $3", [assetId, projectId, ownerId]);
        if (!existing.rows[0]) throw fail("Asset not found.", 404);
        if (existing.rows[0].status === "deleted") return { assetId, status: "deleted" };
        throw fail("This asset is already being processed.", 409);
      }
      await storage.deleteObject({ objectKey: claimed.rows[0].object_key });
      await transaction(pool, async client => {
        const locked = await client.query("SELECT status FROM studio_assets WHERE id = $1 AND project_id = $2 AND owner_id = $3 FOR UPDATE", [assetId, projectId, ownerId]);
        if (!locked.rows[0]) throw fail("Asset not found.", 404);
        if (locked.rows[0].status === "deleted") return;
        if (locked.rows[0].status !== "deleting") throw fail("Asset deletion state changed. Retry safely.", 409);
        await client.query("UPDATE studio_assets SET status = 'deleted', updated_at = now() WHERE id = $1 AND project_id = $2 AND owner_id = $3", [assetId, projectId, ownerId]);
        const current = await client.query("SELECT head_revision FROM studio_projects WHERE id = $1 AND owner_id = $2 FOR UPDATE", [projectId, ownerId]);
        if (!current.rows[0]) throw fail("Project not found.", 404);
        const revision = Math.max(1, Number(current.rows[0].head_revision));
        await client.query("INSERT INTO studio_sync_events (owner_id, project_id, revision, event_type) VALUES ($1,$2,$3,'asset_removed')", [ownerId, projectId, revision]);
      });
      return { assetId, status: "deleted" };
    }
  };
}
