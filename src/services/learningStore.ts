import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AccentAttemptRecord,
  DailyLesson,
  LessonProgressRecord,
  MasteryStatus,
  TargetLanguage,
  UserProfileRecord,
  VocabProgressRecord,
} from '../types/learning';

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || 'item_1';
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function ensureUserProfile(
  user: User,
  defaultLanguage: TargetLanguage
): Promise<UserProfileRecord> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        userId: String(data.userId || uid),
        displayName: String(data.displayName || user.displayName || 'Estudiante'),
        activeLanguage: data.activeLanguage === 'en' ? 'en' : 'it',
        dailyGoalMinutes: Number(data.dailyGoalMinutes || 15),
        streakDays: Number(data.streakDays || 0),
        lastPracticeDate: String(data.lastPracticeDate || todayIsoDate()),
        totalXp: Number(data.totalXp || 0),
      };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Estudiante').slice(0, 100);
    const today = todayIsoDate();
    const initial: UserProfileRecord = {
      userId: uid,
      displayName,
      activeLanguage: defaultLanguage,
      dailyGoalMinutes: 15,
      streakDays: 1,
      lastPracticeDate: today,
      totalXp: 0,
    };

    await setDoc(ref, {
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initial;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadLearnerData(uid: string): Promise<{
  lessons: Record<string, LessonProgressRecord>;
  vocab: Record<string, VocabProgressRecord>;
  attempts: AccentAttemptRecord[];
  customLessons: DailyLesson[];
}> {
  const cleanUid = sanitizeId(uid);
  const lessons: Record<string, LessonProgressRecord> = {};
  const vocab: Record<string, VocabProgressRecord> = {};
  const attempts: AccentAttemptRecord[] = [];
  const customLessons: DailyLesson[] = [];

  try {
    const lessonQ = query(
      collection(db, 'users', cleanUid, 'lessonProgress'),
      where('userId', '==', cleanUid),
      limit(50)
    );
    const lessonSnap = await getDocs(lessonQ);
    lessonSnap.forEach((d) => {
      const v = d.data();
      lessons[d.id] = {
        lessonId: d.id,
        language: v.language === 'en' ? 'en' : 'it',
        dayNumber: Number(v.dayNumber || 1),
        status: v.status === 'completed' ? 'completed' : 'in_progress',
        bestScore: Number(v.bestScore || 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${cleanUid}/lessonProgress`);
  }

  try {
    const vocabQ = query(
      collection(db, 'users', cleanUid, 'vocabProgress'),
      where('userId', '==', cleanUid),
      limit(100)
    );
    const vocabSnap = await getDocs(vocabQ);
    vocabSnap.forEach((d) => {
      const v = d.data();
      const mastery: MasteryStatus =
        v.mastery === 'mastered' || v.mastery === 'practicing' ? v.mastery : 'new';
      vocab[d.id] = {
        wordId: d.id,
        language: v.language === 'en' ? 'en' : 'it',
        word: String(v.word || ''),
        translation: String(v.translation || ''),
        ipa: String(v.ipa || ''),
        category: String(v.category || 'General'),
        mastery,
        practiceCount: Number(v.practiceCount || 0),
        lastScore: Number(v.lastScore || 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${cleanUid}/vocabProgress`);
  }

  try {
    const attQ = query(
      collection(db, 'users', cleanUid, 'accentAttempts'),
      where('userId', '==', cleanUid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const attSnap = await getDocs(attQ);
    attSnap.forEach((d) => {
      const v = d.data();
      const createdAtMs =
        typeof v.createdAt?.toMillis === 'function' ? v.createdAt.toMillis() : Date.now();
      attempts.push({
        attemptId: d.id,
        language: v.language === 'en' ? 'en' : 'it',
        targetText: String(v.targetText || ''),
        transcript: String(v.transcript || ''),
        overallScore: Number(v.overallScore || 0),
        fluencyScore: Number(v.fluencyScore || 0),
        intonationScore: Number(v.intonationScore || 0),
        tipSummary: String(v.tipSummary || ''),
        createdAtMs,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${cleanUid}/accentAttempts`);
  }

  try {
    const customQ = query(
      collection(db, 'users', cleanUid, 'customLessons'),
      where('userId', '==', cleanUid),
      orderBy('createdAt', 'desc'),
      limit(12)
    );
    const customSnap = await getDocs(customQ);
    customSnap.docs.forEach((d, idx) => {
      const v = d.data();
      const items = Array.isArray(v.items) ? v.items : [];
      customLessons.push({
        id: d.id,
        language: v.language === 'en' ? 'en' : 'it',
        dayNumber: 10 + idx + 1,
        cefrLevel: v.cefrLevel || 'A2',
        title: String(v.title || 'Lección personalizada'),
        subtitle: `Generada con IA · ${String(v.focusPhoneme || '')}`,
        focusPhoneme: String(v.focusPhoneme || ''),
        culturalNote: 'Lección personalizada generada según tus intereses.',
        estimatedMinutes: 10,
        isCustom: true,
        items: items.map((it: Record<string, unknown>, i: number) => ({
          id: `${d.id}_it_${i}`,
          phrase: String(it.phrase || ''),
          ipa: String(it.ipa || ''),
          translation: String(it.translation || ''),
          pronunciationTip: String(it.pronunciationTip || ''),
          exampleContext: String(it.exampleContext || ''),
        })),
        quiz: [],
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${cleanUid}/customLessons`);
  }

  return { lessons, vocab, attempts, customLessons };
}

export async function updateProfilePreferences(
  uid: string,
  updates: { activeLanguage?: TargetLanguage; dailyGoalMinutes?: number }
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}`;
  try {
    await updateDoc(doc(db, 'users', cleanUid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordPracticeXpAndStreak(
  uid: string,
  profile: UserProfileRecord,
  xpDelta: number
): Promise<UserProfileRecord> {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}`;
  const today = todayIsoDate();
  let nextStreak = profile.streakDays;
  if (profile.lastPracticeDate === yesterdayIsoDate()) {
    nextStreak = profile.streakDays + 1;
  } else if (profile.lastPracticeDate !== today) {
    nextStreak = 1;
  }

  const nextProfile: UserProfileRecord = {
    ...profile,
    streakDays: Math.min(10000, Math.max(1, nextStreak)),
    lastPracticeDate: today,
    totalXp: Math.min(10000000, profile.totalXp + Math.max(0, Math.round(xpDelta))),
  };

  try {
    await updateDoc(doc(db, 'users', cleanUid), {
      streakDays: nextProfile.streakDays,
      lastPracticeDate: nextProfile.lastPracticeDate,
      totalXp: nextProfile.totalXp,
      updatedAt: serverTimestamp(),
    });
    return nextProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveLessonProgressDoc(
  uid: string,
  existing: LessonProgressRecord | undefined,
  next: LessonProgressRecord
): Promise<LessonProgressRecord> {
  const cleanUid = sanitizeId(uid);
  const lessonId = sanitizeId(next.lessonId);
  const path = `users/${cleanUid}/lessonProgress/${lessonId}`;
  const ref = doc(db, 'users', cleanUid, 'lessonProgress', lessonId);

  const mergedScore = Math.max(existing?.bestScore ?? 0, Math.min(100, Math.round(next.bestScore)));
  const mergedStatus =
    existing?.status === 'completed' || next.status === 'completed' ? 'completed' : 'in_progress';

  try {
    if (!existing) {
      await setDoc(ref, {
        lessonId,
        userId: cleanUid,
        language: next.language,
        dayNumber: Math.max(1, Math.min(365, next.dayNumber)),
        status: mergedStatus,
        bestScore: mergedScore,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        status: mergedStatus,
        bestScore: mergedScore,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ...next,
      lessonId,
      status: mergedStatus,
      bestScore: mergedScore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveVocabProgressDoc(
  uid: string,
  existing: VocabProgressRecord | undefined,
  next: VocabProgressRecord
): Promise<VocabProgressRecord> {
  const cleanUid = sanitizeId(uid);
  const wordId = sanitizeId(next.wordId);
  const path = `users/${cleanUid}/vocabProgress/${wordId}`;
  const ref = doc(db, 'users', cleanUid, 'vocabProgress', wordId);

  const payload = {
    wordId,
    userId: cleanUid,
    language: next.language,
    word: next.word.slice(0, 120),
    translation: next.translation.slice(0, 160),
    ipa: next.ipa.slice(0, 120),
    category: next.category.slice(0, 60),
    mastery: next.mastery,
    practiceCount: Math.max(0, Math.min(100000, Math.round(next.practiceCount))),
    lastScore: Math.max(0, Math.min(100, Math.round(next.lastScore))),
  };

  try {
    if (!existing) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        mastery: payload.mastery,
        practiceCount: payload.practiceCount,
        lastScore: payload.lastScore,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      wordId: payload.wordId,
      language: payload.language,
      word: payload.word,
      translation: payload.translation,
      ipa: payload.ipa,
      category: payload.category,
      mastery: payload.mastery,
      practiceCount: payload.practiceCount,
      lastScore: payload.lastScore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAccentAttemptDoc(
  uid: string,
  attempt: Omit<AccentAttemptRecord, 'attemptId' | 'createdAtMs'>
): Promise<AccentAttemptRecord> {
  const cleanUid = sanitizeId(uid);
  const attemptId = sanitizeId(`att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `users/${cleanUid}/accentAttempts/${attemptId}`;
  const ref = doc(db, 'users', cleanUid, 'accentAttempts', attemptId);

  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

  try {
    await setDoc(ref, {
      attemptId,
      userId: cleanUid,
      language: attempt.language,
      targetText: attempt.targetText.slice(0, 300),
      transcript: attempt.transcript.slice(0, 300),
      overallScore: clamp(attempt.overallScore),
      fluencyScore: clamp(attempt.fluencyScore),
      intonationScore: clamp(attempt.intonationScore),
      tipSummary: (attempt.tipSummary || 'Evaluación completada.').slice(0, 600),
      createdAt: serverTimestamp(),
    });
    return {
      attemptId,
      language: attempt.language,
      targetText: attempt.targetText.slice(0, 300),
      transcript: attempt.transcript.slice(0, 300),
      overallScore: clamp(attempt.overallScore),
      fluencyScore: clamp(attempt.fluencyScore),
      intonationScore: clamp(attempt.intonationScore),
      tipSummary: (attempt.tipSummary || 'Evaluación completada.').slice(0, 600),
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCustomLessonDoc(
  uid: string,
  lesson: DailyLesson
): Promise<DailyLesson> {
  const cleanUid = sanitizeId(uid);
  const lessonId = sanitizeId(lesson.id);
  const path = `users/${cleanUid}/customLessons/${lessonId}`;
  const ref = doc(db, 'users', cleanUid, 'customLessons', lessonId);

  const trimmedItems = lesson.items.slice(0, 6).map((it) => ({
    phrase: it.phrase.slice(0, 200),
    ipa: it.ipa.slice(0, 120),
    translation: it.translation.slice(0, 200),
    pronunciationTip: it.pronunciationTip.slice(0, 250),
    exampleContext: it.exampleContext.slice(0, 150),
  }));

  try {
    await setDoc(ref, {
      lessonId,
      userId: cleanUid,
      language: lesson.language,
      title: lesson.title.slice(0, 120),
      focusPhoneme: (lesson.focusPhoneme || 'Práctica integral').slice(0, 120),
      cefrLevel: lesson.cefrLevel,
      items: trimmedItems,
      createdAt: serverTimestamp(),
    });
    return { ...lesson, id: lessonId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
