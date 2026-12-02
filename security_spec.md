# Security Specification — Ular Tangga Matematika Kelas 8

## 1. Data Invariants
1. Every document in `/rooms/{roomCode}` represents a single 1–10 device multiplayer match identified by an uppercase alphanumeric `roomCode` matching `^[A-Z0-9]{4,12}$` (and valid ID charset `^[a-zA-Z0-9_\-]+$`).
2. `hostUid` must match the authenticated user's `request.auth.uid` on `create`, and `createdAt` / `updatedAt` must strictly equal `request.time`.
3. `code` and `createdAt` are immutable across every update; `updatedAt` must strictly equal `request.time`.
4. `playerUids` and `players` are strictly bounded to `1..10` entries; `chatMessages` is strictly bounded to `<= 30` entries, with each new message's `senderUid == request.auth.uid` and `text` trimmed to `1..220` characters.
5. Collection listing (`allow list`) on `/rooms` is restricted to `isSignedIn() && resource.data.phase == 'PLAYING'` so unauthorized or unfiltered queries (such as scraping `LOBBY` or `GAME_OVER` rooms) are rejected; direct `get` requires authentication and a valid room code.
6. Once `phase` reaches `'GAME_OVER'`, standard gameplay mutations (dice rolls, quiz submissions, turn skips) are blocked by terminal state locking; only room chat (`chatMessages`) by existing members or Host reset back to `'LOBBY'` is permitted.
7. All write operations require verified Google Auth (`request.auth != null && request.auth.token.email_verified == true`).

## 2. The "Dirty Dozen" Payloads (Adversarial Test Cases)
1. **Unauthenticated Create**: Anonymous/null auth tries to create `/rooms/ABC123`. Expected: `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create or update `/rooms/ABC123`. Expected: `PERMISSION_DENIED`.
3. **Host Spoofing on Create**: User A tries to create `/rooms/ABC123` with `hostUid: "userB"`. Expected: `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: Room member sends an update with an unknown field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
5. **Immutable Field Tampering**: Room member tries to overwrite `createdAt` or `code` during an update. Expected: `PERMISSION_DENIED`.
6. **Client-Spoofed Timestamp**: Client submits `updatedAt` with a fixed client timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
7. **Non-Member Chat Injection**: User C (not in `playerUids`) tries to append a message to `chatMessages` in `/rooms/ABC123`. Expected: `PERMISSION_DENIED`.
8. **Chat Sender Spoofing**: Room member A tries to append a chat message with `senderUid: "userB"`. Expected: `PERMISSION_DENIED`.
9. **Chat Resource Exhaustion / Oversized Payload**: Room member tries to send a `chatMessages` text longer than 220 characters or exceed 30 entries. Expected: `PERMISSION_DENIED`.
10. **Non-Host Settings / Start Hijack**: Non-host player tries to modify `topic`/`difficulty` or start the game (`phase: 'PLAYING'`). Expected: `PERMISSION_DENIED`.
11. **Terminal State Bypass (`GAME_OVER` Roll)**: Player attempts to modify `players`/`lastMove`/`winnerId` while `existing().phase == 'GAME_OVER'`. Expected: `PERMISSION_DENIED`.
12. **Unfiltered / Unauthenticated Collection Enumeration (`list`)**: Unauthenticated user or authenticated user querying `/rooms` without `phase == 'PLAYING'` (e.g., trying to scrape `LOBBY` rooms). Expected: `PERMISSION_DENIED`.
