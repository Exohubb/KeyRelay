/**
 * Organization creation and lookup.
 */
import { randomBytes } from 'node:crypto';
import type { Types } from 'mongoose';
import { notFound } from '../../shared/errors.js';
import { recordAudit } from '../audit/audit.service.js';
import { MembershipModel } from '../members/membership.model.js';
import { OrganizationModel } from './organization.model.js';

function buildSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'workspace'}-${randomBytes(3).toString('hex')}`;
}

/**
 * Creates an organization and makes the creator its first admin.
 * MongoDB transactions need a replica set, so if the membership cannot be created the
 * organization is removed again instead of being left without an owner.
 */
export async function createOrganization(
  creatorId: Types.ObjectId,
  name: string,
  ip: string | undefined,
) {
  const organization = await OrganizationModel.create({
    name,
    slug: buildSlug(name),
    createdBy: creatorId,
  });
  try {
    await MembershipModel.create({
      organizationId: organization._id,
      userId: creatorId,
      role: 'admin',
    });
  } catch (error) {
    await OrganizationModel.deleteOne({ _id: organization._id });
    throw error;
  }
  await recordAudit({
    organizationId: organization._id,
    actorUserId: creatorId,
    action: 'organization.created',
    targetType: 'organization',
    targetId: organization._id,
    metadata: { name },
    ip,
  });
  return organization;
}

export async function getOrganization(organizationId: Types.ObjectId) {
  const organization = await OrganizationModel.findById(organizationId).lean();
  if (!organization) throw notFound('Organization');
  return organization;
}

export const toPublicOrganization = (organization: {
  _id: Types.ObjectId;
  name: string;
  slug: string;
}) => ({ id: organization._id.toString(), name: organization.name, slug: organization.slug });
