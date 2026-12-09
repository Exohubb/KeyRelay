/**
 * Departments page: list with managers; admins can create, edit and delete.
 */
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { useCan, useWorkspace } from '@/features/workspaces/useWorkspace';
import { errorMessage } from '@/lib/formErrors';
import { DepartmentDialog } from './DepartmentDialog';
import { useDepartmentMutations, useDepartments, type Department } from './departmentsApi';

export function DepartmentsPage() {
  const workspace = useWorkspace();
  const canManage = useCan('departments:manage');
  const [editing, setEditing] = useState<Department | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const orgId = workspace?.organizationId ?? '';
  const { data, error, isPending, refetch } = useDepartments(orgId);
  const { remove } = useDepartmentMutations(orgId);
  if (!workspace) return null;

  const openForm = (department: Department | null) => {
    setEditing(department);
    setFormOpen(true);
  };

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => {
        toast.success(`Deleted ${deleting.name}`);
        setDeleting(null);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Departments</h1>
          <p className="text-ink-muted">Group people and choose who reviews their requests.</p>
        </div>
        {canManage && (
          <Button variant="primary" onClick={() => openForm(null)}>
            <Plus className="size-4" aria-hidden /> New department
          </Button>
        )}
      </header>

      <section aria-label="Departments" className="rounded-panel border border-border bg-surface">
        {isPending ? (
          <TableSkeleton rows={3} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.length === 0 ? (
          <EmptyState
            title="No departments yet"
            description="Departments connect people to the managers who approve their access requests."
            action={
              canManage ? (
                <Button variant="primary" onClick={() => openForm(null)}>
                  Create the first department
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul>
            {data.map((department) => (
              <li
                key={department.id}
                className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{department.name}</div>
                  <div className="text-[13px] text-ink-muted">
                    {department.managers.length > 0
                      ? `Managed by ${department.managers.map((m) => m.name).join(', ')}`
                      : 'No manager assigned'}
                  </div>
                </div>
                {canManage && (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${department.name}`}
                      onClick={() => openForm(department)}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${department.name}`}
                      onClick={() => setDeleting(department)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {formOpen && (
        <DepartmentDialog
          key={editing?.id ?? 'new'}
          orgId={workspace.organizationId}
          open={formOpen}
          onOpenChange={setFormOpen}
          department={editing}
        />
      )}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'department'}?`}
        description="Members of this department stay in the workspace but are no longer assigned to any department."
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={confirmDelete}>
            Delete department
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
