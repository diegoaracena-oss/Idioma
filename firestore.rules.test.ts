/**
 * Dirty Dozen Security Test Matrix for Voz & Acento Firestore Rules.
 * Each test case asserts expected PERMISSION_DENIED behavior against DRAFT_firestore.rules / firestore.rules.
 */

export interface SecurityVector {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_VECTORS: SecurityVector[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Profile Write',
    path: '/users/userA',
    operation: 'create',
    auth: null,
    payload: { userId: 'userA', displayName: 'Anon' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Unverified Email Spoof',
    path: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    payload: { userId: 'userA', displayName: 'Spoof' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Cross-User Profile Hijack',
    path: '/users/userA',
    operation: 'get',
    auth: { uid: 'userB', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow Ghost Field Injection',
    path: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { userId: 'userA', displayName: 'Learner', isAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Owner ID Spoofing in Subcollection',
    path: '/users/userA/lessonProgress/it_day_1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { lessonId: 'it_day_1', userId: 'userB', language: 'it', dayNumber: 1 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'ID Poisoning with Invalid Path Chars',
    path: '/users/userA/vocabProgress/bad..id',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { wordId: 'bad..id', userId: 'userA' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Client Timestamp Forgery',
    path: '/users/userA/accentAttempts/att_1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { attemptId: 'att_1', userId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Immutable CreatedAt Mutation',
    path: '/users/userA',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { createdAt: 'request.time' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Terminal State Regression on Completed Lesson',
    path: '/users/userA/lessonProgress/it_day_1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { status: 'in_progress' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Out-of-Bounds Score Poisoning',
    path: '/users/userA/accentAttempts/att_2',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { attemptId: 'att_2', userId: 'userA', overallScore: 999 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Unbounded Array Exhaustion in CustomLesson',
    path: '/users/userA/customLessons/cl_1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { lessonId: 'cl_1', userId: 'userA', items: new Array(20).fill({ phrase: 'test' }) },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Blanket Root Collection List Scraping',
    path: '/users',
    operation: 'list',
    auth: { uid: 'userA', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
];
