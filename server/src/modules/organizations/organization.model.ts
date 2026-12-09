/**
 * Organization (tenant). Every tenant-scoped collection references this document.
 */
import { Schema, model, type Types } from 'mongoose';

export interface OrganizationRecord {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<OrganizationRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const OrganizationModel = model<OrganizationRecord>('Organization', organizationSchema);
