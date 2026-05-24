import { useCallback, useRef, useState } from 'react';
import type { TrainingProgressEvent } from '../types';

interface UseSSEOptions {
  onEvent: (event: TrainingProgressEvent) => void;
  onComplete: () => void;
  onError: (err: Error) => void;
}

interface SSEState {
  isConnected: boolean;
  isComplete: boolean;
  hasError: boolean;
  errorMessage: string | null;
}

export function useSSE({ onEvent, onComplete, onError }: UseSSEOptions) {
  const cancelRef = useRef<(() => void) | null>(null);
  const [state, setState] = useState<SSEState>({
    isConnected: false,
    isComplete: false,
    hasError: false,
    errorMessage: null,
  });

  const start = useCallback(
    async (url: string, body: Record<string, unknown>) => {
      setState({ isConnected: true, isComplete: false, hasError: false, errorMessage: null });

      let cancelled = false;

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

        if (!response.ok) {
          const errText = await response.text();
          throw new Error(errText || `HTTP ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error('No response body stream');

        const decoder = new TextDecoder();
        let buffer = '';

        cancelRef.current = () => {
          cancelled = true;
          reader.cancel();
          setState((s) => ({ ...s, isConnected: false }));
        };

        const pump = async () => {
          while (!cancelled) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || trimmed.startsWith(':')) continue; // heartbeat

              if (trimmed.startsWith('data: ')) {
                const data = trimmed.slice(6).trim();
                if (data === '[DONE]') continue;

                try {
                  const parsed: TrainingProgressEvent = JSON.parse(data);
                  onEvent(parsed);

                  if (parsed.type === 'complete') {
                    setState({ isConnected: false, isComplete: true, hasError: false, errorMessage: null });
                    onComplete();
                    return;
                  }

                  if (parsed.type === 'error') {
                    const errMsg = parsed.message ?? 'Training failed';
                    setState({ isConnected: false, isComplete: false, hasError: true, errorMessage: errMsg });
                    onError(new Error(errMsg));
                    return;
                  }
                } catch {
                  // silently skip malformed lines
                }
              }
            }
          }

          if (!cancelled) {
            setState({ isConnected: false, isComplete: true, hasError: false, errorMessage: null });
            onComplete();
          }
        };

        await pump();
      } catch (err) {
        if (!cancelled) {
          const errMsg = err instanceof Error ? err.message : String(err);
          setState({ isConnected: false, isComplete: false, hasError: true, errorMessage: errMsg });
          onError(err instanceof Error ? err : new Error(errMsg));
        }
      }
    },
    [onEvent, onComplete, onError]
  );

  const cancel = useCallback(() => {
    if (cancelRef.current) {
      cancelRef.current();
      cancelRef.current = null;
    }
  }, []);

  return { start, cancel, ...state };
}
