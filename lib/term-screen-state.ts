export type TermScreenState = 'ready' | 'loading' | 'error' | 'notFound';

export interface TermLoadOutcome {
  termId: string;
  status: 'loaded' | 'error';
}

export interface TermScreenStateInput {
  termId: string;
  hasTerm: boolean;
  targetPackId: string | undefined;
  loadOutcome: TermLoadOutcome | null;
}

export function resolveTermScreenState(input: TermScreenStateInput): TermScreenState {
  if (input.hasTerm) {
    return 'ready';
  }
  if (!input.termId || !input.targetPackId) {
    return 'notFound';
  }
  if (input.loadOutcome && input.loadOutcome.termId === input.termId) {
    return input.loadOutcome.status === 'error' ? 'error' : 'notFound';
  }
  return 'loading';
}
