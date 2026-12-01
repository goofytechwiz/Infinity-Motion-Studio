# Private media storage adapter

`storage/private-asset-store.mjs` defines a provider-neutral server-side boundary for private project media. It does not implement a storage vendor or connect to a bucket.

## Security and lifecycle

1. The API authenticates the user and passes its internal owner ID; clients never choose an owner ID.
2. Upload initiation checks the project belongs to that owner, validates media type, MIME type and size (1 byte–250 MB), creates an opaque owner/project-scoped object key, and records a pending asset.
3. The storage adapter returns a short-lived HTTPS upload URL (maximum five minutes). The object bucket must remain private; do not enable public ACLs or public listing.
4. Completion checks actual stored size, content type and optional SHA-256 against the pending record. A mismatch stays pending and is not downloadable.
5. A verified object moves into quarantine before the injected malware scanner inspects it. Only an explicit clean verdict promotes it to available. A malicious, missing or ambiguous verdict stays quarantined; a scanner outage returns a retryable service error while the object remains unavailable.
6. Only available assets receive short-lived HTTPS download URLs (two minutes). Deletion first moves metadata into a non-downloadable deleting state, then removes the object and marks metadata deleted. If object deletion fails, retry the idempotent delete operation; the asset stays unavailable.
7. The adapter never returns raw object keys as public URLs. Successful additions and removals append owner-scoped `asset_added` / `asset_removed` events to the ordered sync feed in the same transaction as the availability/deletion metadata transition. It requires a storage implementation with signUpload, signDownload, headObject and deleteObject methods.

The MIME allowlist is intentionally narrow. Extend it only with a deliberate security review. The asset store now requires an injected `scanner.scanObject()` adapter and fails closed if one is absent. The actual scanner service, signature updates, archive/decompression limits, false-positive review and operational quarantine workflow remain deployment-specific work; do not treat the interface or MIME/checksum validation as proof that a real scanner is operating.

## Required deployment work

Choose and configure a private object-storage provider, implement its adapter and the malware-scanner adapter, enforce signed upload content-length and content-type constraints at the provider, apply reviewed SQL migrations, add API routes with verified authentication and durable per-user rate limits, and test with real private buckets and scanner integration. None of these services is provisioned or connected by this module.

## HTTP route boundary

`routes/private-assets.mjs` supplies a route handler factory with these intended endpoints:

- `POST /v1/projects/:projectId/assets` — begin a private upload.
- `POST /v1/projects/:projectId/assets/:assetId/complete` — verify and promote a completed upload.
- `POST /v1/projects/:projectId/assets/:assetId/download` — issue a short-lived private download URL.
- `DELETE /v1/projects/:projectId/assets/:assetId` — remove an asset.

Every request passes through the injected verified authenticator. The owner ID is taken only from that authenticated result; owner IDs, object keys and arbitrary fields are not accepted from request JSON. The factory also requires an injected per-account rate-limit guard and caps JSON bodies at 8 KiB. Its tests use fake authentication and storage and do not establish production integration.

The route factory is deliberately not mounted in `server.mjs`. Mounting it is gated on a real signature-verifying identity-provider adapter, a live database, a private storage implementation, durable rate limits, malware scanning/quarantine and end-to-end integration tests. The existing shared development token is not a substitute for user authentication.


The scanner is a required dependency of `createPrivateAssetStore(pool, storage, scanner)`. It must inspect the exact private object key and return `{ clean: true }` only after a complete successful scan. Any thrown error or non-clean/unknown verdict leaves the asset quarantined. Scanner adapters must not silently treat timeouts, unsupported formats or partial scans as clean.
