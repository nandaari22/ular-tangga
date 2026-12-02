/**
 * Security Rules Verification Spec (Dirty Dozen Adversarial Suite)
 * Mirrors the 12 payloads defined in security_spec.md against /rooms/{roomCode}.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'delete' | 'list';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Room Create',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Null auth attempting to create /rooms/ABC123 must be rejected.',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'User with email_verified=false attempting any write must be rejected.',
  },
  {
    id: 3,
    name: 'Host UID Spoofing on Create',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Creating a room with hostUid != request.auth.uid must be rejected.',
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Adding unwhitelisted key isAdmin=true on update must fail affectedKeys().hasOnly.',
  },
  {
    id: 5,
    name: 'Immutable createdAt/code Mutation',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Changing createdAt or code after creation must be rejected.',
  },
  {
    id: 6,
    name: 'Forged Client updatedAt Timestamp',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Supplying non-request.time timestamp for updatedAt must be rejected.',
  },
  {
    id: 7,
    name: 'Non-Member Chat Injection',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'User outside existing().playerUids updating chatMessages must be rejected.',
  },
  {
    id: 8,
    name: 'Chat Sender UID Spoofing',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Member appending chat message with senderUid != request.auth.uid must be rejected.',
  },
  {
    id: 9,
    name: 'Chat Text Length / Array Size Overflow',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Chat message > 220 chars or chatMessages.size() > 30 must be rejected.',
  },
  {
    id: 10,
    name: 'Non-Host Settings / Start Hijack',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Non-host changing topic/difficulty or starting game must be rejected.',
  },
  {
    id: 11,
    name: 'Terminal State Gameplay Bypass',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Mutating dice/moves when existing().phase == GAME_OVER must be rejected.',
  },
  {
    id: 12,
    name: 'Unfiltered or Unauthenticated Collection Query',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Listing /rooms without auth or without phase == PLAYING filter must return PERMISSION_DENIED.',
  },
];
