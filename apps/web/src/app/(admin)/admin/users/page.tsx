"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const canRead = hasPermission("users.read");
  const canWrite = hasPermission("users.write");
  const canReadRoles = hasPermission("roles.read");
  const canReadBranches = hasPermission("branches.read");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "INVITED" | "ACTIVE" | "SUSPENDED">("");

  // New user state
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  const [branchId, setBranchId] = useState("");

  // Invite existing user state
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
        throw new Error(extractApiErrorMessage(error, "Failed to load tenant roles."));
      }
      return data;
    },
  });

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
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
          password: password,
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
      setFeedbackError(null);
      setFeedbackSuccess(`Added ${created.email} (${created.status}).`);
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
      setFeedbackError(null);
      setFeedbackSuccess(`Invitation dispatched to ${created.email}.`);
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
      setFeedbackSuccess(`Updated ${updated.email} to ${updated.status}.`);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to update membership status.");
    },
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!email.trim() || fullName.trim().length < 2 || password.length < 10 || !effectiveRoleId) {
      setFeedbackError(
        "Email, full name (min 2 chars), password (min 10 chars), and role are required.",
      );
      return;
    }
    createUserMutation.mutate();
  }

  function handleInviteSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!inviteEmail.trim() || !effectiveInviteRoleId) {
      setFeedbackError("Invite email and role assignment are required.");
      return;
    }
    inviteMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="users.read" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          {t.pages.users.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.pages.users.subtitle}</p>
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>Staff operation error</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Updated</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {canWrite ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create New Staff Account</CardTitle>
              <CardDescription>
                Provisions a new platform staff user bound to your tenant.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSubmit} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="staff-email">Work email</Label>
                  <Input
                    id="staff-email"
                    type="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="cashier@pilot-electronics.local"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="staff-name">Full name</Label>
                  <Input
                    id="staff-name"
                    placeholder="Aye Chan"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="staff-phone">Phone (optional)</Label>
                  <Input
                    id="staff-phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="09420000111"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="staff-password">Initial password</Label>
                  <Input
                    id="staff-password"
                    type="password"
                    placeholder="Minimum 10 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="staff-role">Role</Label>
                  <select
                    id="staff-role"
                    className={SELECT_FIELD_CLASSNAME}
                    value={effectiveRoleId}
                    onChange={(e) => setRoleId(e.target.value)}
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
                    onChange={(e) => setBranchId(e.target.value)}
                  >
                    <option value="">All tenant branches</option>
                    {(branchesQuery.data ?? []).map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.code} — {branch.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={createUserMutation.isPending}>
                    {createUserMutation.isPending ? "Saving..." : "Add Staff Member"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Invite Existing Platform User</CardTitle>
              <CardDescription>
                Sends a single-use consent invitation without revealing external account profiles.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleInviteSubmit} className="grid gap-4">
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
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-role">Role</Label>
                    <select
                      id="invite-role"
                      className={SELECT_FIELD_CLASSNAME}
                      value={effectiveInviteRoleId}
                      onChange={(e) => setInviteRoleId(e.target.value)}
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
                      onChange={(e) => setInviteBranchId(e.target.value)}
                    >
                      <option value="">All tenant branches</option>
                      {(branchesQuery.data ?? []).map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.code} — {branch.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <Button type="submit" variant="outline" disabled={inviteMutation.isPending}>
                    {inviteMutation.isPending ? "Sending..." : "Send Invitation"}
                  </Button>
                </div>
              </form>

              {(invitationsQuery.data ?? []).length > 0 ? (
                <div className="border-t border-slate-200 pt-3 text-xs text-slate-600">
                  Recent invitations:{" "}
                  {(invitationsQuery.data ?? [])
                    .slice(0, 3)
                    .map((inv) => `${inv.email} (${inv.status})`)
                    .join(" · ")}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle id="staff-directory-heading" className="text-base">
            Tenant Staff Directory
          </CardTitle>
          <CardDescription>Search by name or email, or filter by membership state.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <search className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="staff-search">Search staff</Label>
              <Input
                id="staff-search"
                type="search"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Search email or name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="staff-status-filter">Status</Label>
              <select
                id="staff-status-filter"
                className={SELECT_FIELD_CLASSNAME}
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "" | "INVITED" | "ACTIVE" | "SUSPENDED")
                }
              >
                <option value="">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INVITED">Invited</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
          </search>

          {usersQuery.isLoading ? (
            <p className="text-sm text-slate-600">Loading staff directory...</p>
          ) : usersQuery.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Failed to load staff</AlertTitle>
              <AlertDescription>{usersQuery.error.message}</AlertDescription>
            </Alert>
          ) : (
            <ResponsiveTableWrapper headingId="staff-directory-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Email</th>
                    <th scope="col">Full Name</th>
                    <th scope="col">Roles</th>
                    <th scope="col">Status</th>
                    {canWrite ? <th scope="col">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {usersQuery.data?.data.map((member) => (
                    <tr key={member.membershipId}>
                      <td
                        data-label="Email"
                        className="font-mono text-xs text-slate-800 dark:text-slate-200"
                      >
                        {member.email}
                      </td>
                      <td data-label="Full Name">
                        {member.fullName}
                        {member.isOwner ? " (Owner)" : ""}
                      </td>
                      <td data-label="Roles">
                        {member.roleAssignments
                          .map((r) =>
                            r.branchCode ? `${r.roleName} @ ${r.branchCode}` : r.roleName,
                          )
                          .join(", ")}
                      </td>
                      <td data-label="Status">
                        {locale === "MY" ? localizeStatus(member.status) : member.status}
                      </td>
                      {canWrite ? (
                        <td data-label="Actions">
                          {member.isOwner ? (
                            <span className="text-xs text-slate-500">Protected</span>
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
    </div>
  );
}
