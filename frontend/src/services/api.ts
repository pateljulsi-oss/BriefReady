import type {
  AnalyzeResponse,
  BriefField,
  ChangeRequestExportPayload,
  ClarificationQuestion,
  ClarifyEvaluateRequestPayload,
  ClarifyEvaluateResponsePayload,
  DeliverableItem,
  Finding,
  ScopeCompareRequestPayload,
  ScopeCompareResponsePayload,
} from '../types/analysis';

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
)
  .trim()
  .replace(/\/+$/, '');

const REQUEST_TIMEOUT_MS = 30000;

export class ApiError extends Error {
  status: number;
  isCancelled: boolean;
  constructor(message: string, status = 500, isCancelled = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isCancelled = isCancelled;
  }
}

function buildUnreachableMessage(
  context: 'analyze' | 'pdf' | 'scope' | 'change_request_pdf' = 'analyze'
): string {
  const isLocal =
    API_BASE_URL.includes('127.0.0.1') || API_BASE_URL.includes('localhost');
  if (context === 'pdf' || context === 'change_request_pdf') {
    return isLocal
      ? `Cannot reach the BriefReady backend at ${API_BASE_URL} to generate the PDF. Ensure FastAPI is running in your Backend terminal.`
      : `Cannot reach the BriefReady backend (${API_BASE_URL}) to generate the PDF. Please try again in a moment.`;
  }
  if (context === 'scope') {
    return isLocal
      ? `Cannot reach the BriefReady backend at ${API_BASE_URL} to compare scope changes. Ensure FastAPI is running in your Backend terminal.`
      : `Cannot reach the BriefReady backend (${API_BASE_URL}) to compare scope changes. Please try again in a moment.`;
  }
  return isLocal
    ? `Cannot reach the BriefReady backend server at ${API_BASE_URL}. Make sure FastAPI is running in your Backend terminal.`
    : `Cannot reach the BriefReady backend server (${API_BASE_URL}). Please check your connection and try again, or use Demo mode.`;
}

