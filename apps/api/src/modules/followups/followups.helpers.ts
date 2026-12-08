import type { ObjectId } from 'mongodb';
import type { FollowUpDto, UserRefDto } from '@muvance/shared';
import { collections } from '@/db/client';
import type { FollowUpDoc, LeadDoc } from '@/db/types';
import { iso } from '@/lib/object-id';

/** Keeps the lead's nextFollowUpAt (its earliest open follow-up) in step. */
export async function refreshNextFollowUp(leadId: ObjectId) {
  const next = await collections
    .followUps()
    .find({ leadId, status: 'open' }, { projection: { dueAt: 1 } })
    .sort({ dueAt: 1 })
    .limit(1)
    .next();
  await collections
    .leads()
    .updateOne({ _id: leadId }, { $set: { nextFollowUpAt: next?.dueAt ?? null } });
}

/** A decided lead (lost, onboarded, delivered) has nothing left to follow up. */
export async function cancelOpenFollowUps(leadId: ObjectId) {
  const now = new Date();
  const { modifiedCount } = await collections
    .followUps()
    .updateMany({ leadId, status: 'open' }, { $set: { status: 'cancelled', updatedAt: now } });
  if (modifiedCount) await refreshNextFollowUp(leadId);
  return modifiedCount;
}

export function toFollowUpDto(
  f: FollowUpDoc,
  lead: LeadDoc | null | undefined,
  users: Map<string, UserRefDto>,
): FollowUpDto {
  return {
    id: f._id.toHexString(),
    leadId: f.leadId.toHexString(),
    lead: lead
      ? {
          name: lead.name,
          phone: lead.phone,
          businessName: lead.businessName,
          stage: lead.stage,
          track: lead.track ?? null,
          callAttempts: lead.callAttempts ?? 0,
        }
      : null,
    channel: f.channel,
    dueAt: f.dueAt.toISOString(),
    note: f.note,
    status: f.status,
    assignee: f.assigneeId ? (users.get(f.assigneeId.toHexString()) ?? null) : null,
    createdBy: f.createdBy ? (users.get(f.createdBy.toHexString()) ?? null) : null,
    createdAt: f.createdAt.toISOString(),
    doneAt: iso(f.doneAt),
  };
}
