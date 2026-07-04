/**
 * Supabase Mutation Layer
 *
 * All write operations for FieldVoices data.
 * Mirrors the pattern from queries.ts: snake_case DB → camelCase app types.
 *
 * Usage:
 *   import { insertSurveyResponse } from '@/lib/supabase/mutations';
 *   await insertSurveyResponse(supabase, payload);
 */

import { SupabaseClient } from '@supabase/supabase-js';
import type { CampaignDraft, QuestionType, SurveyQuestion } from '../types';

// Use a loosely-typed client for mutations — the generated RLS-aware
// types resolve Insert to `never` when policies restrict access,
// but we still want to attempt the insert and handle errors at runtime.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any>;

// ── Campaigns ───────────────────────────────────────────────

export async function insertCampaign(
  client: Client,
  draft: CampaignDraft,
  orgId: string | null,
  userId: string | null
): Promise<string | null> {
  const { data, error } = await client
    .from('campaigns')
    .insert({
      org_id: orgId,
      intention: draft.intention,
      objective: draft.objective,
      audience: draft.audience,
      statement_of_need: draft.statementOfNeed || '',
      window_start: draft.windowStart,
      window_end: draft.windowEnd,
      status: 'active',
      created_by: userId,
      participant_count: 0,
      response_count: 0,
    })
    .select('id')
    .single();

  if (error) {
    console.error('[mutations] insertCampaign failed:', error.message);
    return null;
  }
  return data?.id ?? null;
}

// ── Survey Questions ────────────────────────────────────────

export async function insertSurveyQuestions(
  client: Client,
  campaignId: string,
  questions: SurveyQuestion[]
): Promise<boolean> {
  const rows = questions
    .filter((q) => q.included)
    .map((q, i) => ({
      campaign_id: campaignId,
      text: q.text,
      type: q.type,
      source: q.source,
      included: true,
      sort_order: i,
      context_trigger: q.contextTrigger ?? null,
      design_note: q.designNote ?? null,
    }));

  const { error } = await client.from('survey_questions').insert(rows);

  if (error) {
    console.error('[mutations] insertSurveyQuestions failed:', error.message);
    return false;
  }
  return true;
}

// ── Survey Responses ────────────────────────────────────────

const PULSE_MAP: Record<string, number> = {
  struggling: 1,
  'getting-by': 2,
  okay: 3,
  good: 4,
  thriving: 5,
};

export interface SurveyResponsePayload {
  campaignId: string;
  questionId: string;
  questionType: QuestionType;
  response: string;
  followUpResponse?: string;
  anythingElse?: string;
  voiceUrl?: string;
  voiceDurationSeconds?: number;
  method?: string;
}

export async function insertSurveyResponse(
  client: Client,
  payload: SurveyResponsePayload
): Promise<boolean> {
  const row: Record<string, unknown> = {
    campaign_id: payload.campaignId,
    question_id: payload.questionId,
    method: payload.method || 'desktop',
    follow_up_response: payload.followUpResponse || null,
    anything_else: payload.anythingElse || null,
    voice_url: payload.voiceUrl || null,
    voice_duration_seconds: payload.voiceDurationSeconds || null,
  };

  // Map response to the correct column based on question type
  switch (payload.questionType) {
    case 'scale':
      row.scale_response = parseInt(payload.response, 10) || null;
      // Scale questions may also have supplemental text
      if (isNaN(Number(payload.response))) {
        row.text_response = payload.response;
      }
      break;
    case 'yes-no':
      row.boolean_response = payload.response === 'Yes';
      break;
    case 'pulse':
      row.pulse_response = PULSE_MAP[payload.response] ?? null;
      break;
    case 'open':
    case 'reflective':
    case 'contextual':
      row.text_response = payload.response;
      break;
    case 'multiple-choice':
      row.choice_response = [payload.response];
      break;
    default:
      row.text_response = payload.response;
  }

  const { error } = await client.from('survey_responses').insert(row);

  if (error) {
    console.error('[mutations] insertSurveyResponse failed:', error.message);
    return false;
  }
  return true;
}

// ── Be Heard ────────────────────────────────────────────────

export async function insertBeHeardRequest(
  client: Client,
  content: string,
  score: number,
  orgId: string | null
): Promise<string | null> {
  const { data, error } = await client
    .from('be_heard_requests')
    .insert({
      org_id: orgId,
      content,
      score,
      // routed_to is set by DB trigger `route_be_heard` based on score
    })
    .select('id')
    .single();

  if (error) {
    console.error('[mutations] insertBeHeardRequest failed:', error.message);
    return null;
  }
  return data?.id ?? null;
}

// ── Theme Aggregates ────────────────────────────────────────

export interface ThemeInput {
  theme: string;
  frequency: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  department: string;
}

export async function upsertThemes(
  client: Client,
  themes: ThemeInput[],
  orgId: string | null,
  campaignId: string | null
): Promise<boolean> {
  const now = new Date().toISOString();
  const rows = themes.map((t) => ({
    org_id: orgId,
    theme: t.theme,
    frequency: t.frequency,
    severity: t.severity,
    department: t.department,
    last_seen: now,
    campaign_id: campaignId,
  }));

  const { error } = await client.from('theme_aggregates').insert(rows);

  if (error) {
    console.error('[mutations] upsertThemes failed:', error.message);
    return false;
  }
  return true;
}

// ── Organizations ───────────────────────────────────────────

export async function createOrganization(
  client: Client,
  name: string,
  slug: string
): Promise<string | null> {
  const { data, error } = await client
    .from('organizations')
    .insert({ name, slug })
    .select('id')
    .single();

  if (error) {
    console.error('[mutations] createOrganization failed:', error.message);
    return null;
  }
  return data?.id ?? null;
}

export async function updateProfileOrg(
  client: Client,
  profileId: string,
  orgId: string,
  role?: string
): Promise<boolean> {
  const update: Record<string, unknown> = {
    org_id: orgId,
    updated_at: new Date().toISOString(),
  };
  if (role) update.role = role;

  const { error } = await client
    .from('profiles')
    .update(update)
    .eq('id', profileId);

  if (error) {
    console.error('[mutations] updateProfileOrg failed:', error.message);
    return false;
  }
  return true;
}
