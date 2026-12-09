import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { AccentEvaluationResult, TargetLanguage } from '../types/learning';
import type { AudioSpeed } from '../hooks/useAudioStudio';

interface AccentCoachPanelProps {
  language: TargetLanguage;
  targetText: string;
  ipaHint?: string;
  translationHint?: string;
  onChangeTargetText?: (next: string) => void;
  allowCustomInput?: boolean;
  onPlayNative: (text: string, language: TargetLanguage, speed: AudioSpeed, key?: string) => void;
  playingKey: string | null;
  loadingKey: string | null;
  onEvaluationComplete?: (result: AccentEvaluationResult, targetText: string) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}

function scoreLabel(score: number): { label: string; colorClass: string } {
  if (score >= 82) {
    return { label: 'Pronunciación natural', colorClass: 'text-emerald-700' };
  }
  if (score >= 60) {
    return { label: 'Buen progreso', colorClass: 'text-amber-700' };
  }
  return { label: 'Requiere práctica', colorClass: 'text-rose-700' };
}

export function AccentCoachPanel({
  language,
  targetText,
  ipaHint,
  translationHint,
  onChangeTargetText,
  allowCustomInput = false,
  onPlayNative,
  playingKey,
  loadingKey,
  onEvaluationComplete,
}: AccentCoachPanelProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AccentEvaluationResult | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const userAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlayingOwn, setIsPlayingOwn] = useState(false);

  const cleanupRecordingResources = () => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupRecordingResources();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      if (userAudioRef.current) userAudioRef.current.pause();
    };
  }, [recordedUrl]);

  useEffect(() => {
    // Reset previous analysis when target phrase changes
    setResult(null);
    setError(null);
  }, [targetText, language]);

  const drawIdleWaveform = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
  };

  useEffect(() => {
    if (!isRecording) drawIdleWaveform();
  }, [isRecording]);

  const startRecording = async () => {
    setError(null);
    setResult(null);
    if (!targetText.trim()) {
      setError('Escribe o selecciona una frase para practicar primero.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeCandidate
        ? new MediaRecorder(stream, { mimeType: mimeCandidate })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        setRecordedBlob(blob);
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        cleanupRecordingResources();
        void evaluateAudio(blob, mime);
      };

      // Setup live waveform visualizer
      const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioContextCtor();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const renderWave = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        analyser.getByteTimeDomainData(dataArray);

        const { width, height } = canvas;
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(0, 0, width, height);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#1D4ED8';
        ctx.beginPath();

        const sliceWidth = width / bufferLength;
        let x = 0;
        for (let i = 0; i < bufferLength; i++) {
          const v = dataArray[i] / 128.0;
          const y = (v * height) / 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceWidth;
        }
        ctx.lineTo(width, height / 2);
        ctx.stroke();
        animFrameRef.current = requestAnimationFrame(renderWave);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => {
          if (s >= 19) {
            stopRecording();
            return 20;
          }
          return s + 1;
        });
      }, 1000);
      renderWave();
    } catch (err) {
      cleanupRecordingResources();
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Permiso de micrófono denegado. Habilita el micrófono en tu navegador para evaluar tu acento.'
          : 'No pudimos acceder al micrófono en este dispositivo.'
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const evaluateAudio = async (blob: Blob, mimeType: string) => {
    setIsAnalyzing(true);
    setError(null);
    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch('/api/accent/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          targetText: targetText.trim(),
          language,
          ipaHint,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error al analizar tu pronunciación.');
      }
      setResult(data as AccentEvaluationResult);
      if (onEvaluationComplete) {
        onEvaluationComplete(data as AccentEvaluationResult, targetText.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar el análisis.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const togglePlayOwnRecording = () => {
    if (!recordedUrl) return;
    if (isPlayingOwn && userAudioRef.current) {
      userAudioRef.current.pause();
      setIsPlayingOwn(false);
      return;
    }
    const audio = new Audio(recordedUrl);
    userAudioRef.current = audio;
    setIsPlayingOwn(true);
    audio.onended = () => setIsPlayingOwn(false);
    audio.onerror = () => setIsPlayingOwn(false);
    void audio.play();
  };

  const normalKey = `coach:normal:${language}:${targetText}`;
  const slowKey = `coach:slow:${language}:${targetText}`;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Laboratorio fonético · {language === 'it' ? 'Italiano estándar' : 'Inglés natural'}
          </p>
          <h3 className="font-display text-xl font-semibold text-slate-900 mt-1">
            Comparación nativa y corrección de acento
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPlayNative(targetText, language, 'normal', normalKey)}
            disabled={!targetText.trim() || loadingKey === normalKey}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {loadingKey === normalKey ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#1D4ED8]" />
            )}
            <span>{playingKey === normalKey ? 'Detener' : 'Audio nativo'}</span>
          </button>
          <button
            type="button"
            onClick={() => onPlayNative(targetText, language, 'slow', slowKey)}
            disabled={!targetText.trim() || loadingKey === slowKey}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {loadingKey === slowKey ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Volume2 className="w-4 h-4 text-slate-600" />
            )}
            <span>{playingKey === slowKey ? 'Detener' : 'Lento 0.8x'}</span>
          </button>
        </div>
      </div>

      {/* Target Phrase Area */}
      <div className="mt-6">
        {allowCustomInput && onChangeTargetText ? (
          <div>
            <label
              htmlFor="custom-accent-phrase"
              className="block text-xs font-medium text-slate-600 mb-2"
            >
              Frase objetivo en {language === 'it' ? 'italiano' : 'inglés'} (puedes editarla o escribir cualquier frase)
            </label>
            <textarea
              id="custom-accent-phrase"
              rows={2}
              maxLength={280}
              value={targetText}
              onChange={(e) => onChangeTargetText(e.target.value)}
              placeholder={
                language === 'it'
                  ? 'Ej.: Buongiorno, vorrei un caffè macchiato, per favore.'
                  : 'Ej.: I think this coffee shop is really quiet today.'
              }
              className="w-full px-4 py-3 text-lg font-display text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>
        ) : (
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="font-display text-2xl font-semibold text-slate-900 leading-snug">
              {targetText}
            </p>
            {ipaHint && (
              <p className="mt-2 font-mono text-sm text-slate-600">{ipaHint}</p>
            )}
            {translationHint && (
              <p className="mt-1.5 text-sm text-slate-500">{translationHint}</p>
            )}
          </div>
        )}
      </div>

      {/* Recording Stage & Live Waveform */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-7">
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-[#F8FAFC] p-3">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>{isRecording ? 'Capturando micrófono' : 'Monitor de señal acústica'}</span>
              <span className="font-mono tabular-nums">
                {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
                {String(recordingSeconds % 60).padStart(2, '0')} / 00:20
              </span>
            </div>
            <canvas
              ref={canvasRef}
              width={480}
              height={68}
              className="w-full h-[68px] rounded block"
            />
          </div>
        </div>

        <div className="md:col-span-5 flex flex-wrap items-center gap-3">
          {!isRecording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              disabled={isAnalyzing || !targetText.trim()}
              className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              <span>{isAnalyzing ? 'Analizando voz...' : 'Grabar pronunciación'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-rose-600 text-white text-sm font-semibold rounded-lg hover:bg-rose-700 transition-colors whitespace-nowrap"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>Detener y evaluar</span>
            </button>
          )}

          {recordedUrl && !isRecording && (
            <button
              type="button"
              onClick={togglePlayOwnRecording}
              className="inline-flex items-center gap-2 px-4 py-3 border border-slate-200 bg-white text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 text-slate-700" />
              <span>{isPlayingOwn ? 'Pausar mía' : 'Mi voz'}</span>
            </button>
          )}

          {recordedBlob && !isRecording && !isAnalyzing && (
            <button
              type="button"
              onClick={() => void evaluateAudio(recordedBlob, recordedBlob.type || 'audio/webm')}
              title="Re-analizar grabación actual"
              className="inline-flex items-center justify-center p-3 border border-slate-200 bg-white text-slate-600 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-5 p-4 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-3 text-sm text-rose-800">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {isAnalyzing && (
        <div className="mt-6 p-6 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-3 text-sm text-slate-700">
          <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8]" />
          <span>
            Analizando tus fonemas, duración de consonantes, ritmo y curva de entonación...
          </span>
        </div>
      )}

      {result && !isAnalyzing && (
        <div className="mt-8 pt-6 border-t border-slate-200 space-y-6">
          {/* Score Header & Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 p-5 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-slate-500">Puntaje de acento</span>
                <span className={`text-xs font-semibold ${scoreLabel(result.overallScore).colorClass}`}>
                  {scoreLabel(result.overallScore).label}
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-4xl font-semibold text-slate-900 tabular-nums">
                  {result.overallScore}
                </span>
                <span className="font-mono text-sm text-slate-500">/ 100</span>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3 pt-4 border-t border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Fonemas</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums text-sm">
                    {result.pronunciationScore}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Fluidez</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums text-sm">
                    {result.fluencyScore}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Entonación</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums text-sm">
                    {result.intonationScore}%
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Lo que escuchó el evaluador</p>
                <p className="mt-1 font-display text-lg text-slate-900">
                  “{result.transcript || 'Sin transcripción clara'}”
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Diagnóstico fonético</p>
                <p className="mt-1 text-sm text-slate-700 leading-relaxed">{result.tipSummary}</p>
              </div>
            </div>
          </div>

          {/* Word-by-Word Breakdown */}
          {result.wordBreakdown.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-slate-900 mb-3">
                Análisis palabra por palabra
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {result.wordBreakdown.map((item, idx) => {
                  const isOk = item.status === 'correct';
                  const isMissed = item.status === 'missed';
                  return (
                    <div
                      key={`${item.word}_${idx}`}
                      className={`p-3.5 rounded-lg border text-sm ${
                        isOk
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : isMissed
                            ? 'bg-rose-50/50 border-rose-200'
                            : 'bg-amber-50/50 border-amber-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{item.word}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            isOk
                              ? 'text-emerald-700'
                              : isMissed
                                ? 'text-rose-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {isOk ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          {isOk ? 'Logrado' : isMissed ? 'Omitida' : 'Ajustar'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                        {item.phoneticNote}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Articulatory Tips & Next Drill */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {result.articulatoryTips.length > 0 && (
              <div className="lg:col-span-7 p-5 bg-slate-50 border border-slate-200 rounded-xl">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">
                  Cómo ajustar lengua, labios y aire
                </h4>
                <ul className="space-y-2.5 text-sm text-slate-700">
                  {result.articulatoryTips.map((tip, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                        0{i + 1}.
                      </span>
                      <span className="leading-relaxed">{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.practiceDrill && (
              <div className="lg:col-span-5 p-5 bg-white border border-slate-200 rounded-xl flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">Ejercicio de refuerzo sugerido</p>
                  <p className="mt-2 font-display text-lg font-semibold text-slate-900 leading-snug">
                    {result.practiceDrill}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onPlayNative(
                        result.practiceDrill,
                        language,
                        'normal',
                        `drill:${language}:${result.practiceDrill}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>Escuchar refuerzo</span>
                  </button>
                  {allowCustomInput && onChangeTargetText && (
                    <button
                      type="button"
                      onClick={() => onChangeTargetText(result.practiceDrill)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-blue-800 transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Practicar esta frase</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
