/**
 * A company resource that people can request access to, with its access policy:
 * allowed permission levels, maximum duration, approval requirement and optional
 * department restriction.
 */
import { Schema, model, type Types } from 'mongoose';
import {
  ACCESS_MECHANISMS,
  RESOURCE_CATEGORIES,
  RESOURCE_STATUSES,
  type AccessMechanism,
  type ResourceCategory,
  type ResourceStatus,
} from './resource.constants.js';

export interface ResourceRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  description: string;
  category: ResourceCategory;
  provider?: string;
  mechanism: AccessMechanism;
  /** Ordered from lowest to highest privilege. */
  permissionLevels: string[];
  policy: { maxDurationHours: number; requiresApproval: boolean };
  /** Empty means everyone in the organization may request access. */
  allowedDepartmentIds: Types.ObjectId[];
  status: ResourceStatus;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const resourceSchema = new Schema<ResourceRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 500 },
    category: { type: String, enum: RESOURCE_CATEGORIES, required: true },
    provider: { type: String, trim: true, maxlength: 40 },
    mechanism: { type: String, enum: ACCESS_MECHANISMS, required: true },
    permissionLevels: { type: [String], required: true },
    policy: {
      maxDurationHours: { type: Number, required: true, min: 1 },
      requiresApproval: { type: Boolean, required: true, default: true },
    },
    allowedDepartmentIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Department' }],
      default: [],
    },
    status: { type: String, enum: RESOURCE_STATUSES, default: 'active', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
// Names are unique per organization, ignoring case ("GitHub" and "github" collide).
resourceSchema.index(
  { organizationId: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);
resourceSchema.index({ organizationId: 1, status: 1, category: 1 });

export const ResourceModel = model<ResourceRecord>('Resource', resourceSchema);
