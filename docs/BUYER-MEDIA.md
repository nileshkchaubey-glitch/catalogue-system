# Buyer image delivery

## Current behaviour

The owner chooses whether a new catalogue includes photos. The app reads only the selected Ready sizes' approved JPEG references through the existing owner photo endpoint. It checks the SHA-256 digest and produces bounded thumbnails. Buyer snapshots contain sanitized thumbnails and a per-size image index. The private object path stays in the workspace. Product cards use the same eligible size and photo selection and render a new image locally from the verified source.

The buyer can enlarge the exact selected thumbnail. The existing share-open RPC checks link expiry, revocation and applicable customer consent before delivery. A buyer can retain already delivered thumbnails, screenshots and exports.

## Higher-resolution delivery evaluation

Keep protected originals and the existing staged upload flow. To offer a larger image on demand, use an explicit owner option when preparing future snapshots. Record the approved media selection alongside each new snapshot. A larger-image request would contain the bearer token and a snapshot-local image index. The Worker would resolve that index from trusted snapshot metadata, check expiry, revocation and customer consent again, and check that the same owner and variant still approve the exact hash for buyer use. A stale, replaced, unapproved or unreachable source would return unavailable. Private bucket paths and reusable signed URLs would stay server-side. Responses would be non-cacheable and capped for decoding and transfer size.

The existing RPC exposes the buyer payload and does not supply a server-only image grant with owner and variant identity. Adding one requires a separate design and database review. Keep the existing bounded thumbnails until that capability can be tested. Test valid links, revoked links, expired links, consent change, replacement, AI reclassification, wrong owner and index, cache behaviour and older snapshots before enabling it.
