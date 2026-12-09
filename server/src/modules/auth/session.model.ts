/**
 * Server-side session. Only a hash of the session token is stored.
 * Each session carries its own CSRF token. Expired sessions are removed by a TTL index,
 * and deleting a session signs the user out immediately.
 */
import { Schema, model, type Types } from 'mongoose';

export interface SessionRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  csrfToken: string;
  expiresAt: Date;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const sessionSchema = new Schema<SessionRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    csrfToken: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    ip: String,
    userAgent: { type: String, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = model<SessionRecord>('Session', sessionSchema);
