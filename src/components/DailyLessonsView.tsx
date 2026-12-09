import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  AccentEvaluationResult,
  CefrLevel,
  DailyLesson,
  LessonPhraseItem,
  LessonProgressRecord,
  TargetLanguage,
} from '../types/learning';
import type { AudioSpeed } from '../hooks/useAudioStudio';
import { AccentCoachPanel } from './AccentCoachPanel';

interface DailyLessonsViewProps {
  language: TargetLanguage;
  lessons: DailyLesson[];
  lessonProgress: Record<string, LessonProgressRecord>;
  onPlayNative: (text: string, language: TargetLanguage, speed: AudioSpeed, key?: string) => void;
  playingKey: string | null;
  loadingKey: string | null;
  onCompleteLesson: (lesson: DailyLesson, quizScore: number) => Promise<void>;
  onEvaluationComplete: (result: AccentEvaluationResult, targetText: string) => void;
  onSaveGeneratedLesson: (lesson: DailyLesson) => Promise<void>;
}

export function DailyLessonsView({
  language,
  lessons,
  lessonProgress,
  onPlayNative,
  playingKey,
  loadingKey,
  onCompleteLesson,
  onEvaluationComplete,
  onSaveGeneratedLesson,
}: DailyLessonsViewProps) {
  const filteredLessons = useMemo(
    () => lessons.filter((l) => l.language === language),
    [lessons, language]
  );

  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const activeLesson =
    filteredLessons.find((l) => l.id === selectedLessonId) || filteredLessons[0];

  const [activePhraseId, setActivePhraseId] = useState<string>('');
  const activePhrase: LessonPhraseItem | undefined =
    activeLesson?.items.find((it) => it.id === activePhraseId) || activeLesson?.items[0];

  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [completing, setCompleting] = useState(false);

  // AI Custom Lesson Generator
  const [showGenerator, setShowGenerator] = useState(false);
  const [topicInput, setTopicInput] = useState('');
  const [levelInput, setLevelInput] = useState<CefrLevel>('A2');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  if (!activeLesson) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-600">
        No hay lecciones disponibles para este idioma.
      </div>
    );
  }

  const activeProgress = lessonProgress[activeLesson.id];
  const isCompleted = activeProgress?.status === 'completed';

  const handleSelectLesson = (id: string) => {
    setSelectedLessonId(id);
    setActivePhraseId('');
    setQuizAnswers({});
    setQuizSubmitted(false);
  };

  const handleComplete = async () => {
    setCompleting(true);
    try {
      let score = 90;
      if (activeLesson.quiz.length > 0) {
        const correctCount = activeLesson.quiz.filter(
          (q) => quizAnswers[q.id] === q.correctIndex
        ).length;
        score = Math.round((correctCount / activeLesson.quiz.length) * 100);
        setQuizSubmitted(true);
      }
      await onCompleteLesson(activeLesson, Math.max(score, 60));
    } finally {
      setCompleting(false);
    }
  };

  const handleGenerateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicInput.trim()) return;
    setGenerating(true);
    setGenError(null);

    try {
      const res = await fetch('/api/lessons/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          topic: topicInput.trim(),
          cefrLevel: levelInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo generar la lección.');
      }

      const id = `custom_${language}_${Date.now()}`;
      const newLesson: DailyLesson = {
        id,
        language,
        dayNumber: filteredLessons.length + 1,
        cefrLevel: data.cefrLevel || levelInput,
        title: data.title,
        subtitle: data.subtitle,
        focusPhoneme: data.focusPhoneme,
        culturalNote: data.culturalNote,
        estimatedMinutes: 10,
        isCustom: true,
        items: (data.items || []).map((it: Record<string, string>, idx: number) => ({
          id: `${id}_p_${idx}`,
          phrase: it.phrase || '',
          ipa: it.ipa || '',
          translation: it.translation || '',
          pronunciationTip: it.pronunciationTip || '',
          exampleContext: it.exampleContext || '',
        })),
        quiz: (data.quiz || []).map((q: Record<string, unknown>, idx: number) => ({
          id: `${id}_q_${idx}`,
          promptEs: String(q.promptEs || ''),
          audioPhrase: String(q.audioPhrase || ''),
          options: Array.isArray(q.options) ? q.options.map(String) : [],
          correctIndex: Number(q.correctIndex || 0),
          explanation: String(q.explanation || ''),
        })),
      };

      await onSaveGeneratedLesson(newLesson);
      setSelectedLessonId(newLesson.id);
      setActivePhraseId('');
      setTopicInput('');
      setShowGenerator(false);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Error generando lección.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Lesson Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          {filteredLessons.map((lesson) => {
            const done = lessonProgress[lesson.id]?.status === 'completed';
            const selected = lesson.id === activeLesson.id;
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => handleSelectLesson(lesson.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="tabular-nums">
                  {lesson.isCustom ? 'Extra' : `Día ${lesson.dayNumber}`}
                </span>
                {done && (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${selected ? 'text-white' : 'text-emerald-600'}`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowGenerator((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-[#1D4ED8]" />
          <span>Crear lección diaria con IA</span>
        </button>
      </div>

      {/* Optional Custom Lesson Generator */}
      {showGenerator && (
        <form
          onSubmit={(e) => void handleGenerateLesson(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Nueva lección personalizada en {language === 'it' ? 'italiano' : 'inglés'}
              </h3>
              <p className="text-sm text-slate-500 mt-0.5">
                Describe una situación real y generaremos frases con IPA, audio nativo y quiz.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7">
              <label htmlFor="lesson-topic" className="block text-xs font-medium text-slate-600 mb-1.5">
                Tema o situación práctica
              </label>
              <input
                id="lesson-topic"
                type="text"
                maxLength={100}
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder={
                  language === 'it'
                    ? 'Ej.: Alquilar un departamento en Milán o pedir pasta artesanal'
                    : 'Ej.: Presentar un proyecto de diseño o hacer check-in en el aeropuerto'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="lesson-level" className="block text-xs font-medium text-slate-600 mb-1.5">
                Nivel
              </label>
              <select
                id="lesson-level"
                value={levelInput}
                onChange={(e) => setLevelInput(e.target.value as CefrLevel)}
                className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="A1">A1 Inicial</option>
                <option value="A2">A2 Básico</option>
                <option value="B1">B1 Intermedio</option>
                <option value="B2">B2 Avanzado</option>
              </select>
            </div>

            <div className="md:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={generating || !topicInput.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creando...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generar lección</span>
                  </>
                )}
              </button>
            </div>
          </div>
          {genError && <p className="text-sm text-rose-700">{genError}</p>}
        </form>
      )}

      {/* Lesson Editorial Overview Header */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          className={`grid grid-cols-1 ${
            activeLesson.coverImage ? 'lg:grid-cols-12 items-stretch' : ''
          }`}
        >
          <div className={`${activeLesson.coverImage ? 'lg:col-span-7' : ''} p-6 sm:p-8 flex flex-col justify-between`}>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{language === 'it' ? 'Italiano' : 'Inglés'}</span>
                <span aria-hidden="true">·</span>
                <span>Día {activeLesson.dayNumber}</span>
                <span aria-hidden="true">·</span>
                <span>Nivel {activeLesson.cefrLevel}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{activeLesson.estimatedMinutes} min</span>
                {isCompleted && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Completada ({activeProgress?.bestScore ?? 100}%)
                    </span>
                  </>
                )}
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-3 text-balance">
                {activeLesson.title}
              </h2>
              <p className="mt-2.5 text-base text-slate-600 leading-relaxed max-w-2xl">
                {activeLesson.subtitle}
              </p>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs font-medium text-slate-500">Foco fonético</p>
                <p className="mt-1 font-medium text-slate-900">{activeLesson.focusPhoneme}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Clave cultural</p>
                <p className="mt-1 text-slate-600 leading-relaxed">{activeLesson.culturalNote}</p>
              </div>
            </div>
          </div>

          {activeLesson.coverImage && (
            <div className="lg:col-span-5 min-h-[220px] bg-slate-100 relative">
              <img
                src={activeLesson.coverImage}
                alt={activeLesson.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover lg:h-full"
              />
            </div>
          )}
        </div>
      </div>

      {/* Two-Zone Interactive Lesson Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Zone: Phrase Sequence & Listening Quiz */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-slate-900">
                01. Frases clave de hoy
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {activeLesson.items.length} expresiones
              </span>
            </div>

            <div className="space-y-3">
              {activeLesson.items.map((item, idx) => {
                const selected = item.id === activePhrase?.id;
                const keyNormal = `lesson:${item.id}:normal`;
                const keySlow = `lesson:${item.id}:slow`;

                return (
                  <div
                    key={item.id}
                    onClick={() => setActivePhraseId(item.id)}
                    className={`cursor-pointer bg-white rounded-xl p-5 border transition-colors ${
                      selected
                        ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <span className="text-xs text-slate-400 font-mono tabular-nums">
                          0{idx + 1} · {item.exampleContext}
                        </span>
                        <p className="mt-1.5 font-display text-lg font-semibold text-slate-900 leading-snug">
                          {item.phrase}
                        </p>
                        <p className="mt-1 font-mono text-xs text-slate-500">{item.ipa}</p>
                        <p className="mt-2 text-sm text-slate-700">{item.translation}</p>
                      </div>
                    </div>

                    <p className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
                      <span className="font-semibold text-slate-800">Tip de acento: </span>
                      {item.pronunciationTip}
                    </p>

                    <div
                      className="mt-4 flex flex-wrap items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayNative(item.phrase, language, 'normal', keyNormal)}
                        disabled={loadingKey === keyNormal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        {loadingKey === keyNormal ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                        )}
                        <span>{playingKey === keyNormal ? 'Detener' : 'Escuchar'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onPlayNative(item.phrase, language, 'slow', keySlow)}
                        disabled={loadingKey === keySlow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                      >
                        {loadingKey === keySlow ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-slate-600" />
                        )}
                        <span>{playingKey === keySlow ? 'Detener' : 'Lento'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActivePhraseId(item.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          selected
                            ? 'bg-[#1D4ED8] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                        <span>{selected ? 'En práctica' : 'Practicar voz'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Comprehension & Listening Check */}
          {activeLesson.quiz.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl font-semibold text-slate-900">
                  02. Comprensión auditiva
                </h3>
                <BookOpen className="w-4 h-4 text-slate-400" />
              </div>

              {activeLesson.quiz.map((q, qIdx) => {
                const chosen = quizAnswers[q.id];
                const qKey = `quiz:${q.id}`;
                return (
                  <div key={q.id} className="pt-4 border-t border-slate-100 first:pt-0 first:border-t-0 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-slate-900">
                        {qIdx + 1}. {q.promptEs}
                      </p>
                      <button
                        type="button"
                        onClick={() => onPlayNative(q.audioPhrase, language, 'normal', qKey)}
                        disabled={loadingKey === qKey}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        {loadingKey === qKey ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                        )}
                        <span>{playingKey === qKey ? 'Detener' : 'Oír audio'}</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {q.options.map((opt, oIdx) => {
                        const isPicked = chosen === oIdx;
                        const isCorrect = oIdx === q.correctIndex;
                        let style = 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
                        if (quizSubmitted) {
                          if (isCorrect) {
                            style = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium';
                          } else if (isPicked) {
                            style = 'border-rose-300 bg-rose-50 text-rose-900';
                          }
                        } else if (isPicked) {
                          style = 'border-[#1D4ED8] bg-blue-50/50 text-slate-900 font-medium';
                        }

                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => {
                              setQuizAnswers((prev) => ({ ...prev, [q.id]: oIdx }));
                            }}
                            className={`w-full text-left px-4 py-2.5 text-sm rounded-lg border transition-colors ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    {quizSubmitted && (
                      <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleComplete()}
                  disabled={completing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {completing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  <span>{isCompleted ? 'Actualizar puntaje y XP' : 'Completar lección de hoy'}</span>
                </button>
              </div>
            </div>
          )}

          {activeLesson.quiz.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-between">
              <p className="text-sm text-slate-600">
                Marca esta lección personalizada como completada tras practicar tus frases.
              </p>
              <button
                type="button"
                onClick={() => void handleComplete()}
                disabled={completing}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Completar</span>
              </button>
            </div>
          )}
        </div>

        {/* Right Zone: Live Accent Coach bound to Selected Phrase */}
        <div className="lg:col-span-6 lg:sticky lg:top-6">
          {activePhrase && (
            <AccentCoachPanel
              language={language}
              targetText={activePhrase.phrase}
              ipaHint={activePhrase.ipa}
              translationHint={activePhrase.translation}
              onPlayNative={onPlayNative}
              playingKey={playingKey}
              loadingKey={loadingKey}
              onEvaluationComplete={onEvaluationComplete}
            />
          )}
        </div>
      </div>
    </div>
  );
}
