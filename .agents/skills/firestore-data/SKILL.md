---
name: firestore-data
description: Model and test Firestore documents, subcollections, transactional updates, and exact-value storage.
---

# Firestore data

1. Distinguish document paths, subcollections, map fields, and array fields before changing a schema. Keep ownership derived from authenticated identity.
2. Use field paths or merge writes to preserve sibling data. When existence matters, check the logical record inside a transaction; document existence alone does not prove a nested record exists.
3. Compare supplied values inside the transaction and skip writes when nothing changes. Initialize audit timestamps together, preserve creation time, and refresh update time only with actual changes; reads and no-op updates must not modify metadata.
4. Prefer server timestamp transforms where supported. Firestore does not allow them inside array elements; use trusted backend timestamps for timestamped array records.
5. Test nested persistence, missing records, concurrent writes, unchanged siblings, and timestamp behavior against an emulator. Migrate legacy data only when explicitly agreed.
6. Prefer direct document reads by ID and indexed queries for filters. Check uniqueness and write within the same transaction. Test competing inserts into empty collections and conflicting updates to different documents. Add a coordination document only when the invariant requires it.
7. For exact decimals stored as strings, normalize equivalent values before writes and equality queries. Avoid floating-point conversion. Verify numeric and lexicographic ordering agree before relying on string indexes for sorting.
8. Firestore truncates indexed field values beyond 1,500 bytes. Bound indexed values or compare full values without relying on a truncated index. Test distinct values with identical long prefixes.
9. Delete test-owned subcollection documents explicitly; deleting a parent does not delete its descendants.
