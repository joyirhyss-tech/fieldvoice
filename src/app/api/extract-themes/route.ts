/**
 * Theme Extraction API
 *
 * V1: Rules-based keyword clustering from survey responses.
 * Reuses CATEGORY_KEYWORDS from synthesis engine and URGENCY_KEYWORDS from scoring.
 *
 * POST /api/extract-themes
 * Body: { campaignId: string }
 * Returns: { themes: ThemeAggregate[] }
 */

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Category keywords (mirrored from synthesis.ts to avoid client import in server route)
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  operations: ['reporting', 'report', 'template', 'data', 'format', 'duplicate', 'process', 'intake', 'form', 'system', 'workflow', 'handoff', 'friction'],
  culture: ['coaching', 'morale', 'culture', 'excluded', 'heard', 'inclusion', 'trust', 'safe', 'wellbeing', 'well-being', 'burnout', 'recognition', 'community'],
  staffing: ['staffing', 'coverage', 'hiring', 'staff', 'capacity', 'workload', 'overtime', 'shortage', 'vacancy', 'retention'],
  compliance: ['compliance', 'regulation', 'funder', 'accreditation', 'audit', 'mandate', 'policy', 'safety'],
  communication: ['communication', 'meeting', 'agenda', 'action log', 'inconsistent', 'unclear', 'update', 'visibility', 'leadership'],
};

// Urgency patterns for severity scoring
const URGENCY_PATTERNS = [
  { pattern: /\b(unsafe|danger|harass|abuse|threaten|crisis|harm|violence)\b/i, severity: 'critical' as const },
  { pattern: /\b(mandatory\s*report|mandated\s*report|child\s*abuse|sexual)\b/i, severity: 'critical' as const },
  { pattern: /\b(discriminat|exclud|retaliat|hostile|intimidat|bully)\b/i, severity: 'high' as const },
  { pattern: /\b(burn\s*out|burnout|quit|resign|leave|turnover)\b/i, severity: 'high' as const },
  { pattern: /\b(urgent|immediate|critical|emergency)\b/i, severity: 'high' as const },
  { pattern: /\b(concern|worried|problem|frustrat|overwhelm)\b/i, severity: 'medium' as const },
  { pattern: /\b(suggest|idea|wish|hope|could\s*we)\b/i, severity: 'low' as const },
];

interface ResponseRow {
  text_response: string | null;
  follow_up_response: string | null;
  anything_else: string | null;
}

interface ExtractedTheme {
  theme: string;
  frequency: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  department: string;
}

function extractThemesFromResponses(responses: ResponseRow[]): ExtractedTheme[] {
  // Collect all text from responses
  const texts: string[] = [];
  for (const r of responses) {
    if (r.text_response) texts.push(r.text_response);
    if (r.follow_up_response) texts.push(r.follow_up_response);
    if (r.anything_else) texts.push(r.anything_else);
  }

  if (texts.length === 0) return [];

  // Count keyword category hits across all responses
  const categoryHits: Record<string, { count: number; phrases: Set<string>; maxSeverity: string }> = {};

  for (const text of texts) {
    const lower = text.toLowerCase();

    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      for (const keyword of keywords) {
        if (lower.includes(keyword)) {
          if (!categoryHits[category]) {
            categoryHits[category] = { count: 0, phrases: new Set(), maxSeverity: 'low' };
          }
          categoryHits[category].count++;
          categoryHits[category].phrases.add(keyword);
        }
      }
    }
  }

  // Determine severity from urgency patterns
  for (const text of texts) {
    for (const { pattern, severity } of URGENCY_PATTERNS) {
      if (pattern.test(text)) {
        // Find which category this text belongs to
        const lower = text.toLowerCase();
        for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
          if (keywords.some((kw) => lower.includes(kw)) && categoryHits[category]) {
            const severityRank = { low: 0, medium: 1, high: 2, critical: 3 };
            if (severityRank[severity] > severityRank[categoryHits[category].maxSeverity as keyof typeof severityRank]) {
              categoryHits[category].maxSeverity = severity;
            }
          }
        }
      }
    }
  }

  // Build theme list from category hits
  const themes: ExtractedTheme[] = [];
  for (const [category, data] of Object.entries(categoryHits)) {
    if (data.count === 0) continue;

    // Create a human-readable theme name from top phrases
    const topPhrases = Array.from(data.phrases).slice(0, 3).join(', ');
    const categoryLabel = category.charAt(0).toUpperCase() + category.slice(1);

    themes.push({
      theme: `${categoryLabel}: ${topPhrases}`,
      frequency: data.count,
      severity: data.maxSeverity as 'low' | 'medium' | 'high' | 'critical',
      department: category,
    });
  }

  // Sort by frequency descending
  themes.sort((a, b) => b.frequency - a.frequency);

  return themes;
}

export async function POST(req: Request) {
  try {
    const { campaignId } = await req.json();

    if (!campaignId) {
      return NextResponse.json({ error: 'campaignId is required' }, { status: 400 });
    }

    // Use service-level client for server-side data access
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Fetch all responses for this campaign
    const { data: responses, error } = await supabase
      .from('survey_responses')
      .select('text_response, follow_up_response, anything_else')
      .eq('campaign_id', campaignId);

    if (error) {
      console.error('[extract-themes] Supabase query failed:', error.message);
      return NextResponse.json({ error: 'Failed to fetch responses' }, { status: 500 });
    }

    if (!responses || responses.length === 0) {
      return NextResponse.json({ themes: [], message: 'No responses found for this campaign' });
    }

    const themes = extractThemesFromResponses(responses as ResponseRow[]);

    return NextResponse.json({
      themes,
      responseCount: responses.length,
      extractedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[extract-themes] Unexpected error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
