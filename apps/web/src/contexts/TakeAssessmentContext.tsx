import type { KnownEvent } from '@coderscreen/recording';
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSessionRecorder } from '@/lib/useSessionRecorder';
import {
  useCandidateAssessment,
  useSaveCode,
  useSubmitAssessment,
} from '@/query/candidateAssessment.query';

type AssessmentData = NonNullable<ReturnType<typeof useCandidateAssessment>['data']>;

// Per-language code buffer. Keyed by questionId then language. Initialized
// lazily — entries for languages the candidate hasn't visited stay missing and
// fall back to the question's resolvedStarterCode at read time.
type CodeBuffers = Record<string, Record<string, string>>;

export type SaveStatus = 'saved' | 'saving' | 'error';

interface TakeAssessmentContextType {
  organizationName: string | null;
  assessment: AssessmentData['assessment'] | undefined;
  submission: AssessmentData['submission'] | undefined;
  // Returns the candidate's current draft for (questionId, currently selected
  // language), falling back to the resolved starter for that language.
  getCode: (questionId: string) => string;
  setCode: (questionId: string, code: string) => void;
  // Resets the buffer for (questionId, currently selected language) back to
  // the resolved starter.
  resetCodeToStarter: (questionId: string) => void;
  timeRemainingMs: number | null;
  isExpired: boolean;
  /** 'saved' only when the server has the candidate's latest edits. */
  saveStatus: SaveStatus;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  subId: string;
  token: string;
  saveCurrentCode: () => Promise<void>;
  /** Adds something to the attempt's recording. */
  recordEvent: (event: KnownEvent) => void;
}

const TakeAssessmentContext = createContext<TakeAssessmentContextType | undefined>(undefined);

interface TakeAssessmentProviderProps {
  subId: string;
  token: string;
  children: ReactNode;
}

const AUTO_SAVE_DELAY = 3000;
const MAX_SAVE_RETRY_DELAY = 60_000;

// Written answers don't depend on the programming language.
const WRITTEN_KEY = 'written';

// Once the deadline passes the server rejects saves, so the debounced auto-save
// has to be flushed before then or the candidate's last edits are lost. Flush
// with enough margin to cover the debounce plus the round-trip.
const FINAL_SAVE_LEAD_MS = 10_000;