export async function analyzeRequest(
  requestText: string,
  demoMode = false
): Promise<AnalyzeResponse> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(
    () => controller.abort('timeout'),
    REQUEST_TIMEOUT_MS
  );

  try {
    const response = await fetch(`${API_BASE_URL}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request: requestText, demo_mode: demoMode }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = 'Analysis failed. Please check your input and try again.';
      try {
        const errorData = (await response.json()) as { detail?: string };
        if (errorData.detail) detail = errorData.detail;
      } catch {
        // Non-JSON error body
      }
      throw new ApiError(detail, response.status);
    }

    return (await response.json()) as AnalyzeResponse;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'Analysis timed out after 30 seconds. Your request text has been preserved—please try again.',
        504
      );
    }
    throw new ApiError(buildUnreachableMessage('analyze'), 0);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function analyzeRequestStream(
  requestText: string,
  demoMode: boolean,
  onProgress: (stage: string, message: string) => void,
  externalSignal?: AbortSignal
): Promise<AnalyzeResponse> {
  const controller = new AbortController();
  let abortReason: 'timeout' | 'user' | null = null;

  const onExternalAbort = () => {
    abortReason = 'user';
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new ApiError('Analysis cancelled. Your request text has been preserved.', 0, true);
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = globalThis.setTimeout(() => {
    abortReason = 'timeout';
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    onProgress('connecting', 'Sending request to BriefReady backend...');
    const response = await fetch(`${API_BASE_URL}/analyze/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request: requestText, demo_mode: demoMode }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = 'Analysis failed. Please check your input and try again.';
      try {
        const errorData = (await response.json()) as { detail?: string };
        if (errorData.detail) detail = errorData.detail;
      } catch {
        // Non-JSON error body
      }
      throw new ApiError(detail, response.status);
    }

    if (!response.body) {
      return await analyzeRequest(requestText, demoMode);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: AnalyzeResponse | null = null;

    const processBlock = (block: string) => {
      const dataLines = block
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => line.slice(6));

      if (dataLines.length === 0) return;

      let payload: {
        type: 'progress' | 'complete' | 'error';
        stage?: string;
        message?: string;
        result?: AnalyzeResponse;
        status?: number;
        detail?: string;
      };
      try {
        payload = JSON.parse(dataLines.join('\n'));
      } catch {
        throw new ApiError(
          'Received an unexpected response format from the BriefReady backend.',
          502
        );
      }

      if (payload.type === 'progress' && payload.message) {
        onProgress(payload.stage ?? 'working', payload.message);
      } else if (payload.type === 'error') {
        throw new ApiError(
          payload.detail || 'Analysis failed.',
          payload.status ?? 502
        );
      } else if (payload.type === 'complete' && payload.result) {
        finalResult = payload.result;
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        processBlock(block);
      }
    }

    buffer = (buffer + decoder.decode()).replace(/\r\n/g, '\n');
    if (buffer.trim()) {
      for (const block of buffer.split('\n\n')) {
        if (block.trim()) processBlock(block);
      }
    }

    if (!finalResult) {
      throw new ApiError(
        'The stream ended before returning verified results. Your input has been preserved—please retry.',
        502
      );
    }

    return finalResult;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (abortReason === 'user') {
        throw new ApiError(
          'Analysis cancelled. Your request text has been preserved.',
          0,
          true
        );
      }
      throw new ApiError(
        'Analysis timed out after 30 seconds. Your request text has been preserved—please try again.',
        504
      );
    }
    throw new ApiError(buildUnreachableMessage('analyze'), 0);
  } finally {
    globalThis.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function evaluateClarificationOnServer(
  payload: ClarifyEvaluateRequestPayload
): Promise<ClarifyEvaluateResponsePayload> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort('timeout'), 10000);

  try {
    const response = await fetch(`${API_BASE_URL}/clarify/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = 'Could not evaluate clarification response.';
      try {
        const errorData = (await response.json()) as { detail?: string };
        if (errorData.detail) detail = errorData.detail;
      } catch {
        // Ignore non-JSON
      }
      throw new ApiError(detail, response.status);
    }

    return (await response.json()) as ClarifyEvaluateResponsePayload;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError('Backend clarification evaluator is unreachable.', 0);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function compareScopeChanges(
  payload: ScopeCompareRequestPayload
): Promise<ScopeCompareResponsePayload> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort('timeout'), 15000);

  try {
    const response = await fetch(`${API_BASE_URL}/scope/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = 'Scope comparison failed. Please check your message and try again.';
      try {
        const errorData = (await response.json()) as { detail?: string };
        if (errorData.detail) detail = errorData.detail;
      } catch {
        // Ignore non-JSON
      }
      throw new ApiError(detail, response.status);
    }

    return (await response.json()) as ScopeCompareResponsePayload;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'Scope comparison timed out. Your message has been preserved—please try again.',
        504
      );
    }
    throw new ApiError(buildUnreachableMessage('scope'), 0);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export interface PdfExportPayload {
  original_request: string;
  mode_label: string;
  resolved_count: number;
  total_count: number;
  version_label: string | null;
  confirmed: Finding[];
  unclear: Finding[];
  missing: Finding[];
  questions: ClarificationQuestion[];
  brief_fields: BriefField[];
  deliverables: DeliverableItem[];
}

export async function downloadBriefPdf(payload: PdfExportPayload): Promise<Blob> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort('timeout'), 20000);

  try {
    const response = await fetch(`${API_BASE_URL}/export/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = 'Could not generate PDF brief.';
      try {
        const errorData = (await response.json()) as { detail?: string };
        if (errorData.detail) detail = errorData.detail;
      } catch {
        // Ignore
      }
      throw new ApiError(detail, response.status);
    }

    return await response.blob();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('PDF export timed out. Please try again.', 504);
    }
    throw new ApiError(buildUnreachableMessage('pdf'), 0);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function downloadChangeRequestPdf(
  payload: ChangeRequestExportPayload
): Promise<Blob> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort('timeout'), 20000);

  try {
    const response = await fetch(`${API_BASE_URL}/export/change-request/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = 'Could not generate Change Request PDF.';
      try {
        const errorData = (await response.json()) as { detail?: string };
        if (errorData.detail) detail = errorData.detail;
      } catch {
        // Ignore
      }
      throw new ApiError(detail, response.status);
    }

    return await response.blob();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Change Request PDF export timed out. Please try again.', 504);
    }
    throw new ApiError(buildUnreachableMessage('change_request_pdf'), 0);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
}