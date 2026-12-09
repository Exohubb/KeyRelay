/**
 * Adds the authenticated user and tenant context that middleware attaches to requests.
 */
import type { Types } from 'mongoose';
import type { Role } from './permissions.js';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: Types.ObjectId;
        sessionId: Types.ObjectId;
        csrfToken: string;
      };
      tenant?: {
        organizationId: Types.ObjectId;
        membershipId: Types.ObjectId;
        role: Role;
        departmentId: Types.ObjectId | null;
      };
    }
  }
}
