export type TargetLanguage = 'it' | 'en';
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2';
export type MasteryStatus = 'new' | 'practicing' | 'mastered';
export type LessonStatus = 'in_progress' | 'completed';

export interface LessonPhraseItem {
  id: string;
  phrase: string;
  ipa: string;
  translation: string;
  pronunciationTip: string;
  exampleContext: string;
}

export interface LessonQuizQuestion {
  id: string;
  promptEs: string;
  audioPhrase: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface DailyLesson {
  id: string;
  language: TargetLanguage;
  dayNumber: number;
  cefrLevel: CefrLevel;
  title: string;
  subtitle: string;
  focusPhoneme: string;
  culturalNote: string;
  coverImage?: string;
  estimatedMinutes: number;
  items: LessonPhraseItem[];
  quiz: LessonQuizQuestion[];
  isCustom?: boolean;
}

export interface VocabCard {
  id: string;
  language: TargetLanguage;
  word: string;
  ipa: string;
  translation: string;
  category: string;
  example: string;
  exampleTranslation: string;
  pronunciationTip: string;
}

export interface WordBreakdownItem {
  word: string;
  status: 'correct' | 'needs_work' | 'missed';
  phoneticNote: string;
}

export interface AccentEvaluationResult {
  transcript: string;
  overallScore: number;
  pronunciationScore: number;
  fluencyScore: number;
  intonationScore: number;
  tipSummary: string;
  wordBreakdown: WordBreakdownItem[];
  articulatoryTips: string[];
  practiceDrill: string;
}

export interface UserProfileRecord {
  userId: string;
  displayName: string;
  activeLanguage: TargetLanguage;
  dailyGoalMinutes: number;
  streakDays: number;
  lastPracticeDate: string;
  totalXp: number;
}

export interface LessonProgressRecord {
  lessonId: string;
  language: TargetLanguage;
  dayNumber: number;
  status: LessonStatus;
  bestScore: number;
}

export interface VocabProgressRecord {
  wordId: string;
  language: TargetLanguage;
  word: string;
  translation: string;
  ipa: string;
  category: string;
  mastery: MasteryStatus;
  practiceCount: number;
  lastScore: number;
}

export interface AccentAttemptRecord {
  attemptId: string;
  language: TargetLanguage;
  targetText: string;
  transcript: string;
  overallScore: number;
  fluencyScore: number;
  intonationScore: number;
  tipSummary: string;
  createdAtMs: number;
}
