/**
 * Department management. Managers must be active members with the manager or admin role
 * in the same organization.
 */
import type { Types } from 'mongoose';
import { conflict, notFound, validationFailed } from '../../shared/errors.js';
import { recordAudit } from '../audit/audit.service.js';
import { MembershipModel } from '../members/membership.model.js';
import { DepartmentModel } from './department.model.js';
import type { CreateDepartmentInput, UpdateDepartmentInput } from './departments.schemas.js';

const toPublicDepartment = (department: {
  _id: Types.ObjectId;
  name: string;
  managerIds: Types.ObjectId[];
}) => ({
  id: department._id.toString(),
  name: department.name,
  managerIds: department.managerIds.map((id) => id.toString()),
});

async function assertValidManagers(organizationId: Types.ObjectId, managerIds: string[]) {
  if (managerIds.length === 0) return;
  const eligible = await MembershipModel.countDocuments({
    organizationId,
    userId: { $in: managerIds },
    status: 'active',
    role: { $in: ['manager', 'admin'] },
  });
  if (eligible !== new Set(managerIds).size) {
    throw validationFailed([
      {
        in: 'body',
        path: 'managerIds',
        message: 'must be active managers or admins of this organization',
      },
    ]);
  }
}

const rethrowDuplicateName = (error: unknown): never => {
  if ((error as { code?: number }).code === 11000) {
    throw conflict('A department with this name already exists.');
  }
  throw error;
};

export async function listDepartments(organizationId: Types.ObjectId) {
  const departments = await DepartmentModel.find({ organizationId }).sort({ name: 1 }).lean();
  return departments.map(toPublicDepartment);
}

export async function createDepartment(
  organizationId: Types.ObjectId,
  actorUserId: Types.ObjectId,
  input: CreateDepartmentInput,
  ip: string | undefined,
) {
  await assertValidManagers(organizationId, input.managerIds);
  const department = await DepartmentModel.create({ organizationId, ...input }).catch(
    rethrowDuplicateName,
  );
  await recordAudit({
    organizationId,
    actorUserId,
    action: 'department.created',
    targetType: 'department',
    targetId: department._id,
    metadata: { name: input.name },
    ip,
  });
  return toPublicDepartment(department);
}

export async function updateDepartment(
  organizationId: Types.ObjectId,
  actorUserId: Types.ObjectId,
  departmentId: string,
  input: UpdateDepartmentInput,
  ip: string | undefined,
) {
  if (input.managerIds) await assertValidManagers(organizationId, input.managerIds);
  const department = await DepartmentModel.findOneAndUpdate(
    { _id: departmentId, organizationId },
    input,
    { returnDocument: 'after' },
  )
    .lean()
    .catch(rethrowDuplicateName);
  if (!department) throw notFound('Department');
  await recordAudit({
    organizationId,
    actorUserId,
    action: 'department.updated',
    targetType: 'department',
    targetId: department._id,
    metadata: { ...input },
    ip,
  });
  return toPublicDepartment(department);
}

export async function deleteDepartment(
  organizationId: Types.ObjectId,
  actorUserId: Types.ObjectId,
  departmentId: string,
  ip: string | undefined,
) {
  const department = await DepartmentModel.findOneAndDelete({ _id: departmentId, organizationId });
  if (!department) throw notFound('Department');
  await MembershipModel.updateMany({ organizationId, departmentId }, { departmentId: null });
  await recordAudit({
    organizationId,
    actorUserId,
    action: 'department.deleted',
    targetType: 'department',
    targetId: department._id,
    metadata: { name: department.name },
    ip,
  });
}
