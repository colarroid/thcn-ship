/* Where an application is in the selection process. Shared by the admin pages and the server. */
export const STATUSES = ['new', 'in_review', 'shortlisted', 'awarded', 'declined'] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_INFO: Record<Status, { label: string; short: string; help: string }> = {
  new: { label: 'New', short: 'New', help: 'Submitted and not looked at yet.' },
  in_review: { label: 'Under review', short: 'In review', help: 'The panel is reading this application.' },
  shortlisted: { label: 'Next phase', short: 'Next phase', help: 'Shortlisted: moved on to the next phase for consideration.' },
  awarded: { label: 'Awarded', short: 'Awarded', help: 'Selected for an award.' },
  declined: { label: 'Declined', short: 'Declined', help: 'Not selected.' },
};

export const isStatus = (v: unknown): v is Status => typeof v === 'string' && (STATUSES as readonly string[]).includes(v);

/* Award places per category (from the scholarship page). */
export const PLACES: Record<string, number> = { fees: 4, laptop: 2, internship: 10 };
