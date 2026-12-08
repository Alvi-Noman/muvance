import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Muvance To-do (todo.muvance.com): a board per client, works offline */
/* ------------------------------------------------------------------ */

export const todoColors = [
  'blue',
  'violet',
  'pink',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'slate',
] as const;
export type TodoColor = (typeof todoColors)[number];

/** What someone does at Muvance: decides what To-do shows them. Chosen on first use. */
export const jobRoles = ['digital_marketer', 'bde'] as const;
export type JobRole = (typeof jobRoles)[number];

export const jobRoleLabels: Record<JobRole, string> = {
  digital_marketer: 'Digital Marketer',
  bde: 'Business Development Executive',
};

export const todoRoleSchema = z.object({
  jobRole: z.enum(jobRoles),
  /** A manager setting a teammate's role; leave out for your own. */
  userId: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
});
export type TodoRoleInput = z.infer<typeof todoRoleSchema>;

/** How a task comes back after it's ticked off. */
export const todoRepeats = ['none', 'daily', 'weekdays', 'weekly', 'monthly'] as const;
export type TodoRepeat = (typeof todoRepeats)[number];

export const todoRepeatLabels: Record<TodoRepeat, string> = {
  none: 'Does not repeat',
  daily: 'Every day',
  weekdays: 'Every weekday (Sat–Thu)',
  weekly: 'Every week',
  monthly: 'Every month',
};

/** 0 normal, 1 high, 2 urgent. */
export const todoPriorities = [0, 1, 2] as const;
export type TodoPriority = (typeof todoPriorities)[number];

/** Ids are made on the device (so things can be added offline): a UUID or similar. */
const clientId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Invalid id');
const isoDate = z.iso.datetime({ offset: true });

export const todoBoardSchema = z.object({
  id: clientId,
  /** Whose board it is. Managers may write to teammates' boards. */
  ownerId: z.string().regex(/^[a-f\d]{24}$/i),
  name: z.string().trim().min(1).max(80),
  color: z.enum(todoColors),
  /** A short note about the client: brief, links, login hints. */
  note: z.string().max(4000).default(''),
  position: z.number().finite(),
  deleted: z.boolean().default(false),
  /** When it was last changed on a device. The newer change wins. */
  updatedAt: isoDate,
});
export type TodoBoardInput = z.infer<typeof todoBoardSchema>;

export const todoSubtaskSchema = z.object({
  id: clientId,
  title: z.string().trim().min(1).max(300),
  done: z.boolean(),
});
export type TodoSubtask = z.infer<typeof todoSubtaskSchema>;

export const todoItemSchema = z.object({
  id: clientId,
  boardId: clientId,
  title: z.string().trim().min(1).max(500),
  notes: z.string().max(10_000).default(''),
  done: z.boolean(),
  doneAt: isoDate.nullable(),
  priority: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  /** When to do it. With a time (allDay false) you get an alert at that moment. */
  dueAt: isoDate.nullable(),
  allDay: z.boolean(),
  /** Rings like a phone call when its time comes (instead of a short chime). */
  ring: z.boolean().default(false),
  repeat: z.enum(todoRepeats),
  /** When a repeating task was ticked off (it moves to its next time instead of staying done). */
  doneLog: z.array(isoDate).max(100).default([]),
  subtasks: z.array(todoSubtaskSchema).max(50),
  position: z.number().finite(),
  deleted: z.boolean().default(false),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type TodoItemInput = z.infer<typeof todoItemSchema>;

export const todoSyncSchema = z.object({
  /** From the last sync's answer; null for the first one (everything). */
  cursor: z.number().int().nonnegative().nullable(),
  boards: z.array(todoBoardSchema).max(500).default([]),
  items: z.array(todoItemSchema).max(2000).default([]),
});
export type TodoSyncInput = z.infer<typeof todoSyncSchema>;

export interface TodoBoardDto extends TodoBoardInput {
  /** The server's change counter for it (ms). */
  rev: number;
}

export interface TodoItemDto extends TodoItemInput {
  ownerId: string;
  createdBy: string;
  rev: number;
}

export interface TodoPersonDto {
  id: string;
  name: string;
  avatarUrl: string | null;
  jobRole: JobRole | null;
}

export interface TodoSyncResultDto {
  cursor: number;
  /** True: this is everything (replace what's on the device). */
  full: boolean;
  boards: TodoBoardDto[];
  items: TodoItemDto[];
  /** Whose boards this account can see: just you, or the whole team for managers. */
  people: TodoPersonDto[];
  canSeeTeam: boolean;
  /** Your own role; null until you choose one. */
  jobRole: JobRole | null;
}

/** A BDE's CRM work for today, shown read-only in To-do (it's done in the Admin CRM). */
export interface TodoCrmDto {
  /** False when the account can't see leads. */
  available: boolean;
  adminUrl: string;
  followUps: {
    id: string;
    leadId: string;
    leadName: string;
    what: string;
    note: string;
    dueAt: string;
  }[];
  meetings: { id: string; leadId: string; leadName: string; what: string; startsAt: string }[];
  fetchedAt: string;
}

export const todoPushSubscriptionSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
export type TodoPushSubscriptionInput = z.infer<typeof todoPushSubscriptionSchema>;

/** What a reminder push carries. */
export interface TodoReminderPayload {
  kind: 'todo-reminder';
  title: string;
  body: string;
  itemId: string;
  boardId: string;
  dueAt: string;
  tag: string;
  ring: boolean;
}

/* ------------------------------------------------------------------ */
/* Daily activity: what each person did, day by day                    */
/* ------------------------------------------------------------------ */

export const todoActivityQuerySchema = z
  .object({
    /** Days in Dhaka time, both included. */
    from: z.iso.date(),
    to: z.iso.date(),
    /** Whose: 'all' or someone's id (managers), or left out for your own. */
    userId: z.union([z.literal('all'), z.string().regex(/^[a-f\d]{24}$/i)]).optional(),
  })
  .refine((q) => q.to >= q.from, { message: 'The end must be on or after the start', path: ['to'] })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= 92 * 86_400_000, {
    message: 'Pick at most three months',
    path: ['to'],
  });
export type TodoActivityQuery = z.infer<typeof todoActivityQuerySchema>;

export const todoActivityKinds = [
  'task',
  'call',
  'note',
  'stage',
  'meeting',
  'follow_up',
  'lead',
] as const;
export type TodoActivityKind = (typeof todoActivityKinds)[number];

export const todoActivityKindLabels: Record<TodoActivityKind, string> = {
  task: 'Task done',
  call: 'Call',
  note: 'Note',
  stage: 'Stage',
  meeting: 'Meeting',
  follow_up: 'Follow-up',
  lead: 'Lead',
};

export interface TodoActivityEntryDto {
  id: string;
  personId: string;
  at: string;
  kind: TodoActivityKind;
  /** "Weekly report", "Talked to them", "Moved to Proposal sent". */
  title: string;
  /** Notes: what was said on the call, the task's notes. */
  detail: string;
  /** The client (task board) or the lead it was about; null for personal tasks. */
  client: string | null;
  /** For CRM entries: the lead, to open it in Admin. */
  leadId: string | null;
  /** For calls: connected, no_answer… */
  outcome: string | null;
}

export interface TodoActivityDto {
  from: string;
  to: string;
  people: TodoPersonDto[];
  entries: TodoActivityEntryDto[];
  adminUrl: string;
}
