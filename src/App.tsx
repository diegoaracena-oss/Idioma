import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { AccentCoachPanel } from './components/AccentCoachPanel';
import { DailyLessonsView } from './components/DailyLessonsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ProgressView } from './components/ProgressView';
import { VocabTrainerView } from './components/VocabTrainerView';
import { DAILY_LESSONS, INITIAL_VOCABULARY } from './data/curriculum';
import { useAudioStudio } from './hooks/useAudioStudio';
import { auth, googleProvider } from './lib/firebase';
import {
  ensureUserProfile,
  loadLearnerData,
  recordPracticeXpAndStreak,
  saveAccentAttemptDoc,
  saveCustomLessonDoc,
  saveLessonProgressDoc,
  saveVocabProgressDoc,
  updateProfilePreferences,
} from './services/learningStore';
import type {
  AccentAttemptRecord,
  AccentEvaluationResult,
  DailyLesson,
  LessonProgressRecord,
  MasteryStatus,
  TargetLanguage,
  UserProfileRecord,
  VocabCard,
  VocabProgressRecord,
} from './types/learning';

type ActiveTab = 'lessons' | 'accent' | 'vocab' | 'progress';

const SAMPLE_LAB_PHRASES: Record<TargetLanguage, { phrase: string; ipa: string }> = {
  it: {
    phrase: 'Vorrei un caffè macchiato e un biglietto per Firenze.',
    ipa: '/vorˈrɛi uŋ kafˈfɛ makˈkjato e um biʎˈʎetto per fiˈrɛntse/',
  },
  en: {
    phrase: 'I think this thorough explanation really helps my rhythm.',
    ipa: '/aɪ θɪŋk ðɪs ˈθɜːrəʊ ˌɛkspləˈneɪʃən ˈrɪəli hɛlps maɪ ˈrɪðəm/',
  },
};

function VozYAcentoApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('lessons');
  const [language, setLanguage] = useState<TargetLanguage>('it');

  // Auth & Firestore state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [lessonProgress, setLessonProgress] = useState<Record<string, LessonProgressRecord>>({});
  const [vocabProgress, setVocabProgress] = useState<Record<string, VocabProgressRecord>>({});
  const [accentAttempts, setAccentAttempts] = useState<AccentAttemptRecord[]>([]);
  const [lessons, setLessons] = useState<DailyLesson[]>(DAILY_LESSONS);
  const [vocabCards, setVocabCards] = useState<VocabCard[]>(INITIAL_VOCABULARY);

  // Standalone Accent Lab phrase
  const [labPhrase, setLabPhrase] = useState<string>(SAMPLE_LAB_PHRASES.it.phrase);
  const [toast, setToast] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const audioStudio = useAudioStudio();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const prof = await ensureUserProfile(nextUser, language);
          setProfile(prof);
          setLanguage(prof.activeLanguage);
          setLabPhrase(SAMPLE_LAB_PHRASES[prof.activeLanguage].phrase);
          const loaded = await loadLearnerData(nextUser.uid);
          setLessonProgress(loaded.lessons);
          setVocabProgress(loaded.vocab);
          setAccentAttempts(loaded.attempts);
          if (loaded.customLessons.length > 0) {
            setLessons([...DAILY_LESSONS, ...loaded.customLessons]);
          } else {
            setLessons(DAILY_LESSONS);
          }
        } catch (err) {
          console.error('Error loading user data:', err);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const handleLanguageChange = async (nextLang: TargetLanguage) => {
    setLanguage(nextLang);
    setLabPhrase(SAMPLE_LAB_PHRASES[nextLang].phrase);
    if (user && profile) {
      setProfile({ ...profile, activeLanguage: nextLang });
      await updateProfilePreferences(user.uid, { activeLanguage: nextLang });
    }
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      showNotice('Cuenta conectada. Tu progreso se guarda automáticamente.');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setLessonProgress({});
    setVocabProgress({});
    setAccentAttempts([]);
    setLessons(DAILY_LESSONS);
    showNotice('Sesión cerrada.');
  };

  const handleCompleteLesson = async (lesson: DailyLesson, quizScore: number) => {
    const nextRecord: LessonProgressRecord = {
      lessonId: lesson.id,
      language: lesson.language,
      dayNumber: lesson.dayNumber,
      status: 'completed',
      bestScore: quizScore,
    };

    if (user && profile) {
      const saved = await saveLessonProgressDoc(
        user.uid,
        lessonProgress[lesson.id],
        nextRecord
      );
      setLessonProgress((prev) => ({ ...prev, [saved.lessonId]: saved }));
      const updatedProfile = await recordPracticeXpAndStreak(user.uid, profile, 35);
      setProfile(updatedProfile);
      showNotice(`Lección completada (+35 XP · Puntaje ${saved.bestScore}%).`);
    } else {
      setLessonProgress((prev) => ({
        ...prev,
        [lesson.id]: {
          ...nextRecord,
          bestScore: Math.max(prev[lesson.id]?.bestScore ?? 0, quizScore),
        },
      }));
      showNotice('Lección completada. Conecta Google para guardar tu racha permanentemente.');
    }
  };

  const handleUpdateMastery = async (card: VocabCard, mastery: MasteryStatus) => {
    const existing = vocabProgress[card.id];
    const nextRecord: VocabProgressRecord = {
      wordId: card.id,
      language: card.language,
      word: card.word,
      translation: card.translation,
      ipa: card.ipa,
      category: card.category,
      mastery,
      practiceCount: (existing?.practiceCount ?? 0) + 1,
      lastScore: mastery === 'mastered' ? 100 : mastery === 'practicing' ? 75 : 0,
    };

    if (user && profile) {
      const saved = await saveVocabProgressDoc(user.uid, existing, nextRecord);
      setVocabProgress((prev) => ({ ...prev, [saved.wordId]: saved }));
      if (mastery === 'mastered') {
        const updatedProfile = await recordPracticeXpAndStreak(user.uid, profile, 10);
        setProfile(updatedProfile);
      }
    } else {
      setVocabProgress((prev) => ({ ...prev, [card.id]: nextRecord }));
    }
  };

  const handleEvaluationComplete = async (
    result: AccentEvaluationResult,
    targetText: string
  ) => {
    if (user && profile) {
      const saved = await saveAccentAttemptDoc(user.uid, {
        language,
        targetText,
        transcript: result.transcript,
        overallScore: result.overallScore,
        fluencyScore: result.fluencyScore,
        intonationScore: result.intonationScore,
        tipSummary: result.tipSummary,
      });
      setAccentAttempts((prev) => [saved, ...prev]);
      const xpGain = result.overallScore >= 80 ? 20 : 10;
      const updatedProfile = await recordPracticeXpAndStreak(user.uid, profile, xpGain);
      setProfile(updatedProfile);
    } else {
      const localAttempt: AccentAttemptRecord = {
        attemptId: `local_${Date.now()}`,
        language,
        targetText,
        transcript: result.transcript,
        overallScore: result.overallScore,
        fluencyScore: result.fluencyScore,
        intonationScore: result.intonationScore,
        tipSummary: result.tipSummary,
        createdAtMs: Date.now(),
      };
      setAccentAttempts((prev) => [localAttempt, ...prev]);
    }
  };

  const handleSaveGeneratedLesson = async (newLesson: DailyLesson) => {
    if (user) {
      const saved = await saveCustomLessonDoc(user.uid, newLesson);
      setLessons((prev) => [...prev, saved]);
    } else {
      setLessons((prev) => [...prev, newLesson]);
    }
    showNotice('Nueva lección diaria creada.');
  };

  const handleAddGeneratedCards = (cards: VocabCard[]) => {
    setVocabCards((prev) => [...cards, ...prev]);
    showNotice(`${cards.length} palabras nuevas añadidas al banco.`);
  };

  const openInAccentLab = (phrase: string, targetLang?: TargetLanguage) => {
    if (targetLang && targetLang !== language) {
      void handleLanguageChange(targetLang);
    }
    setLabPhrase(phrase);
    setActiveTab('accent');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('lessons')}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            Voz &amp; Acento
          </button>

          {/* Zone 2: 4 clean single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'lessons', label: 'Lección diaria' },
                { id: 'accent', label: 'Laboratorio de acento' },
                { id: 'vocab', label: 'Vocabulario' },
                { id: 'progress', label: 'Progreso' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#1D4ED8] text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            {!authReady ? (
              <span className="text-xs text-slate-400 whitespace-nowrap">Cargando...</span>
            ) : user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {profile?.displayName?.split(' ')[0] || 'Mi cuenta'} · Salir
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                Conectar Google
              </button>
            )}
          </div>
        </div>

        {/* Mobile Secondary Nav Row (only below md) */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {(
            [
              { id: 'lessons', label: 'Lección diaria' },
              { id: 'accent', label: 'Acento' },
              { id: 'vocab', label: 'Vocabulario' },
              { id: 'progress', label: 'Progreso' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-1 whitespace-nowrap shrink-0 ${
                activeTab === tab.id ? 'text-[#1D4ED8] font-semibold' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-8">
        {/* Hero / Workspace Language Bar */}
        {activeTab === 'lessons' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Entrenamiento diario para hispanohablantes · Italiano e Inglés
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-900 mt-2 leading-tight text-balance">
                  Domina el oído, el léxico y tu acento real cada día.
                </h1>
                <p className="mt-3 text-base text-slate-600 leading-relaxed max-w-xl">
                  Escucha pronunciación nativa a ritmo normal o lento, practica palabras esenciales
                  y recibe corrección fonética instantánea sobre tu propia voz.
                </p>
              </div>

              <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                {/* Segmented Language Switcher */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => void handleLanguageChange('it')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      language === 'it'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Italiano
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLanguageChange('en')}
                    className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      language === 'en'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Inglés
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
                  <span>
                    Racha: <strong className="text-slate-900">{profile?.streakDays ?? 1} días</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    XP: <strong className="text-slate-900">{profile?.totalXp ?? 0}</strong>
                  </span>
                  <PWAInstallButton />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 min-h-[240px] bg-slate-100">
              <img
                src="/src/assets/images/hero_language_studio_1796851755354.jpg"
                alt="Mesa de estudio bilingüe con cuaderno de fonética y micrófono"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover lg:h-full"
              />
            </div>
          </section>
        )}

        {/* Language & Context Strip for Secondary Tabs */}
        {activeTab !== 'lessons' && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900">
                {activeTab === 'accent'
                  ? 'Laboratorio de corrección de acento'
                  : activeTab === 'vocab'
                    ? 'Vocabulario y pronunciación'
                    : 'Seguimiento de progreso y API'}
              </h1>
            </div>

            {activeTab !== 'progress' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => void handleLanguageChange('it')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    language === 'it'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Italiano
                </button>
                <button
                  type="button"
                  onClick={() => void handleLanguageChange('en')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    language === 'en'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Inglés
                </button>
              </div>
            )}
          </div>
        )}

        {/* Global Audio / Auth Errors */}
        {(audioStudio.audioError || authError) && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-4 text-sm text-rose-800">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{audioStudio.audioError || authError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                audioStudio.clearAudioError();
                setAuthError(null);
              }}
              className="p-1 text-rose-600 hover:text-rose-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'lessons' && (
          <DailyLessonsView
            language={language}
            lessons={lessons}
            lessonProgress={lessonProgress}
            onPlayNative={audioStudio.playPhrase}
            playingKey={audioStudio.playingKey}
            loadingKey={audioStudio.loadingKey}
            onCompleteLesson={handleCompleteLesson}
            onEvaluationComplete={handleEvaluationComplete}
            onSaveGeneratedLesson={handleSaveGeneratedLesson}
          />
        )}

        {activeTab === 'accent' && (
          <div className="space-y-6">
            <AccentCoachPanel
              language={language}
              targetText={labPhrase}
              onChangeTargetText={setLabPhrase}
              allowCustomInput
              onPlayNative={audioStudio.playPhrase}
              playingKey={audioStudio.playingKey}
              loadingKey={audioStudio.loadingKey}
              onEvaluationComplete={handleEvaluationComplete}
            />

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Frases recomendadas para probar sonidos clave en {language === 'it' ? 'italiano' : 'inglés'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(language === 'it'
                  ? [
                      'Vorrei un caffè macchiato e un cornetto alla crema.',
                      'Voglio imparare bene la pronuncia italiana.',
                      'A che ora parte il prossimo treno per Firenze?',
                    ]
                  : [
                      'I think this thorough explanation really helps my rhythm.',
                      'Please speak slowly so I can verify every detail.',
                      'Right around the corner is a very reliable bakery.',
                    ]
                ).map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setLabPhrase(sample)}
                    className="text-left p-3.5 rounded-lg border border-slate-200 hover:border-[#1D4ED8] hover:bg-slate-50 transition-colors text-sm text-slate-700"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'vocab' && (
          <VocabTrainerView
            language={language}
            vocabCards={vocabCards}
            vocabProgress={vocabProgress}
            onPlayNative={audioStudio.playPhrase}
            playingKey={audioStudio.playingKey}
            loadingKey={audioStudio.loadingKey}
            onUpdateMastery={handleUpdateMastery}
            onPracticeInAccentLab={(phrase) => openInAccentLab(phrase)}
            onAddGeneratedCards={handleAddGeneratedCards}
          />
        )}

        {activeTab === 'progress' && (
          <ProgressView
            profile={profile}
            isSignedIn={Boolean(user)}
            onSignIn={() => void handleSignIn()}
            lessons={lessons}
            lessonProgress={lessonProgress}
            vocabProgress={vocabProgress}
            accentAttempts={accentAttempts}
            onRetryAttempt={(phrase, lang) => openInAccentLab(phrase, lang)}
          />
        )}
      </main>

      {toast && (
        <div className="fixed bottom-6 right-6 z-40 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <OfflineIndicator />

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Voz &amp; Acento · Estudio diario de italiano e inglés</span>
          <span>Audio nativo, fonética aplicada y seguimiento en la nube</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <VozYAcentoApp />
    </ErrorBoundary>
  );
}
