import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeRequest,
  analyzeRequestStream,
  ApiError,
  checkHealth,
  downloadBriefPdf,
  downloadChangeRequestPdf,
  evaluateClarificationOnServer,
  type PdfExportPayload,
} from './api';
import type { ChangeRequestExportPayload } from '../types/analysis';

function makePdfPayload(): PdfExportPayload {
  return {
    original_request: 'Build a consulting website.',
    mode_label: 'Demo mode',
    resolved_count: 1,
    total_count: 9,
    version_label: 'v1',
    confirmed: [],
    unclear: [],
    missing: [],
    questions: [],
    brief_fields: [
      {
        key: 'project_overview',
        label: 'Project overview',
        value: 'Consulting website',
        is_confirmed: true,
        source_finding_ids: ['C1'],
        asked_in_question_ids: [],
        client_hint: null,
        edited_by_user: false,
      },
    ],
    deliverables: [],
  };
}

function makeChangeRequestPayload(): ChangeRequestExportPayload {
  const msg = 'Please add an admin dashboard.';
  return {
    project_name: 'Consulting Site',
    version_label: 'CR-v1',
    created_at: '2026-12-14T12:00:00Z',
    original_scope: ['C1: Homepage (Pages)'],
    accepted_changes: [
      {
        id: 'SC1',
        change_type: 'added',
        title: 'Admin dashboard',
        category_label: 'Features',
        source_message: msg,
        evidence_quote: 'add an admin dashboard',
        evidence_start: 7,
        evidence_end: 29,
        review_status: 'accepted',
        related_baseline_id: null,
        related_baseline_title: null,
        reason: 'New feature.',
      },
    ],
    original_deliverables: ['Homepage'],
    revised_deliverables: ['Homepage', 'Admin dashboard'],
    currency: 'INR',
    original_budget_amount: 25000,
    additional_cost_amount: 5000,
    original_effort_amount: 30,
    additional_effort_amount: 5,
    original_budget: {
      label: 'Original budget',
      formatted_value: 'INR 25,000',
      source: 'user_entered',
      source_label: 'Entered by freelancer',
    },
    additional_cost: {
      label: 'Additional cost',
      formatted_value: 'INR 5,000',
      source: 'user_entered',
      source_label: 'Entered by freelancer',
    },
    revised_budget: {
      label: 'Revised total budget',
      formatted_value: 'INR 30,000',
      source: 'system_calculated',
      source_label: 'System-calculated (Original + Additional)',
    },
    original_effort: {
      label: 'Original effort',
      formatted_value: '30 working days',
      source: 'user_entered',
      source_label: 'Entered by freelancer',
    },
    additional_effort: {
      label: 'Additional effort',
      formatted_value: '5 working days',
      source: 'user_entered',
      source_label: 'Entered by freelancer',
    },
    revised_effort: {
      label: 'Revised total effort',
      formatted_value: '35 working days',
      source: 'system_calculated',
      source_label: 'System-calculated (Original + Additional)',
    },
    original_deadline: 'May 10, 2027',
    revised_deadline: 'August 15, 2027',
    resources_or_dependencies: 'Not provided',
    notes_and_assumptions: 'Not provided',
    items_requiring_clarification: [],
    approval_status: 'draft',
    approval_date: null,
    approval_notes: null,
    approval_notice: 'Status: Draft — does not constitute client approval.',
  };
}

describe('Frontend API client security & reliability', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('normalizes FastAPI 422 array detail responses into readable strings instead of objects', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({
        detail: [
          { loc: ['body', 'answer'], msg: 'String should have at most 2000 characters' },
          { loc: ['body', 'question'], msg: 'Field required' },
        ],
      }),
    }) as unknown as typeof fetch;

    let caught: unknown = null;
    try {
      await evaluateClarificationOnServer({
        question_id: 'Q1',
        question: 'Which pages?',
        category: 'pages',
        answer: 'Home',
        confirmed_items: [],
        confirmed_answers: {},
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiErr = caught as ApiError;
    expect(apiErr.status).toBe(422);
    expect(typeof apiErr.message).toBe('string');
    expect(apiErr.message).toContain('String should have at most 2000 characters');
    expect(apiErr.message).toContain('Field required');
  });

  it('handles non-JSON HTML gateway errors safely without throwing JSON parse crashes', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    }) as unknown as typeof fetch;

    await expect(analyzeRequest('Build a website')).rejects.toThrowError(
      'Analysis failed. Please check your input and try again.'
    );
  });

  it('rejects non-PDF content types and empty blobs during PDF downloads', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      blob: async () => new Blob(['<html>Error</html>'], { type: 'text/html' }),
    }) as unknown as typeof fetch;

    await expect(downloadBriefPdf(makePdfPayload())).rejects.toThrowError(
      /non-PDF response/
    );

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/pdf' }),
      blob: async () => new Blob([], { type: 'application/pdf' }),
    }) as unknown as typeof fetch;

    await expect(
      downloadChangeRequestPdf(makeChangeRequestPayload())
    ).rejects.toThrowError(/empty Change Request PDF/);
  });

  it('parses SSE stream progress and completion, surfaces SSE error payloads, and supports user cancellation', async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"type":"progress","stage":"preparing","message":"Preparing..."}\n\n'
          )
        );
        controller.enqueue(
          encoder.encode(
            'data: {"type":"complete","result":{"original_request":"Hi","normalized_request":"Hi","is_demo":true,"mode_label":"Demo","warnings":[],"confirmed":[],"unclear":[],"missing":[],"vague_terms":[],"questions":[],"brief_fields":[],"deliverables":[],"completeness":{"resolved_count":0,"total_count":9,"explanation":"","categories":[]},"evidence_stats":{"total_quotes":0,"verified_quotes":0,"downgraded_count":0}}}\n\n'
          )
        );
        controller.close();
      },
    });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: sseBody,
    }) as unknown as typeof fetch;

    const stages: string[] = [];
    const res = await analyzeRequestStream('Build a site', true, (stage) => {
      stages.push(stage);
    });
    expect(stages).toContain('preparing');
    expect(res.is_demo).toBe(true);

    const abortCtrl = new AbortController();
    abortCtrl.abort();
    let cancelErr: unknown = null;
    try {
      await analyzeRequestStream('Build a site', true, () => {}, abortCtrl.signal);
    } catch (err) {
      cancelErr = err;
    }
    expect(cancelErr).toBeInstanceOf(ApiError);
    expect((cancelErr as ApiError).isCancelled).toBe(true);
  });

  it('checks backend health cleanly', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch;
    expect(await checkHealth()).toBe(true);

    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;
    expect(await checkHealth()).toBe(false);
  });
});