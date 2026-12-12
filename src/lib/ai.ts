// Single entry point for AI (Anthropic Claude). Phase 4 builds on this.
// Rules: AI never judges, scores, ranks or rejects candidates. It only helps
// with logistics and writing, and a human approves before anything is sent.

export function aiEnabled(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export const AI_MODEL = "claude-sonnet-5-5";