export const TakeAssessmentProvider: React.FC<TakeAssessmentProviderProps> = ({
  subId,
  token,
  children,
}) => {
  const { data, isLoading, isError, error, refetch } = useCandidateAssessment(subId, token);
  const { saveCode: saveCodeMutation } = useSaveCode(subId, token);
  const { submitAssessment } = useSubmitAssessment(subId, token, { silent: true });

  const [codeBuffers, setCodeBuffers] = useState<CodeBuffers>({});
  const [timeRemainingMs, setTimeRemainingMs] = useState<number | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [shouldFinalSave, setShouldFinalSave] = useState(false);
  const finalSaveTriggeredRef = useRef(false);

  const selectedLanguage = data?.submission?.selectedLanguage ?? '';

  // The buffer a question's draft lives in: one per language for code, a
  // single one for written answers.
  const bufferKeyFor = useCallback(
    (questionId: string) => {
      const q = data?.assessment?.questions.find((x) => x.id === questionId) as
        | { kind?: string }
        | undefined;
      return q?.kind === 'written' ? WRITTEN_KEY : selectedLanguage;
    },
    [data?.assessment?.questions, selectedLanguage]
  );

  // Dirty set keyed as `${questionId}::${language}` — auto-save only flushes
  // entries that are still dirty.
  const dirtyRef = useRef<Set<string>>(new Set());
  const inFlightSavesRef = useRef(0);
  const failedSavesRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeBuffersRef = useRef(codeBuffers);
  codeBuffersRef.current = codeBuffers;

  const recorder = useSessionRecorder(subId, token, data?.submission?.status === 'in_progress');
  const recordEvent = useCallback((event: KnownEvent) => recorder?.event(event), [recorder]);

  // Recorded from the buffers rather than the editor, so typing, resets,
  // restored answers and written answers are all covered the same way.
  useEffect(() => {
    if (!recorder) return;
    for (const [questionId, buffers] of Object.entries(codeBuffers)) {
      for (const [key, text] of Object.entries(buffers))
        recorder.text(`${questionId}:${key}`, text);
    }
  }, [recorder, codeBuffers]);

  const recordedLanguageRef = useRef(selectedLanguage);
  useEffect(() => {
    if (recordedLanguageRef.current && recordedLanguageRef.current !== selectedLanguage) {
      recordEvent({ type: 'language', language: selectedLanguage });
    }
    recordedLanguageRef.current = selectedLanguage;
  }, [selectedLanguage, recordEvent]);

  // Seed each question's buffer for the currently selected language using the
  // server-side state: persisted code if any, else the resolved starter.
  useEffect(() => {
    if (!data?.assessment?.questions) return;

    setCodeBuffers((prev) => {
      let changed = false;
      const next: CodeBuffers = { ...prev };
      for (const q of data.assessment.questions) {
        const key = (q as { kind?: string }).kind === 'written' ? WRITTEN_KEY : selectedLanguage;
        if (!key) continue;
        const existing = next[q.id] ?? {};
        if (existing[key] !== undefined) continue;
        const starter =
          key === WRITTEN_KEY
            ? ''
            : ((q as { resolvedStarterCode?: Record<string, string> }).resolvedStarterCode?.[key] ??
              '');
        // The draft questionSubmission row is pre-created at invite time with
        // an empty `code`, so an empty string means "nothing written yet" —
        // fall back to the resolved starter rather than seeding a blank editor.
        const savedCode = q.questionSubmission?.code;
        const seed = savedCode && savedCode.length > 0 ? savedCode : starter;
        next[q.id] = { ...existing, [key]: seed };
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [data?.assessment?.questions, selectedLanguage]);

  // Timer logic
  useEffect(() => {
    if (!data?.submission?.expiresAt) {
      setTimeRemainingMs(null);
      return;
    }

    if (data.submission.status !== 'in_progress') return;

    const expiresAt = new Date(data.submission.expiresAt).getTime();

    const tick = () => {
      const remaining = expiresAt - Date.now();
      if (remaining <= FINAL_SAVE_LEAD_MS && !finalSaveTriggeredRef.current) {
        finalSaveTriggeredRef.current = true;
        setShouldFinalSave(true);
      }
      if (remaining <= 0) {
        setTimeRemainingMs(0);
        setIsExpired(true);
      } else {
        setTimeRemainingMs(remaining);
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [data?.submission?.expiresAt, data?.submission?.status]);

  const flushDirty = useCallback(async () => {
    // The server files code under the attempt's current language, so a draft in
    // another language waits until the candidate switches back to it.
    const getUnsaved = () =>
      Array.from(dirtyRef.current).filter((key) => {
        const lang = key.split('::')[1];
        return lang === WRITTEN_KEY || lang === selectedLanguage;
      });
    const markSavedIfIdle = () => {
      if (getUnsaved().length === 0 && inFlightSavesRef.current === 0) setSaveStatus('saved');
    };

    const dirty = getUnsaved();
    if (dirty.length === 0) {
      markSavedIfIdle();
      return;
    }

    // Cleared before sending, so an edit made while the save is in flight marks
    // the draft dirty again instead of being forgotten when the save returns.
    for (const key of dirty) dirtyRef.current.delete(key);
    inFlightSavesRef.current += 1;
    setSaveStatus('saving');

    let failed = false;
    const promises = dirty.map((key) => {
      const [questionId, lang] = key.split('::');
      const code = codeBuffersRef.current[questionId]?.[lang] ?? '';
      return saveCodeMutation({
        questionId: questionId as `aq_${string}`,
        code,
      }).catch(() => {
        failed = true;
        dirtyRef.current.add(key);
      });
    });
    await Promise.all(promises);
    inFlightSavesRef.current -= 1;

    if (failed) {
      failedSavesRef.current += 1;
      setSaveStatus('error');
      return;
    }
    failedSavesRef.current = 0;
    markSavedIfIdle();
  }, [saveCodeMutation, selectedLanguage]);

  // Flush the debounced buffer while the deadline is still in the future. Past
  // it every candidate route 400s, so anything unsaved at that point is gone.
  // Declared after flushDirty so the dependency array doesn't reference it
  // before initialization.
  useEffect(() => {
    if (!shouldFinalSave) return;
    flushDirty();
  }, [shouldFinalSave, flushDirty]);

  // On expiration: try to save + submit. Both calls race the server's own
  // expiry check and will 400 once it wins. That is fine: the server scores
  // the attempt from the per-question submissions when it expires it. The
  // refetch is what moves the candidate to the completed screen either way.
  useEffect(() => {
    if (!isExpired) return;

    const handleExpire = async () => {
      try {
        await flushDirty();
        await submitAssessment();
      } catch {
        // Server will also expire it
      }
      refetch();
    };

    handleExpire();
  }, [isExpired, flushDirty, refetch, submitAssessment]);

  // Retry a failed save, waiting longer each time. Past the deadline the server
  // rejects every save, so there is nothing left to retry.
  useEffect(() => {
    if (saveStatus !== 'error' || isExpired) return;
    const delay = Math.min(AUTO_SAVE_DELAY * 2 ** failedSavesRef.current, MAX_SAVE_RETRY_DELAY);
    const timer = setTimeout(flushDirty, delay);
    return () => clearTimeout(timer);
  }, [saveStatus, isExpired, flushDirty]);

  const scheduleSave = useCallback(() => {
    setSaveStatus('saving');
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      flushDirty();
    }, AUTO_SAVE_DELAY);
  }, [flushDirty]);

  const getCode = useCallback(
    (questionId: string) => {
      const key = bufferKeyFor(questionId);
      if (!key) return '';
      const buffer = codeBuffers[questionId]?.[key];
      if (buffer !== undefined) return buffer;
      if (key === WRITTEN_KEY) return '';
      const q = data?.assessment?.questions.find((x) => x.id === questionId);
      const starter =
        (q as { resolvedStarterCode?: Record<string, string> } | undefined)?.resolvedStarterCode?.[
          key
        ] ?? '';
      return starter;
    },
    [codeBuffers, bufferKeyFor, data?.assessment?.questions]
  );

  const setCode = useCallback(
    (questionId: string, code: string) => {
      const key = bufferKeyFor(questionId);
      if (!key) return;
      setCodeBuffers((prev) => ({
        ...prev,
        [questionId]: { ...(prev[questionId] ?? {}), [key]: code },
      }));
      dirtyRef.current.add(`${questionId}::${key}`);
      scheduleSave();
    },
    [scheduleSave, bufferKeyFor]
  );

  const resetCodeToStarter = useCallback(
    (questionId: string) => {
      if (!selectedLanguage) return;
      const q = data?.assessment?.questions.find((x) => x.id === questionId);
      const starter =
        (q as { resolvedStarterCode?: Record<string, string> } | undefined)?.resolvedStarterCode?.[
          selectedLanguage
        ] ?? '';
      setCodeBuffers((prev) => ({
        ...prev,
        [questionId]: { ...(prev[questionId] ?? {}), [selectedLanguage]: starter },
      }));
      dirtyRef.current.add(`${questionId}::${selectedLanguage}`);
      recordEvent({ type: 'reset', key: `${questionId}:${selectedLanguage}` });
      scheduleSave();
    },
    [data?.assessment?.questions, scheduleSave, selectedLanguage, recordEvent]
  );

  const saveCurrentCode = useCallback(async () => {
    recorder?.flush();
    await flushDirty();
  }, [flushDirty, recorder]);

  // Save on beforeunload
  useEffect(() => {
    const handleBeforeUnload = () => {
      flushDirty();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [flushDirty]);

  const value = useMemo(
    () => ({
      organizationName:
        (data as { organizationName?: string | null } | undefined)?.organizationName ?? null,
      assessment: data?.assessment,
      submission: data?.submission,
      getCode,
      setCode,
      resetCodeToStarter,
      timeRemainingMs,
      isExpired,
      saveStatus,
      isLoading,
      isError,
      error,
      refetch,
      subId,
      token,
      saveCurrentCode,
      recordEvent,
    }),
    [
      data,
      getCode,
      setCode,
      resetCodeToStarter,
      timeRemainingMs,
      isExpired,
      saveStatus,
      isLoading,
      isError,
      error,
      refetch,
      subId,
      token,
      saveCurrentCode,
      recordEvent,
    ]
  );

  return <TakeAssessmentContext.Provider value={value}>{children}</TakeAssessmentContext.Provider>;
};

export const useTakeAssessment = () => {
  const context = useContext(TakeAssessmentContext);
  if (context === undefined) {
    throw new Error('useTakeAssessment must be used within a TakeAssessmentProvider');
  }
  return context;
};
