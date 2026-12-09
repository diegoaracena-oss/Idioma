import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Mic,
  RotateCw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  MasteryStatus,
  TargetLanguage,
  VocabCard,
  VocabProgressRecord,
} from '../types/learning';
import type { AudioSpeed } from '../hooks/useAudioStudio';

interface VocabTrainerViewProps {
  language: TargetLanguage;
  vocabCards: VocabCard[];
  vocabProgress: Record<string, VocabProgressRecord>;
  onPlayNative: (text: string, language: TargetLanguage, speed: AudioSpeed, key?: string) => void;
  playingKey: string | null;
  loadingKey: string | null;
  onUpdateMastery: (card: VocabCard, mastery: MasteryStatus) => Promise<void>;
  onPracticeInAccentLab: (wordOrExample: string) => void;
  onAddGeneratedCards: (cards: VocabCard[]) => void;
}

const MASTERY_LABELS: Record<MasteryStatus, string> = {
  new: 'Por aprender',
  practicing: 'En práctica',
  mastered: 'Dominada',
};

export function VocabTrainerView({
  language,
  vocabCards,
  vocabProgress,
  onPlayNative,
  playingKey,
  loadingKey,
  onUpdateMastery,
  onPracticeInAccentLab,
  onAddGeneratedCards,
}: VocabTrainerViewProps) {
  const [filter, setFilter] = useState<'all' | MasteryStatus>('all');
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [flashcardIndex, setFlashcardIndex] = useState(0);

  // AI Vocab expansion
  const [categoryPrompt, setCategoryPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const languageCards = useMemo(
    () => vocabCards.filter((c) => c.language === language),
    [vocabCards, language]
  );

  const filteredCards = useMemo(() => {
    if (filter === 'all') return languageCards;
    return languageCards.filter((c) => {
      const status = vocabProgress[c.id]?.mastery || 'new';
      return status === filter;
    });
  }, [languageCards, vocabProgress, filter]);

  const activeFlashcard =
    filteredCards[flashcardIndex % Math.max(1, filteredCards.length)] || languageCards[0];

  const handleGenerateVocab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryPrompt.trim()) return;
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch('/api/vocab/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          category: categoryPrompt.trim(),
          cefrLevel: 'A2',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudieron generar palabras.');
      }
      const timestamp = Date.now();
      const newCards: VocabCard[] = (data.words || []).map(
        (w: Record<string, string>, idx: number) => ({
          id: `${language}_gen_${timestamp}_${idx}`,
          language,
          word: w.word || '',
          ipa: w.ipa || '',
          translation: w.translation || '',
          category: data.category || categoryPrompt.trim(),
          example: w.example || '',
          exampleTranslation: w.exampleTranslation || '',
          pronunciationTip: w.pronunciationTip || '',
        })
      );
      onAddGeneratedCards(newCards);
      setCategoryPrompt('');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Error generando vocabulario.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Interactive Flashcard Deck + AI Expansion */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {activeFlashcard && (
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  Tarjeta activa · {activeFlashcard.category} ·{' '}
                  {MASTERY_LABELS[vocabProgress[activeFlashcard.id]?.mastery || 'new']}
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {filteredCards.length > 0
                    ? `${(flashcardIndex % filteredCards.length) + 1} / ${filteredCards.length}`
                    : '0 / 0'}
                </span>
              </div>

              <div className="mt-6 py-4">
                <p className="font-display text-3xl sm:text-4xl font-semibold text-slate-900">
                  {activeFlashcard.word}
                </p>
                <p className="mt-2 font-mono text-sm text-slate-500">{activeFlashcard.ipa}</p>

                {flippedId === activeFlashcard.id ? (
                  <div className="mt-5 pt-5 border-t border-slate-100 space-y-2">
                    <p className="text-lg font-medium text-slate-900">
                      {activeFlashcard.translation}
                    </p>
                    <p className="text-sm text-slate-700">
                      “{activeFlashcard.example}” —{' '}
                      <span className="text-slate-500">{activeFlashcard.exampleTranslation}</span>
                    </p>
                    <p className="text-xs text-slate-600 pt-1">
                      <span className="font-semibold text-slate-800">Fonética: </span>
                      {activeFlashcard.pronunciationTip}
                    </p>
                  </div>
                ) : (
                  <p className="mt-5 text-sm text-slate-500">
                    Escucha la pronunciación nativa e intenta repetirla antes de revelar el significado.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPlayNative(
                      activeFlashcard.word,
                      language,
                      'normal',
                      `fc:${activeFlashcard.id}`
                    )
                  }
                  disabled={loadingKey === `fc:${activeFlashcard.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  {loadingKey === `fc:${activeFlashcard.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  )}
                  <span>{playingKey === `fc:${activeFlashcard.id}` ? 'Detener' : 'Escuchar palabra'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setFlippedId((curr) =>
                      curr === activeFlashcard.id ? null : activeFlashcard.id
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{flippedId === activeFlashcard.id ? 'Ocultar' : 'Ver significado'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onPracticeInAccentLab(activeFlashcard.example || activeFlashcard.word)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Evaluar acento</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateMastery(activeFlashcard, 'mastered');
                    setFlippedId(null);
                    setFlashcardIndex((i) => i + 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Ya la domino</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFlippedId(null);
                    setFlashcardIndex((i) => i + 1);
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  Siguiente →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* AI Vocab Set Generator */}
        <form
          onSubmit={(e) => void handleGenerateVocab(e)}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Expansión de léxico</p>
            <h3 className="font-display text-xl font-semibold text-slate-900 mt-1">
              Aprender palabras nuevas por tema
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Pide cualquier área temática (cocina, arquitectura, entrevistas, medicina o viajes) y
              obtén 6 palabras clave con transcripción IPA y ejemplo real.
            </p>

            <div className="mt-5">
              <label htmlFor="vocab-category" className="block text-xs font-medium text-slate-600 mb-1.5">
                Categoría temática en {language === 'it' ? 'italiano' : 'inglés'}
              </label>
              <input
                id="vocab-category"
                type="text"
                maxLength={60}
                value={categoryPrompt}
                onChange={(e) => setCategoryPrompt(e.target.value)}
                placeholder={
                  language === 'it' ? 'Ej.: Restaurante y vinos' : 'Ej.: Diseño y reuniones'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            {genError && <p className="mt-2 text-xs text-rose-700">{genError}</p>}
          </div>

          <button
            type="submit"
            disabled={generating || !categoryPrompt.trim()}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generando vocabulario...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Añadir 6 palabras con IA</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Filter Segmented Control + Word Grid */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="font-display text-xl font-semibold text-slate-900">
            Banco de vocabulario ({filteredCards.length})
          </h3>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'new', 'practicing', 'mastered'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setFilter(status);
                  setFlashcardIndex(0);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === status
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status === 'all' ? 'Todas' : MASTERY_LABELS[status]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCards.map((card) => {
            const mastery = vocabProgress[card.id]?.mastery || 'new';
            const cardAudioKey = `vocab:${card.id}`;
            return (
              <div
                key={card.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>{card.category}</span>
                    <span
                      className={
                        mastery === 'mastered'
                          ? 'text-emerald-700 font-medium'
                          : mastery === 'practicing'
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-500'
                      }
                    >
                      {MASTERY_LABELS[mastery]}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <h4 className="font-display text-xl font-semibold text-slate-900">
                      {card.word}
                    </h4>
                    <span className="font-mono text-xs text-slate-500">{card.ipa}</span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-700">{card.translation}</p>
                  <p className="mt-2.5 text-xs text-slate-500 leading-relaxed">
                    “{card.example}”
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPlayNative(card.word, language, 'normal', cardAudioKey)}
                      disabled={loadingKey === cardAudioKey}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {loadingKey === cardAudioKey ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      )}
                      <span>Audio</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPracticeInAccentLab(card.example || card.word)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Mic className="w-3.5 h-3.5 text-slate-600" />
                      <span>Pronunciar</span>
                    </button>
                  </div>

                  <select
                    aria-label={`Estado de dominio para ${card.word}`}
                    value={mastery}
                    onChange={(e) => void onUpdateMastery(card, e.target.value as MasteryStatus)}
                    className="text-xs bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-slate-700 focus:outline-none focus:border-[#1D4ED8]"
                  >
                    <option value="new">Por aprender</option>
                    <option value="practicing">En práctica</option>
                    <option value="mastered">Dominada</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
