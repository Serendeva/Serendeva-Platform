import {
  eventSuggestionsBodySchema,
  type CalendarEvent,
  type OutfitResponse,
} from '@serendeva/types';
import { fail, ok, respond, type FakeResponse } from './http';

/** What `POST /outfits/suggestions/event` reads and changes in the fake backend's state. */
export interface EventSuggestionsWorld {
  events: CalendarEvent[];
  suggestions: { outfits: OutfitResponse[] };
  /** The run for an event: still being made (202), finished with these, or finished and empty. */
  eventSuggestions: {
    mode: 'ready' | 'generating' | 'empty';
    outfits: OutfitResponse[];
  };
}

/** The job the 202 answer names while the suggestions for an event are being made. */
export const EVENT_SUGGESTIONS_JOB_ID = 'job_evt_1';

/** Two suggestions for an evening event, made from the same pieces as the first seeded outfit. */
export function eventSuggestionsFrom(
  outfits: readonly OutfitResponse[],
): OutfitResponse[] {
  const [template] = outfits;
  if (!template) throw new Error('There is no outfit to copy from');
  return [
    {
      ...template,
      id: 'out_evt_blazer',
      name: 'Navy blazer',
      occasion: 'CASUAL_OUTING',
      matchScore: 88.1,
      isSaved: false,
      reasoning: 'Light layers for a mild, dry evening.',
    },
    {
      ...template,
      id: 'out_evt_knit',
      name: 'Soft knit',
      occasion: 'CASUAL_OUTING',
      matchScore: 81.4,
      isSaved: false,
      reasoning: null,
    },
  ];
}

/** `POST /outfits/suggestions/event`; null when the request is not that route. */
export function routeEventSuggestions(
  world: EventSuggestionsWorld,
  method: string,
  path: string,
  body: unknown,
): FakeResponse | null {
  if (method !== 'POST' || path !== '/outfits/suggestions/event') return null;
  const input = eventSuggestionsBodySchema.safeParse(body);
  if (!input.success) {
    return fail(400, 'VALIDATION_ERROR', 'Validation failed');
  }
  if (!world.events.some(event => event.id === input.data.calendarEventId)) {
    return fail(404, 'CALENDAR_EVENT_NOT_FOUND', 'Calendar event not found');
  }
  const { mode, outfits } = world.eventSuggestions;
  if (mode === 'generating') {
    return respond(202, {
      success: true,
      data: { jobId: EVENT_SUGGESTIONS_JOB_ID },
    });
  }
  if (mode === 'empty') return ok([]);
  // The finished suggestions are the person's own outfits, so `POST /schedule` can find them.
  const known = new Set(world.suggestions.outfits.map(outfit => outfit.id));
  world.suggestions.outfits = [
    ...world.suggestions.outfits,
    ...outfits.filter(outfit => !known.has(outfit.id)),
  ];
  return ok(outfits);
}
