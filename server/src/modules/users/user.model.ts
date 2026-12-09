/**
 * User account. Email is stored lowercase and is unique across the platform.
 * A user can belong to several organizations through memberships.
 */
import { Schema, model, type Types } from 'mongoose';

export interface UserRecord {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  /** Entered by the person and not verified with GitHub. Used to send repository invitations. */
  githubUsername?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    githubUsername: { type: String, trim: true, maxlength: 39 },
  },
  { timestamps: true },
);

export const UserModel = model<UserRecord>('User', userSchema);
