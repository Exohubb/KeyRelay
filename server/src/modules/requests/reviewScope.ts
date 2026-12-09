/**
 * Who a manager may act for. A manager's team is everyone in the departments they manage.
 * Admins are not limited by this; callers apply it only to managers.
 */
import type { Types } from 'mongoose';
import { DepartmentModel } from '../departments/department.model.js';
import { MembershipModel } from '../members/membership.model.js';

/** Active members in departments the user manages, never including the user themselves. */
export async function getManagedUserIds(
  organizationId: Types.ObjectId,
  managerUserId: Types.ObjectId,
): Promise<Types.ObjectId[]> {
  const departments = await DepartmentModel.find({ organizationId, managerIds: managerUserId })
    .select('_id')
    .lean();
  if (departments.length === 0) return [];

  const members = await MembershipModel.find({
    organizationId,
    status: 'active',
    departmentId: { $in: departments.map((department) => department._id) },
    userId: { $ne: managerUserId },
  })
    .select('userId')
    .lean();
  return members.map((member) => member.userId);
}
