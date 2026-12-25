import type { RecordBatchSchema } from '@coderscreen/api/schema/assessment';
import { useEffect, useMemo } from 'react';
import { type SendResult, SessionRecorder } from '@/lib/sessionRecorder';
import { apiClient } from '@/query/client';

// Browsers finish `keepalive` requests after the page closes, but refuse more
// than 64 KB of them at a time.
const MAX_KEEPALIVE_BYTES = 60_000;

/**
 * Records the attempt while `active`: tab switches and pastes here, answers
 * and everything else through the returned recorder.
 */
export function useSessionRecorder(subId: string, token: string, active: boolean) {
  const recorder = useMemo(() => {
    if (!active) return null;
    return new SessionRecorder(
      async (batch: RecordBatchSchema, { keepalive }): Promise<SendResult> => {
        const isSmall = () =>
          new TextEncoder().encode(JSON.stringify(batch)).byteLength < MAX_KEEPALIVE_BYTES;
        const response = await apiClient.assessments[':subId'].take.recording.$post(
          { param: { subId }, query: { token }, json: batch },
          { init: { keepalive: keepalive && isSmall() } }
        );
        if (response.ok) return 'sent';
        const status: number = response.status;
        if (status === 400 || status === 413) return 'rejected';
        return status === 401 || status === 409 ? 'stop' : 'retry';
      }
    );
  }, [subId, token, active]);

  useEffect(() => {
    if (!recorder) return;
    recorder.event({ type: 'join' });
    // Opened in a background tab.
    if (document.hidden) recorder.event({ type: 'blur' });

    const handleVisibility = () => {
      recorder.event({ type: document.hidden ? 'blur' : 'focus' });
      // It may be about to close.
      if (document.hidden) recorder.flush();
    };
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const chars = event.clipboardData?.getData('text/plain').length ?? 0;
      if (chars > 0 && target?.closest('.cm-editor, textarea')) {
        recorder.event({ type: 'paste', chars });
      }
    };
    const handlePageHide = () => recorder.flush();

    document.addEventListener('visibilitychange', handleVisibility);
    // Capture phase, because the editor handles pastes itself.
    window.addEventListener('paste', handlePaste, true);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('paste', handlePaste, true);
      window.removeEventListener('pagehide', handlePageHide);
      recorder.flush();
    };
  }, [recorder]);

  return recorder;
}
