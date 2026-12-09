/**
 * Department within an organization, with the managers who review its members' requests.
 */
import { Schema, model, type Types } from 'mongoose';

export interface DepartmentRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  managerIds: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const departmentSchema = new Schema<DepartmentRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    managerIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true },
);
departmentSchema.index({ organizationId: 1, name: 1 }, { unique: true });

export const DepartmentModel = model<DepartmentRecord>('Department', departmentSchema);
