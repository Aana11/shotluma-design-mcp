/**
 * Collaboration state shared by Studio and the AI client, persisted in .shotluma/collab.json.
 *
 * The user's choices and comments made in Studio are written here and stay available to any
 * later tool call (get_studio_feedback), whatever MCP client is used. Nothing relies on the client
 * being notified: the user presses "Continue with AI" in Studio (or just tells the assistant), and
 * the assistant reads the open items.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { newId } from '../engine/ids.js'
import { META_DIR, writeJsonAtomic } from '../project/store.js'

export const FEEDBACK_KINDS = ['comment', 'select', 'mix', 'reject', 'adjust', 'authorize', 'screen-display', 'restore', 'continue'] as const

export const FeedbackItem = z.object({
  id: z.string(),
  at: z.string(),
  author: z.enum(['user', 'ai']),
  kind: z.enum(FEEDBACK_KINDS),
  text: z.string().max(4000),
  pageId: z.string().optional(),
  round: z.string().optional(),
  candidateIds: z.array(z.string()).max(10).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  /** open = waiting for the assistant; acknowledged = seen; resolved = done (with a note). */
  status: z.enum(['open', 'acknowledged', 'resolved']).default('open'),
  /** true once the user handed the open items to the assistant ("Continue with AI"). */
  handedOff: z.boolean().default(false),
  resolution: z.object({ at: z.string(), by: z.enum(['user', 'ai']), note: z.string().max(1000).optional() }).optional(),
  designRevision: z.number().int().optional(),
})
export type FeedbackItem = z.infer<typeof FeedbackItem>

export const CollabState = z.object({
  version: z.literal(1),
  revision: z.number().int().min(0),
  updatedAt: z.string(),
  feedback: z.array(FeedbackItem).max(2000),
})
export type CollabState = z.infer<typeof CollabState>

const fileOf = (projectDir: string) => path.join(projectDir, META_DIR, 'collab.json')

export async function readCollab(projectDir: string): Promise<CollabState> {
  try {
    const parsed = CollabState.safeParse(JSON.parse(await fs.readFile(fileOf(projectDir), 'utf8')))
    if (parsed.success) return parsed.data
  } catch {
    // none yet
  }
  return { version: 1, revision: 0, updatedAt: new Date(0).toISOString(), feedback: [] }
}

export async function writeCollab(projectDir: string, state: CollabState): Promise<void> {
  await fs.mkdir(path.join(projectDir, META_DIR), { recursive: true })
  state.revision += 1
  state.updatedAt = new Date().toISOString()
  // Keep the file bounded: drop the oldest resolved items first.
  while (state.feedback.length > 1500) {
    const index = state.feedback.findIndex((item) => item.status === 'resolved')
    state.feedback.splice(index >= 0 ? index : 0, 1)
  }
  await writeJsonAtomic(fileOf(projectDir), state)
}

export function newFeedback(input: Omit<FeedbackItem, 'id' | 'at' | 'status' | 'handedOff'> & Partial<Pick<FeedbackItem, 'status' | 'handedOff'>>): FeedbackItem {
  return FeedbackItem.parse({ id: newId('fb'), at: new Date().toISOString(), ...input })
}

/** One plain sentence the user can paste into any assistant to continue. */
export const continuePhrase = (projectName: string, projectPath: string) =>
  `Continue the ShotLuma design "${projectName}" (${projectPath}): read my Studio feedback with get_studio_feedback and apply it.`
