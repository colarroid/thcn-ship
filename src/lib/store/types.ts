import type { Status } from '@/lib/status';
import type { Answers } from '@/lib/form/rules';

/* A stored document. provider 'cloudinary' in production, 'local' in local test mode. */
export type StoredFile = {
  provider: 'cloudinary' | 'local';
  name: string;          /* the applicant's file name */
  bytes: number;
  format: string;        /* jpg | png | pdf */
  mime: string;
  publicId?: string;     /* cloudinary */
  resourceType?: string; /* cloudinary: image | raw */
  path?: string;         /* local: relative to .data/uploads */
};

export type ApplicationSummary = {
  id: string;
  ref: string;
  status: Status;
  createdAt: string;
  updatedAt: string;
  fullName: string;
  email: string;
  phone: string;
  level: string;
  faculty: string;
  department: string;
  opportunities: string[];   /* in the applicant's order of preference */
  awardedCategory: string | null;
};

export type Application = ApplicationSummary & {
  answers: Answers;
  files: Record<string, StoredFile>;
  emailSent: boolean;
};

export type ApplicationEvent = {
  id: string;
  createdAt: string;
  actor: string;          /* admin email, or 'applicant' / 'system' */
  kind: 'created' | 'status' | 'note' | 'email';
  fromStatus: Status | null;
  toStatus: Status | null;
  body: string | null;
};

export type NewApplication = {
  answers: Answers;
  files: Record<string, StoredFile>;
  keys: { email: string; phone: string; matric: string; jamb: string };
};

export type ListQuery = {
  q?: string;
  status?: Status | '';
  category?: string;
  level?: string;
  sort?: 'newest' | 'oldest' | 'name';
  page?: number;
  pageSize?: number;
};

export type Admin = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  active: boolean;
  lastLoginAt: string | null;
};

export class DuplicateApplicationError extends Error {
  constructor() { super('An application with these details already exists.'); }
}

export interface Store {
  isDuplicate(keys: NewApplication['keys']): Promise<boolean>;
  createApplication(app: NewApplication): Promise<{ id: string; ref: string }>;
  markEmailSent(id: string): Promise<void>;
  listApplications(query: ListQuery): Promise<{ rows: ApplicationSummary[]; total: number }>;
  /* every application, without answers or files: for the overview */
  allSummaries(): Promise<ApplicationSummary[]>;
  /* every application in full, in the order of the query: for the export */
  exportApplications(query: ListQuery): Promise<Application[]>;
  getApplication(ref: string): Promise<{ app: Application; events: ApplicationEvent[] } | null>;
  setStatus(ref: string, to: Status, actor: string, note: string | null, awardedCategory: string | null): Promise<void>;
  addNote(ref: string, actor: string, note: string): Promise<void>;

  getAdminByEmail(email: string): Promise<Admin | null>;
  getAdminById(id: string): Promise<Admin | null>;
  touchAdminLogin(id: string): Promise<void>;
}
