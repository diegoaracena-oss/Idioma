import { useState } from 'react';
import { CheckCircle2, Code2, Mic, RefreshCw } from 'lucide-react';
import type {
  AccentAttemptRecord,
  DailyLesson,
  LessonProgressRecord,
  TargetLanguage,
  UserProfileRecord,
  VocabProgressRecord,
} from '../types/learning';

interface ProgressViewProps {
  profile: UserProfileRecord | null;
  isSignedIn: boolean;
  onSignIn: () => void;
  lessons: DailyLesson[];
  lessonProgress: Record<string, LessonProgressRecord>;
  vocabProgress: Record<string, VocabProgressRecord>;
  accentAttempts: AccentAttemptRecord[];
  onRetryAttempt: (phrase: string, language: TargetLanguage) => void;
}

export function ProgressView({
  profile,
  isSignedIn,
  onSignIn,
  lessons,
  lessonProgress,
  vocabProgress,
  accentAttempts,
  onRetryAttempt,
}: ProgressViewProps) {
  const [apiStatus, setApiStatus] = useState<string | null>(null);
  const [checkingApi, setCheckingApi] = useState(false);

  const itLessonsDone = lessons.filter(
    (l) => l.language === 'it' && lessonProgress[l.id]?.status === 'completed'
  ).length;
  const itLessonsTotal = lessons.filter((l) => l.language === 'it').length;

  const enLessonsDone = lessons.filter(
    (l) => l.language === 'en' && lessonProgress[l.id]?.status === 'completed'
  ).length;
  const enLessonsTotal = lessons.filter((l) => l.language === 'en').length;

  const masteredWords = Object.values(vocabProgress).filter(
    (v) => v.mastery === 'mastered'
  ).length;

  const avgAccent =
    accentAttempts.length > 0
      ? Math.round(
          accentAttempts.reduce((acc, item) => acc + item.overallScore, 0) /
            accentAttempts.length
        )
      : 0;

  const checkHealth = async () => {
    setCheckingApi(true);
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      setApiStatus(JSON.stringify(data, null, 2));
    } catch (err) {
      setApiStatus(err instanceof Error ? err.message : 'Error consultando /api/health');
    } finally {
      setCheckingApi(false);
    }
  };

  return (
    <div className="space-y-8">
      {!isSignedIn && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Sincroniza tu progreso en la nube
            </h3>
            <p className="text-sm text-slate-600 mt-1">
              Conecta tu cuenta de Google para conservar tu racha diaria, palabras dominadas y el
              historial de evaluaciones de acento entre dispositivos.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            Conectar cuenta de Google
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Racha diaria</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {profile?.streakDays ?? 1} <span className="text-sm font-sans text-slate-500">días</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Experiencia acumulada</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {profile?.totalXp ?? 0} <span className="text-sm font-sans text-slate-500">XP</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Palabras dominadas</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {masteredWords}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Promedio de acento</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {accentAttempts.length > 0 ? `${avgAccent}%` : '—'}
          </p>
        </div>
      </div>

      {/* Language Track Completion */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-slate-900">Ruta de Italiano</h3>
            <span className="font-mono text-sm text-slate-700 tabular-nums">
              {itLessonsDone} / {itLessonsTotal} lecciones
            </span>
          </div>
          <div className="mt-3 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1D4ED8] transition-all"
              style={{
                width: `${itLessonsTotal > 0 ? Math.round((itLessonsDone / itLessonsTotal) * 100) : 0}%`,
              }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-slate-900">Ruta de Inglés</h3>
            <span className="font-mono text-sm text-slate-700 tabular-nums">
              {enLessonsDone} / {enLessonsTotal} lecciones
            </span>
          </div>
          <div className="mt-3 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1D4ED8] transition-all"
              style={{
                width: `${enLessonsTotal > 0 ? Math.round((enLessonsDone / enLessonsTotal) * 100) : 0}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Recent Accent Evaluations */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="font-display text-xl font-semibold text-slate-900">
          Historial de correcciones de acento
        </h3>
        {accentAttempts.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Aún no registras evaluaciones de voz. Graba una frase en el Laboratorio de acento o en
            tu lección diaria para ver tu evolución fonética.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {accentAttempts.map((attempt) => (
              <div
                key={attempt.attemptId}
                className="py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{attempt.language === 'it' ? 'Italiano' : 'Inglés'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {new Date(attempt.createdAtMs).toLocaleDateString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 font-display text-base font-semibold text-slate-900">
                    {attempt.targetText}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">{attempt.tipSummary}</p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <span className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                      {attempt.overallScore}%
                    </span>
                    <span className="block text-xs text-slate-500 tabular-nums">
                      Fluidez {attempt.fluencyScore}% · Ent. {attempt.intonationScore}%
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRetryAttempt(attempt.targetText, attempt.language)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Repetir</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* REST API Reference */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Code2 className="w-5 h-5 text-[#1D4ED8]" />
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Endpoints REST de la plataforma
              </h3>
              <p className="text-xs text-slate-500">
                API activa en Express para audio nativo, evaluación de acento y generación curricular.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void checkHealth()}
            disabled={checkingApi}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingApi ? 'animate-spin' : ''}`} />
            <span>Verificar /api/health</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="font-semibold text-slate-900">POST /api/audio/tts</span>
            <p className="mt-1 font-sans text-slate-600">
              Genera audio nativo WAV (velocidad normal o lenta) para italiano e inglés.
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="font-semibold text-slate-900">POST /api/accent/evaluate</span>
            <p className="mt-1 font-sans text-slate-600">
              Recibe audio base64 + frase objetivo y devuelve puntaje, transcripción y tips articulatorios.
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="font-semibold text-slate-900">POST /api/lessons/generate</span>
            <p className="mt-1 font-sans text-slate-600">
              Crea una lección diaria personalizada con IPA y preguntas de comprensión.
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="font-semibold text-slate-900">POST /api/vocab/generate</span>
            <p className="mt-1 font-sans text-slate-600">
              Genera tarjetas de vocabulario por categoría con pronunciación y ejemplos.
            </p>
          </div>
        </div>

        {apiStatus && (
          <div className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <pre>{apiStatus}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
