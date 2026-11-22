"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MailPlus, UserPlus, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type UserStatusFilter = "" | "INVITED" | "ACTIVE" | "SUSPENDED";

export default function UsersPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("users.read");
  const canWrite = hasPermission("users.write");
  const canReadRoles = hasPermission("roles.read");
  const canReadBranches = hasPermission("branches.read");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatusFilter>("");
  const [addDrawerOpen, setAddDrawerOpen] = useState(false);
  const [inviteDrawerOpen, setInviteDrawerOpen] = useState(false);

  // Add staff form
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  const [branchId, setBranchId] = useState("");

  // Invite form
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState("");
  const [inviteBranchId, setInviteBranchId] = useState("");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users", searchTerm, statusFilter],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/users", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load staff members."));
      }
      return data;
    },
  });

  const invitationsQuery = useQuery({
    queryKey: ["user-invitations"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/users/invitations");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load invitations."));
      }
      return data;
    },
  });

  const rolesQuery = useQuery({
    queryKey: ["roles"],
    enabled: canRead && canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/roles");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load roles."));
      }
      return data;
    },
  });

  const branchesQuery = useQuery({
    queryKey: ["branches"],
    enabled: canRead && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 50, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
      }
      return data.data;
    },
  });

  const effectiveRoleId = roleId || rolesQuery.data?.[0]?.id || "";
  const effectiveInviteRoleId = inviteRoleId || rolesQuery.data?.[0]?.id || "";

  const createUserMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/users", {
        body: {
          email: email.trim().toLowerCase(),
          fullName: fullName.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          password,
          isOwner: false,
          roleAssignments: [
            {
              roleId: effectiveRoleId,
              branchId: branchId || null,
            },
          ],
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to onboard staff user."));
      }
      return data;
    },
    onSuccess: (created) => {
      setEmail("");
      setFullName("");
      setPhone("");
      setPassword("");
      setAddDrawerOpen(false);
      setFeedbackError(null);
      const message = `Added ${created.email} (${created.status}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to onboard staff user.");
    },
  });

  const inviteMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/users/invitations", {
        body: {
          email: inviteEmail.trim().toLowerCase(),
          isOwner: false,
          roleAssignments: [
            {
              roleId: effectiveInviteRoleId,
              branchId: inviteBranchId || null,
            },
          ],
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to send invitation."));
      }
      return data;
    },
    onSuccess: (created) => {
      setInviteEmail("");
      setInviteDrawerOpen(false);
      setFeedbackError(null);
      const message = `Invitation dispatched to ${created.email}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["user-invitations"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to send invitation.");
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async (input: {
      readonly membershipId: string;
      readonly nextStatus: "ACTIVE" | "SUSPENDED";
    }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/users/{membershipId}", {
        params: { path: { membershipId: input.membershipId } },
        body: { status: input.nextStatus },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update membership status."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = `Updated ${updated.email} to ${updated.status}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to update membership status.");
    },
  });

  function handleCreateStaff(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!email.trim() || !fullName.trim() || !password) {
      setFeedbackError("Email, full name, and initial password are required.");
      return;
    }
    if (!effectiveRoleId) {
      setFeedbackError("Please select a role for this staff member.");
      return;
    }
    createUserMutation.mutate();
  }

  function handleSendInvite(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!inviteEmail.trim() || !effectiveInviteRoleId) {
      setFeedbackError("Invitee email and role are required.");
      return;
    }
    inviteMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="users.read" />;
  }

  const members = usersQuery.data?.data ?? [];
  const pendingInvites = (invitationsQuery.data ?? []).filter((inv) => inv.status === "PENDING");

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.domains.admin}
        title={t.pages.users.title}
        subtitle={t.pages.users.subtitle}
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="users-invite-button"
                onClick={() => setInviteDrawerOpen(true)}
                className="gap-1.5"
              >
                <MailPlus className="size-4" aria-hidden="true" />
                <span>Send Invitation</span>
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="users-add-button"
                onClick={() => setAddDrawerOpen(true)}
                className="gap-1.5"
              >
                <UserPlus className="size-4" aria-hidden="true" />
                <span>{t.actions.addStaff}</span>
              </Button>
            </div>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Staff update failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      {pendingInvites.length > 0 ? (
        <Alert>
          <AlertTitle>Pending Invitations ({pendingInvites.length})</AlertTitle>
          <AlertDescription>
            {pendingInvites.map((inv) => `${inv.email} (${inv.status})`).join(" · ")}
          </AlertDescription>
        </Alert>
      ) : null}

      <FilterToolbar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchInputId="staff-search"
        searchLabel="Search staff"
        searchPlaceholder="Search email or name..."
        summaryText={`${usersQuery.data?.meta.totalItems ?? members.length} staff members`}
        filters={
          <div className="flex items-center gap-2">
            <Label htmlFor="staff-status-filter" className="sr-only">
              Status
            </Label>
            <select
              id="staff-status-filter"
              aria-label="Status"
              className={`${SELECT_FIELD_CLASSNAME} w-40`}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as UserStatusFilter)}
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INVITED">Invited</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle id="staff-table-heading" className="flex items-center gap-2 text-base">
            <Users className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            <span>Tenant Staff Directory</span>
          </CardTitle>
          <CardDescription>
            Role assignments, branch restrictions, and active membership status.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {usersQuery.isLoading ? (
            <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
          ) : members.length === 0 ? (
            <EmptyState
              title={t.emptyStates.noRecords}
              description={t.emptyStates.tryDifferentFilter}
              actionLabel={canWrite ? t.actions.addStaff : undefined}
              onAction={canWrite ? () => setAddDrawerOpen(true) : undefined}
            />
          ) : (
            <ResponsiveTableWrapper headingId="staff-table-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t.table.email}</th>
                    <th>{t.table.name}</th>
                    <th>{t.table.role}</th>
                    <th>{t.table.status}</th>
                    {canWrite ? <th>{t.table.actions}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.membershipId}>
                      <td data-label={t.table.email} className="font-mono text-xs">
                        {member.email}
                      </td>
                      <td data-label={t.table.name} className="font-medium">
                        {member.fullName}
                        {member.isOwner ? " (Owner)" : ""}
                      </td>
                      <td data-label={t.table.role} className="text-xs">
                        {member.roleAssignments
                          .map((r) =>
                            r.branchCode ? `${r.roleName} @ ${r.branchCode}` : r.roleName,
                          )
                          .join(", ")}
                      </td>
                      <td data-label={t.table.status}>
                        <StatusBadge status={member.status} label={localizeStatus(member.status)} />
                      </td>
                      {canWrite ? (
                        <td data-label={t.table.actions}>
                          {member.isOwner ? (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              Protected
                            </span>
                          ) : member.status === "ACTIVE" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={updateStatusMutation.isPending}
                              onClick={() =>
                                updateStatusMutation.mutate({
                                  membershipId: member.membershipId,
                                  nextStatus: "SUSPENDED",
                                })
                              }
                            >
                              Suspend
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={updateStatusMutation.isPending}
                              onClick={() =>
                                updateStatusMutation.mutate({
                                  membershipId: member.membershipId,
                                  nextStatus: "ACTIVE",
                                })
                              }
                            >
                              Activate
                            </Button>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>

      {/* Add Staff Drawer */}
      <SlideOverDrawer
        open={addDrawerOpen}
        onClose={() => setAddDrawerOpen(false)}
        title="Add Staff Member"
        description="Provision a new active team member with scoped RBAC role and optional branch lock."
        testId="users-add-drawer"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="staff-email">Work email</Label>
            <Input
              id="staff-email"
              type="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="cashier.north@shop.local"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-name">Full name</Label>
            <Input
              id="staff-name"
              placeholder="Aye Chan"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-phone">Phone (optional)</Label>
            <Input
              id="staff-phone"
              placeholder="09400001122"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-password">Initial password</Label>
            <Input
              id="staff-password"
              type="password"
              placeholder="Minimum 10 chars, mixed case + symbol"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-role">Role</Label>
            <select
              id="staff-role"
              className={SELECT_FIELD_CLASSNAME}
              value={effectiveRoleId}
              onChange={(event) => setRoleId(event.target.value)}
            >
              {(rolesQuery.data ?? []).map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name} (Max {role.maxDiscountPercent}% disc.)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-branch">Branch restriction</Label>
            <select
              id="staff-branch"
              className={SELECT_FIELD_CLASSNAME}
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
            >
              <option value="">All tenant branches</option>
              {(branchesQuery.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAddDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={createUserMutation.isPending}>
              {createUserMutation.isPending ? "Saving..." : "Add Staff Member"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Invite Existing User Drawer */}
      <SlideOverDrawer
        open={inviteDrawerOpen}
        onClose={() => setInviteDrawerOpen(false)}
        title="Invite Existing Platform User"
        description="Send a single-use consent invitation without revealing external account profiles."
        testId="users-invite-drawer"
      >
        <form onSubmit={handleSendInvite} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="invite-email">Invitee email</Label>
            <Input
              id="invite-email"
              type="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="manager@another-shop.local"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="invite-role">Role</Label>
            <select
              id="invite-role"
              className={SELECT_FIELD_CLASSNAME}
              value={effectiveInviteRoleId}
              onChange={(event) => setInviteRoleId(event.target.value)}
            >
              {(rolesQuery.data ?? []).map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="invite-branch">Branch restriction</Label>
            <select
              id="invite-branch"
              className={SELECT_FIELD_CLASSNAME}
              value={inviteBranchId}
              onChange={(event) => setInviteBranchId(event.target.value)}
            >
              <option value="">All tenant branches</option>
              {(branchesQuery.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setInviteDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? "Sending..." : "Send Invitation"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
