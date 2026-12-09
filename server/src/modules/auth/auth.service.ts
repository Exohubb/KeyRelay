/**
 * Account creation, credential verification and the "who am I" view.
 */
import type { Types } from 'mongoose';
import { conflict, unauthenticated } from '../../shared/errors.js';
import { permissionsForRole } from '../../shared/permissions.js';
import { MembershipModel } from '../members/membership.model.js';
import { OrganizationModel } from '../organizations/organization.model.js';
import { UserModel, type UserRecord } from '../users/user.model.js';
import type { SignInInput, SignUpInput } from './auth.schemas.js';
import { hashPassword, verifyPassword } from './passwords.js';

export const toPublicUser = (
  user: Pick<UserRecord, '_id' | 'name' | 'email'> & { githubUsername?: string | undefined },
) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  githubUsername: user.githubUsername ?? null,
});

export async function registerUser(input: SignUpInput) {
  const passwordHash = await hashPassword(input.password);
  try {
    return await UserModel.create({ name: input.name, email: input.email, passwordHash });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw conflict('An account with this email already exists.');
    }
    throw error;
  }
}

export async function authenticateUser(input: SignInInput) {
  const user = await UserModel.findOne({ email: input.email }).lean();
  const valid = await verifyPassword(user?.passwordHash, input.password);
  if (!user || !valid) throw unauthenticated('Invalid email or password.');
  return user;
}

/** Returns the organizations a user actively belongs to, with their role in each. */
export async function listUserWorkspaces(userId: Types.ObjectId) {
  const memberships = await MembershipModel.find({ userId, status: 'active' }).lean();
  const organizations = await OrganizationModel.find({
    _id: { $in: memberships.map((membership) => membership.organizationId) },
  }).lean();
  const byId = new Map(
    organizations.map((organization) => [organization._id.toString(), organization]),
  );

  return memberships.flatMap((membership) => {
    const organization = byId.get(membership.organizationId.toString());
    return organization
      ? [
          {
            organizationId: organization._id.toString(),
            name: organization.name,
            slug: organization.slug,
            role: membership.role,
            permissions: permissionsForRole(membership.role),
          },
        ]
      : [];
  });
}

export async function getCurrentUser(userId: Types.ObjectId) {
  const user = await UserModel.findById(userId).lean();
  if (!user) throw unauthenticated();
  return { user: toPublicUser(user), workspaces: await listUserWorkspaces(userId) };
}
