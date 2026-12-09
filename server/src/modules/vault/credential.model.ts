/**
 * Encrypted credential versions for a resource. The plaintext is never stored: only AES-256-GCM
 * ciphertext, IV, auth tag and the id of the key used. The newest version is the current one;
 * older versions are kept as history. `preview` shows at most the last four characters.
 */
import { Schema, model, type Types } from 'mongoose';

export interface CredentialRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  resourceId: Types.ObjectId;
  version: number;
  keyId: string;
  iv: string;
  tag: string;
  ciphertext: string;
  preview: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const credentialSchema = new Schema<CredentialRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    resourceId: { type: Schema.Types.ObjectId, ref: 'Resource', required: true },
    version: { type: Number, required: true, min: 1 },
    keyId: { type: String, required: true },
    iv: { type: String, required: true },
    tag: { type: String, required: true },
    ciphertext: { type: String, required: true },
    preview: { type: String, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
// Two writers racing for the same version number cannot both succeed.
credentialSchema.index({ organizationId: 1, resourceId: 1, version: 1 }, { unique: true });

export const CredentialModel = model<CredentialRecord>('Credential', credentialSchema);
