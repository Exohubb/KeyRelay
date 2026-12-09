/**
 * Audit log search under /orgs/:orgId/audit (admins only). Read-only: the log has no write routes.
 */
import { Router } from 'express';
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';
import { paginationQuerySchema } from '../../shared/pagination.js';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { getTenant } from '../../shared/requestContext.js';
import { searchAudit, type AuditQuery } from './auditSearch.service.js';

const auditQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  action: z.string().trim().max(60).optional(),
  actorId: objectIdSchema.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const auditRouter = Router({ mergeParams: true });
auditRouter.get(
  '/',
  requirePermission('audit:read'),
  validateRequest({ query: auditQuerySchema }),
  async (req, res) => {
    const query = req.query as unknown as AuditQuery;
    const { items, total } = await searchAudit(getTenant(req).organizationId, query);
    res.json({ data: items, meta: { page: query.page, pageSize: query.pageSize, total } });
  },
);
