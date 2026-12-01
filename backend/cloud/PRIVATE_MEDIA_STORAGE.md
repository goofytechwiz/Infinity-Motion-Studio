# Private media storage adapter

`storage/private-asset-store.mjs` defines a provider-neutral server-side boundary for private project media. It does not implement a storage vendor or connect to a bucket.

## Security and lifecycle

1. The API authenticates the user and passes its internal owner ID; clients never choose an owner ID.
2. Upload initiation checks the project belongs to that owner, validates media type, MIME type and size (1 byte–250 MB), creates an opaque owner/project-scoped object key, and records a pending asset.
3. The storage adapter returns a short-lived HTTPS upload URL (maximum five minutes). The object bucket must remain private; do not enable public ACLs or public listing.
4. Completion checks actual stored size, content type and optional SHA-256 against the pending record. A mismatch stays pending and is not downloadable.
5. Only available assets receive short-lived HTTPS download URLs (two minutes). Deletion first moves metadata into a non-downloadable deleting state, then removes the object and marks metadata deleted. If object deletion fails, retry the idempotent delete operation; the asset stays unavailable.
6. The adapter never returns raw object keys as public URLs. It requires a storage implementation with signUpload, signDownload, headObject and deleteObject methods.

The MIME allowlist is intentionally narrow. Extend it only with a deliberate security review. Antivirus/content scanning and quarantine promotion remain deployment-specific work before public launch; do not treat MIME/checksum validation as malware scanning.

## Required deployment work

Choose and configure a private object-storage provider, implement its adapter, enforce signed upload content-length and content-type constraints at the provider, apply reviewed SQL migrations, add malware scanning/quarantine, add API routes with verified authentication and per-user rate limits, and test with real private buckets. None of these services is provisioned or connected by this module.
