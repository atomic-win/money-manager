---
name: firestore-data
description: Model and update Firestore documents, embedded records, and audit timestamps safely.
---

# Firestore data

1. Distinguish document paths, subcollections, map fields, and array fields before changing a schema. Keep ownership derived from authenticated identity.
2. Use field paths or merge writes to preserve sibling data. When existence matters, check the logical record inside a transaction; document existence alone does not prove a nested record exists.
3. Compare supplied values inside the transaction and skip writes when nothing changes. Initialize audit timestamps together, preserve creation time, and refresh update time only with actual changes; reads and no-op updates must not modify metadata.
4. Prefer server timestamp transforms where supported. Firestore does not allow them inside array elements; use trusted backend timestamps for timestamped array records.
5. Test nested persistence, missing records, concurrent writes, unchanged siblings, and timestamp behavior against an emulator. Migrate legacy data only when explicitly agreed.
6. For subcollections, use direct document reads and indexed queries. Coordinate cross-document invariants transactionally, including concurrent inserts into empty collections. Delete test-owned child documents explicitly; deleting a parent does not remove its subcollections.
