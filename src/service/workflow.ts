import type { Page, Project } from '../engine/schema.js'
import { DesignError } from '../errors.js'

export function activeCandidates(project: Project): Page[] {
  const round = project.workflow?.round
  return round ? project.pages.filter((page) => page.preview?.candidate?.round === round && page.preview.candidate.status !== 'rejected') : []
}

export const isInteractive = (project: Project) => Boolean(project.workflow && project.workflow.mode !== 'fast')

export function workflowInfo(project: Project, previewsReady = false) {
  const workflow = project.workflow
  previewsReady ||= workflow?.previewRevision === project.revision
  const candidates = activeCandidates(project)
  const decision = workflow?.decision && project.pages.some((page) => page.id === workflow.decision?.pageId) ? workflow.decision : undefined
  const interactive = isInteractive(project)
  const requiresUserDecision = interactive && !decision
  const workflowStage = requiresUserDecision
    ? candidates.length ? previewsReady ? 'awaiting_selection' : 'candidates_ready' : 'brief_ready'
    : interactive && !decision?.promoted ? 'direction_confirmed'
      : workflow?.exportedRevision === project.revision ? 'exported'
        : workflow?.validatedRevision === project.revision ? 'validated'
          : project.pages.some((page) => !page.preview && page.layers.length > 0) ? 'refining' : 'brief_ready'
  const nextActions = requiresUserDecision
    ? candidates.length ? previewsReady ? ['choose_in_chat', 'open_studio', 'mix_candidates', 'delegate_choice'] : ['render_preview']
      : workflow?.mode === 'guided' ? ['clarify_key_preferences', 'generate_candidates'] : ['import_assets_if_needed', 'generate_candidates']
    : interactive && !decision?.promoted ? ['promote_selected_candidate']
      : workflowStage === 'exported' ? ['open_project', 'open_studio'] : ['refine_if_needed', 'validate_design', 'export_design']
  return {
    workflowMode: workflow?.mode ?? 'fast',
    workflowManaged: Boolean(workflow),
    workflowStage,
    requiresUserDecision,
    candidateCount: candidates.length,
    activeCandidateIds: candidates.map((page) => page.id),
    nextActions,
    studioRecommendation: {
      offer: Boolean(workflow) && (!decision || previewsReady || workflowStage === 'exported'),
      launch: 'on_request',
      purpose: 'Compare previews, pick or mix options, and edit visually.',
      alternative: 'Choose, mix, adjust or delegate in chat. After Studio, return to chat and say Continue.',
    },
    designDecisionSummary: decision ?? (project.visualSystem ? {
      source: 'visual_system',
      status: project.visualSystem.status,
      styles: project.visualSystem.styles,
      art: project.visualSystem.art ?? null,
    } : null),
  }
}

export function checkWorkflowExport(project: Project, pages: Page[]) {
  if (!isInteractive(project)) return
  const decision = project.workflow?.decision
  const selected = project.pages.find((page) => page.id === decision?.pageId && !page.preview)
  if (!decision?.promoted || !selected) {
    throw new DesignError('DESIGN_DECISION_REQUIRED', 'Choose a candidate in Studio or chat, or explicitly delegate the choice, then promote the confirmed candidate before final export.', workflowInfo(project))
  }
  if (pages.some((page) => page.preview)) {
    throw new DesignError('CANDIDATE_PREVIEW_ONLY', 'Use render_preview for candidates. Final export accepts formal design pages.', workflowInfo(project))
  }
}
