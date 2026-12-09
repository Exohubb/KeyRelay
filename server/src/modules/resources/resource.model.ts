/**
 * A company resource that people can request access to, with its access policy:
 * allowed permission levels, maximum duration, approval requirement and optional
 * department restriction.
 */
import { Schema, model, type Types } from 'mongoose';
import { GATEWAY_PROVIDER_IDS, type GatewayProviderId } from '../../providers/gatewayProviders.js';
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
  /** Present only for gateway resources. */
  gateway?: {
    provider: GatewayProviderId;
    /** Empty means any model the provider offers. */
    allowedModels: string[];
    requestsPerMinute: number;
    dailyRequestLimit: number;
  };
  /** Present only for direct-access resources (provider-side permissions). */
  direct?: { provider: 'github'; owner: string; repo: string };
  /** Set when the provider refused the stored credential; cleared when a new one is saved. */
  credentialRejectedAt?: Date | null;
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
    gateway: {
      type: new Schema(
        {
          provider: { type: String, enum: GATEWAY_PROVIDER_IDS, required: true },
          allowedModels: { type: [String], default: [] },
          requestsPerMinute: { type: Number, required: true, min: 1 },
          dailyRequestLimit: { type: Number, required: true, min: 1 },
        },
        { _id: false },
      ),
      default: undefined,
    },
    direct: {
      type: new Schema(
        {
          provider: { type: String, enum: ['github'], required: true },
          owner: { type: String, required: true },
          repo: { type: String, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    credentialRejectedAt: { type: Date, default: null },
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
