"use client";

import { toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Lock,
  MailPlus,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { RoleDeleteDialog } from "@/features/users/role-delete-dialog";
import { RoleEditorDrawer } from "@/features/users/role-editor-drawer";
import { StaffAccessDrawer } from "@/features/users/staff-access-drawer";
import {
  computeEffectiveStaffAccess,
  isProtectedOwnerRole,
  type RoleItemDto,
  type StaffMemberItemDto,
} from "@/features/users/permission-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { BRANCH_QUERY_KEYS, ROLE_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type UserStatusFilter = "" | "INVITED" | "ACTIVE" | "SUSPENDED";
type ActiveTab = "staff" | "roles";

function UsersPageContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();
  const sp = t.staffPermissions;

  const canReadUsers = hasPermission("users.read");
  const canWriteUsers = hasPermission("users.write");
  const canReadRoles = hasPermission("roles.read");
  const canWriteRoles = hasPermission("roles.write");
  const canReadBranches = hasPermission("branches.read");

  const activeTenantId = session?.tenant?.id;
  const activeMembership = session?.memberships.find((m) => m.tenantId === activeTenantId);
  const callerIsOwner = Boolean(activeMembership?.isOwner);
  const currentUserId = session?.user.id ?? "";

  const paramTab = searchParams.get("tab");
  const [tabOverride, setTabOverride] = useState<{
    readonly param: string | null;
    readonly tab: ActiveTab;
  } | null>(null);
  const selectedTab: ActiveTab =
    tabOverride && tabOverride.param === paramTab
      ? tabOverride.tab
      : paramTab === "roles"
        ? "roles"
        : "staff";

  function setSelectedTab(nextTab: ActiveTab): void {
    setTabOverride({ param: paramTab, tab: nextTab });
  }

  const activeTab: ActiveTab =
    !canReadUsers && canReadRoles ? "roles" : canReadUsers && !canReadRoles ? "staff" : selectedTab;

  const staffTabRef = useRef<HTMLButtonElement>(null);
  const rolesTabRef = useRef<HTMLButtonElement>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatusFilter>("");
  const [roleSearch, setRoleSearch] = useState("");

  const [addDrawerOpen, setAddDrawerOpen] = useState(false);
  const [inviteDrawerOpen, setInviteDrawerOpen] = useState(false);

  // Role editor & delete dialog state
  const [roleDrawerState, setRoleDrawerState] = useState<{
    readonly open: boolean;
    readonly mode: "create" | "edit" | "view";
    readonly role: RoleItemDto | null;
  }>({ open: false, mode: "create", role: null });
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<RoleItemDto | null>(null);

  // Staff access editor state
  const [accessTarget, setAccessTarget] = useState<StaffMemberItemDto | null>(null);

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
    enabled: canReadUsers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/users", {
        params: {
          query: {
            page: 1,
            limit: 100,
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
    enabled: canReadUsers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/users/invitations");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load invitations."));
      }
      return data;
    },
  });

  const rolesQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.list,
    enabled: canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/roles");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load roles."));
      }
      return data;
    },
  });

  const permissionsQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.permissions,
    enabled: canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/permissions");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load permission catalog."));
      }
      return data;
    },
  });

  const branchesQuery = useQuery({
    queryKey: BRANCH_QUERY_KEYS.options,
    enabled: (canReadUsers || canReadRoles) && canReadBranches,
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

  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const permissionsCatalog = useMemo(() => permissionsQuery.data ?? [], [permissionsQuery.data]);
  const effectiveRoleId = roleId || roles[0]?.id || "";
  const effectiveInviteRoleId = inviteRoleId || roles[0]?.id || "";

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

  function selectAndFocusTab(nextTab: ActiveTab): void {
    setSelectedTab(nextTab);
    const targetRef = nextTab === "staff" ? staffTabRef : rolesTabRef;
    requestAnimationFrame(() => {
      targetRef.current?.focus();
      targetRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (!canReadUsers || !canReadRoles) {
      return;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      selectAndFocusTab(activeTab === "staff" ? "roles" : "staff");
    } else if (event.key === "Home") {
      event.preventDefault();
      selectAndFocusTab("staff");
    } else if (event.key === "End") {
      event.preventDefault();
      selectAndFocusTab("roles");
    }
  }

  const members = useMemo(() => usersQuery.data?.data ?? [], [usersQuery.data?.data]);
  const pendingInvites = useMemo(
    () => (invitationsQuery.data ?? []).filter((inv) => inv.status === "PENDING"),
    [invitationsQuery.data],
  );
  const activeMembersCount = useMemo(
    () => members.filter((m) => m.status === "ACTIVE").length,
    [members],
  );
  const suspendedMembersCount = useMemo(
    () => members.filter((m) => m.status === "SUSPENDED").length,
    [members],
  );
  const customRolesCount = useMemo(() => roles.filter((r) => !r.isSystem).length, [roles]);

  const assignedCountByRoleId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const member of members) {
      const uniqueRoleIds = new Set(member.roleAssignments.map((r) => r.roleId));
      for (const rId of uniqueRoleIds) {
        counts.set(rId, (counts.get(rId) ?? 0) + 1);
      }
    }
    return counts;
  }, [members]);

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) {
      return roles;
    }
    return roles.filter(
      (role) =>
        role.name.toLowerCase().includes(q) ||
        (role.description ?? "").toLowerCase().includes(q) ||
        role.permissionCodes.some((code) => code.toLowerCase().includes(q)),
    );
  }, [roles, roleSearch]);

  if (!canReadUsers && !canReadRoles) {
    return <PermissionDeniedAlert permission="users.read" />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        compact
        eyebrow={t.domains.admin}
        title={t.pages.users.title}
        subtitle={t.pages.users.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWriteUsers ? (
              <>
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
                  variant={activeTab === "roles" && canWriteRoles ? "outline" : "default"}
                  data-testid="users-add-button"
                  onClick={() => setAddDrawerOpen(true)}
                  className="gap-1.5"
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  <span>{t.actions.addStaff}</span>
                </Button>
              </>
            ) : null}
            {canWriteRoles ? (
              <Button
                type="button"
                variant={activeTab === "roles" || !canWriteUsers ? "default" : "outline"}
                size="sm"
                data-testid="roles-create-button"
                onClick={() => setRoleDrawerState({ open: true, mode: "create", role: null })}
                className="gap-1.5"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{sp.createRoleButton}</span>
              </Button>
            ) : null}
          </div>
        }
      />

      <MetricStrip
        ariaLabel="Staff governance overview"
        items={[
          {
            id: "roster",
            label: "Team Roster",
            value: canReadUsers ? (usersQuery.data?.meta.totalItems ?? members.length) : "—",
            detail: canReadUsers ? "Tenant directory memberships" : "Restricted",
            icon: <Users className="size-4" />,
            active: activeTab === "staff" && statusFilter === "",
            onClick: canReadUsers
              ? () => {
                  setSelectedTab("staff");
                  setStatusFilter("");
                }
              : undefined,
          },
          {
            id: "active-access",
            label: "Active Access",
            value: canReadUsers ? activeMembersCount : "—",
            detail:
              suspendedMembersCount > 0
                ? `${suspendedMembersCount} suspended`
                : "No suspended accounts",
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
            active: activeTab === "staff" && statusFilter === "ACTIVE",
            onClick: canReadUsers
              ? () => {
                  setSelectedTab("staff");
                  setStatusFilter((prev) => (prev === "ACTIVE" ? "" : "ACTIVE"));
                }
              : undefined,
          },
          {
            id: "pending-invites",
            label: "Pending Invites",
            value: canReadUsers ? pendingInvites.length : "—",
            detail: pendingInvites.length > 0 ? "Awaiting acceptance" : "Queue clear",
            tone: pendingInvites.length > 0 ? "warning" : "neutral",
            icon: <MailPlus className="size-4" />,
            active: activeTab === "staff" && statusFilter === "INVITED",
            onClick: canReadUsers
              ? () => {
                  setSelectedTab("staff");
                  setStatusFilter((prev) => (prev === "INVITED" ? "" : "INVITED"));
                }
              : undefined,
          },
          {
            id: "rbac-roles",
            label: "RBAC Roles",
            value: canReadRoles ? roles.length : "—",
            detail: canReadRoles
              ? `${customRolesCount} custom · ${roles.length - customRolesCount} system`
              : "Restricted",
            tone: "accent",
            icon: <ShieldCheck className="size-4" />,
            active: activeTab === "roles",
            onClick: canReadUsers && canReadRoles ? () => setSelectedTab("roles") : undefined,
          },
        ]}
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Operation failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
          {canReadUsers && canReadRoles ? (
            <div role="tablist" aria-label={sp.tablistLabel} className="erp-tablist">
              <button
                ref={staffTabRef}
                id="tab-staff-members"
                type="button"
                role="tab"
                data-testid="tab-staff-members"
                aria-selected={activeTab === "staff"}
                tabIndex={activeTab === "staff" ? 0 : -1}
                onClick={() => setSelectedTab("staff")}
                onKeyDown={handleTabKeyDown}
                className="erp-tab"
              >
                <Users className="size-4" aria-hidden="true" />
                <span>
                  {sp.tabStaffMembers} ({usersQuery.data?.meta.totalItems ?? members.length})
                </span>
              </button>
              <button
                ref={rolesTabRef}
                id="tab-roles-permissions"
                type="button"
                role="tab"
                data-testid="tab-roles-permissions"
                aria-selected={activeTab === "roles"}
                tabIndex={activeTab === "roles" ? 0 : -1}
                onClick={() => setSelectedTab("roles")}
                onKeyDown={handleTabKeyDown}
                className="erp-tab"
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
                <span>
                  {sp.tabRolesPermissions} ({roles.length})
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              {canReadUsers ? (
                <>
                  <Users className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>{sp.tabStaffMembers}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>{sp.tabRolesPermissions}</span>
                </>
              )}
            </div>
          )}

          {activeTab === "staff" ? (
            <h2
              id="staff-table-heading"
              className="hidden text-xs font-medium text-[var(--text-muted)] md:block"
            >
              Tenant Staff Directory · Role &amp; branch access matrix
            </h2>
          ) : (
            <h2
              id="roles-table-heading"
              className="hidden text-xs font-medium text-[var(--text-muted)] md:block"
            >
              {sp.rolesDirectoryTitle} · {sp.rolesDirectoryDesc}
            </h2>
          )}
        </div>

        <CardContent className="p-0">
          {canReadUsers ? (
            <div
              role="tabpanel"
              aria-labelledby={canReadRoles ? "tab-staff-members" : undefined}
              hidden={activeTab !== "staff"}
              tabIndex={activeTab === "staff" && members.length === 0 ? 0 : undefined}
            >
              {pendingInvites.length > 0 ? (
                <div className="border-b border-[var(--border-subtle)] bg-[var(--status-warning-bg)]/45 px-4 py-2 text-xs text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--status-warning-fg)]">
                    Pending Invitations ({pendingInvites.length}):
                  </span>{" "}
                  {pendingInvites.map((inv) => `${inv.email} (${inv.status})`).join(" · ")}
                </div>
              ) : null}

              <div className="border-b border-[var(--border-subtle)] px-4 py-3">
                <FilterToolbar
                  className="rounded-none border-0 bg-transparent p-0 shadow-none"
                  searchValue={searchTerm}
                  onSearchChange={setSearchTerm}
                  searchInputId="staff-search"
                  searchLabel="Search staff"
                  searchPlaceholder="Search email or name..."
                  summaryText={`${usersQuery.data?.meta.totalItems ?? members.length} staff members`}
                  filters={
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { value: "", label: "All" },
                          { value: "ACTIVE", label: "Active" },
                          { value: "INVITED", label: "Invited" },
                          { value: "SUSPENDED", label: "Suspended" },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.value || "all"}
                          type="button"
                          onClick={() => setStatusFilter(chip.value)}
                          data-active={statusFilter === chip.value ? "true" : "false"}
                          className="erp-chip"
                        >
                          {chip.label}
                        </button>
                      ))}
                      <div className="flex min-w-0 items-center">
                        <Label htmlFor="staff-status-filter" className="sr-only">
                          Status
                        </Label>
                        <Select
                          id="staff-status-filter"
                          aria-label="Status"
                          className="w-36"
                          value={statusFilter}
                          onChange={(event) =>
                            setStatusFilter(event.target.value as UserStatusFilter)
                          }
                        >
                          <option value="">All statuses</option>
                          <option value="ACTIVE">Active</option>
                          <option value="INVITED">Invited</option>
                          <option value="SUSPENDED">Suspended</option>
                        </Select>
                      </div>
                    </div>
                  }
                />
              </div>

              {usersQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton
                    rows={5}
                    columns={canReadRoles ? 6 : 5}
                    label={t.actions.loading}
                  />
                </div>
              ) : members.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title={t.emptyStates.noRecords}
                    description={t.emptyStates.tryDifferentFilter}
                    actionLabel={canWriteUsers ? t.actions.addStaff : undefined}
                    onAction={canWriteUsers ? () => setAddDrawerOpen(true) : undefined}
                  />
                </div>
              ) : (
                <ResponsiveTableWrapper
                  headingId="staff-table-heading"
                  mode="scroll"
                  className="erp-table-flush"
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.table.email}</th>
                        <th scope="col" className="min-w-[180px]">
                          {t.table.name}
                        </th>
                        <th scope="col">{t.table.role}</th>
                        {canReadRoles ? <th scope="col">{sp.accessSummaryHeader}</th> : null}
                        <th scope="col">{t.table.status}</th>
                        {canWriteUsers || canReadRoles ? (
                          <th scope="col" className="text-end">
                            {t.table.actions}
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((member) => {
                        const isSelf = member.userId === currentUserId;
                        const canEditMemberAccess =
                          canWriteUsers && !isSelf && (!member.isOwner || callerIsOwner);
                        const accessSummary = canReadRoles
                          ? computeEffectiveStaffAccess(member.roleAssignments, roles)
                          : null;

                        return (
                          <tr key={member.membershipId}>
                            <td data-label={t.table.email} className="font-mono text-xs">
                              {member.email}
                            </td>
                            <td data-label={t.table.name} className="min-w-[180px] font-medium">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{member.fullName}</span>
                                {member.isOwner ? (
                                  <span className="rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                                    (Owner)
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td data-label={t.table.role} className="text-xs">
                              <div className="flex flex-wrap gap-1">
                                {member.roleAssignments.map((r, idx) => (
                                  <span
                                    key={`${r.roleId}-${r.branchId ?? "all"}-${idx}`}
                                    className="rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                                  >
                                    {r.branchCode ? `${r.roleName} @ ${r.branchCode}` : r.roleName}
                                  </span>
                                ))}
                              </div>
                            </td>
                            {canReadRoles ? (
                              <td
                                data-label={sp.accessSummaryHeader}
                                className="text-xs text-[var(--text-secondary)] tabular-nums"
                              >
                                {accessSummary
                                  ? `${accessSummary.permissionCodes.length} ${sp.permissionCountSuffix} · ${sp.maxDiscountPrefix} ${accessSummary.maxDiscountPercent}%`
                                  : "—"}
                              </td>
                            ) : null}
                            <td data-label={t.table.status}>
                              <StatusBadge
                                status={member.status}
                                label={localizeStatus(member.status)}
                              />
                            </td>
                            {canWriteUsers || canReadRoles ? (
                              <td data-label={t.table.actions}>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {canReadRoles ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      aria-label={
                                        canEditMemberAccess
                                          ? `${sp.editAccess} for ${member.fullName}`
                                          : `${sp.viewAccess} for ${member.fullName}`
                                      }
                                      onClick={() => setAccessTarget(member)}
                                      className="gap-1.5"
                                    >
                                      <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                                      <span>
                                        {canEditMemberAccess ? sp.editAccess : sp.viewAccess}
                                      </span>
                                    </Button>
                                  ) : null}

                                  {canWriteUsers ? (
                                    member.isOwner ? (
                                      <span className="text-xs text-[var(--text-muted)]">
                                        {sp.protectedLabel}
                                      </span>
                                    ) : isSelf ? null : member.status === "ACTIVE" ? (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        aria-label={`Suspend ${member.fullName}`}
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
                                        aria-label={`Activate ${member.fullName}`}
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
                                    )
                                  ) : null}
                                </div>
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </div>
          ) : null}

          {canReadRoles ? (
            <div
              role="tabpanel"
              aria-labelledby={canReadUsers ? "tab-roles-permissions" : undefined}
              hidden={activeTab !== "roles"}
              tabIndex={activeTab === "roles" && filteredRoles.length === 0 ? 0 : undefined}
            >
              <div className="border-b border-[var(--border-subtle)] px-4 py-3">
                <FilterToolbar
                  className="rounded-none border-0 bg-transparent p-0 shadow-none"
                  searchValue={roleSearch}
                  onSearchChange={setRoleSearch}
                  searchInputId="roles-search"
                  searchLabel={sp.roleSearchLabel}
                  searchPlaceholder={sp.roleSearchPlaceholder}
                  summaryText={`${filteredRoles.length} roles`}
                />
              </div>

              {rolesQuery.isError ? (
                <div className="p-4">
                  <Alert variant="destructive">
                    <AlertTitle>Roles unavailable</AlertTitle>
                    <AlertDescription>{rolesQuery.error.message}</AlertDescription>
                  </Alert>
                </div>
              ) : rolesQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton
                    rows={4}
                    columns={canReadUsers ? 6 : 5}
                    label={t.actions.loading}
                  />
                </div>
              ) : filteredRoles.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title={t.emptyStates.noRecords}
                    description={t.emptyStates.tryDifferentFilter}
                    actionLabel={canWriteRoles ? sp.createRoleButton : undefined}
                    onAction={
                      canWriteRoles
                        ? () => setRoleDrawerState({ open: true, mode: "create", role: null })
                        : undefined
                    }
                  />
                </div>
              ) : (
                <ResponsiveTableWrapper
                  headingId="roles-table-heading"
                  mode="scroll"
                  className="erp-table-flush"
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.table.role}</th>
                        <th scope="col">Type</th>
                        {canReadUsers ? <th scope="col">{sp.assignedStaffHeader}</th> : null}
                        <th scope="col">{sp.maxDiscountHeader}</th>
                        <th scope="col">Permissions</th>
                        <th scope="col">{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRoles.map((role) => {
                        const ownerRole = isProtectedOwnerRole(role);
                        const assignedCount = assignedCountByRoleId.get(role.id) ?? 0;
                        const previewCodes = role.permissionCodes.slice(0, 4);
                        const remainingCount = role.permissionCodes.length - previewCodes.length;
                        const discountDec = toDecimal(role.maxDiscountPercent);
                        const barWidthPct = discountDec.lessThan(0)
                          ? "0"
                          : discountDec.greaterThan(100)
                            ? "100"
                            : discountDec.toFixed(0);

                        return (
                          <tr key={role.id}>
                            <td data-label={t.table.role}>
                              <div className="font-medium text-[var(--text-primary)]">
                                {role.name}
                              </div>
                              {role.description ? (
                                <p className="text-xs text-[var(--text-muted)]">
                                  {role.description}
                                </p>
                              ) : null}
                            </td>
                            <td data-label="Type" className="text-xs whitespace-nowrap">
                              <span
                                className={
                                  role.isSystem
                                    ? "inline-flex items-center whitespace-nowrap rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                                    : "inline-flex items-center whitespace-nowrap rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                                }
                              >
                                {role.isSystem ? sp.systemRoleBadge : sp.customRoleBadge}
                              </span>
                            </td>
                            {canReadUsers ? (
                              <td
                                data-label={sp.assignedStaffHeader}
                                className="text-xs font-medium tabular-nums"
                              >
                                {assignedCount}
                              </td>
                            ) : null}
                            <td data-label={sp.maxDiscountHeader} className="whitespace-nowrap">
                              <div className="flex items-center gap-2 font-medium tabular-nums">
                                <span className="whitespace-nowrap">
                                  {role.maxDiscountPercent}%
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="hidden h-1.5 w-14 shrink-0 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] sm:inline-block"
                                >
                                  <span
                                    className="block h-full rounded-[var(--radius-pill)] bg-[var(--accent-interactive)]"
                                    style={{ width: `${barWidthPct}%` }}
                                  />
                                </span>
                              </div>
                            </td>
                            <td data-label="Permissions">
                              <div className="space-y-1">
                                <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                                  {role.permissionCodes.length}
                                  {permissionsCatalog.length > 0
                                    ? ` / ${permissionsCatalog.length}`
                                    : ""}{" "}
                                  {sp.permissionCountSuffix}
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {previewCodes.map((code) => (
                                    <span
                                      key={code}
                                      className="rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                                    >
                                      {code}
                                    </span>
                                  ))}
                                  {remainingCount > 0 ? (
                                    <span className="rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                                      +{remainingCount} more
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                            <td data-label={t.table.actions}>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {ownerRole ? (
                                  <>
                                    <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                                      <Lock className="size-3" aria-hidden="true" />
                                      {sp.protectedLabel}
                                    </span>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      aria-label={`${sp.viewPermissions} for ${role.name}`}
                                      onClick={() =>
                                        setRoleDrawerState({ open: true, mode: "view", role })
                                      }
                                    >
                                      {sp.viewPermissions}
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      aria-label={`${
                                        canWriteRoles ? sp.editPermissions : sp.viewPermissions
                                      } for ${role.name}`}
                                      onClick={() =>
                                        setRoleDrawerState({
                                          open: true,
                                          mode: canWriteRoles ? "edit" : "view",
                                          role,
                                        })
                                      }
                                    >
                                      {canWriteRoles ? sp.editPermissions : sp.viewPermissions}
                                    </Button>
                                    {canWriteRoles && !role.isSystem ? (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        aria-label={`${sp.deleteRole} ${role.name}`}
                                        onClick={() => setDeleteRoleTarget(role)}
                                        className="gap-1 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                                      >
                                        <Trash2 className="size-3.5" aria-hidden="true" />
                                        <span>{sp.deleteRole}</span>
                                      </Button>
                                    ) : null}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Add Staff Drawer */}
      <SlideOverDrawer
        open={addDrawerOpen}
        onClose={() => setAddDrawerOpen(false)}
        title="Add Staff Member"
        description="Provision a new active team member with scoped RBAC role and optional branch lock."
        testId="users-add-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAddDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" form="users-add-form" disabled={createUserMutation.isPending}>
              {createUserMutation.isPending ? "Saving..." : "Add Staff Member"}
            </Button>
          </div>
        }
      >
        <form id="users-add-form" onSubmit={handleCreateStaff} className="space-y-4">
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

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="staff-role">Role</Label>
            <Select
              id="staff-role"
              value={effectiveRoleId}
              onChange={(event) => setRoleId(event.target.value)}
            >
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name} (Max {role.maxDiscountPercent}% disc.)
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="staff-branch">Branch restriction</Label>
            <Select
              id="staff-branch"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
            >
              <option value="">All tenant branches</option>
              {(branchesQuery.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </Select>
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
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setInviteDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" form="users-invite-form" disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? "Sending..." : "Send Invitation"}
            </Button>
          </div>
        }
      >
        <form id="users-invite-form" onSubmit={handleSendInvite} className="space-y-4">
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

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="invite-role">Role</Label>
            <Select
              id="invite-role"
              value={effectiveInviteRoleId}
              onChange={(event) => setInviteRoleId(event.target.value)}
            >
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="invite-branch">Branch restriction</Label>
            <Select
              id="invite-branch"
              value={inviteBranchId}
              onChange={(event) => setInviteBranchId(event.target.value)}
            >
              <option value="">All tenant branches</option>
              {(branchesQuery.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </Select>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Customize Role Permissions Drawer */}
      <RoleEditorDrawer
        open={roleDrawerState.open}
        mode={roleDrawerState.mode}
        role={roleDrawerState.role}
        permissions={permissionsCatalog}
        permissionsLoading={permissionsQuery.isLoading}
        onClose={() => setRoleDrawerState((prev) => ({ ...prev, open: false }))}
        onSaved={(saved, action) => {
          setRoleDrawerState({ open: false, mode: "edit", role: null });
          setFeedbackError(null);
          const msg =
            action === "created"
              ? `Created custom role "${saved.name}" (${saved.permissionCodes.length} permissions).`
              : `Updated permissions for role "${saved.name}".`;
          setFeedbackSuccess(msg);
          pushToast({ title: msg, variant: "success" });
        }}
      />

      {/* Staff Access & Role Assignment Drawer */}
      <StaffAccessDrawer
        open={Boolean(accessTarget)}
        member={accessTarget}
        roles={roles}
        branches={branchesQuery.data ?? []}
        callerIsOwner={callerIsOwner}
        isSelf={Boolean(accessTarget && accessTarget.userId === currentUserId)}
        canWriteUsers={canWriteUsers}
        canWriteRoles={canWriteRoles}
        onClose={() => setAccessTarget(null)}
        onCustomizeRole={(role) => {
          setAccessTarget(null);
          setSelectedTab("roles");
          setRoleDrawerState({ open: true, mode: "edit", role });
        }}
        onSaved={(updated) => {
          setAccessTarget(null);
          setFeedbackError(null);
          const msg = `Updated access assignments for ${updated.fullName}.`;
          setFeedbackSuccess(msg);
          pushToast({ title: msg, variant: "success" });
        }}
      />

      {/* Delete Custom Role Confirmation */}
      <RoleDeleteDialog
        open={Boolean(deleteRoleTarget)}
        role={deleteRoleTarget}
        onClose={() => setDeleteRoleTarget(null)}
        onDeleted={(deleted) => {
          setDeleteRoleTarget(null);
          setFeedbackError(null);
          const msg = `Deleted custom role "${deleted.name}".`;
          setFeedbackSuccess(msg);
          pushToast({ title: msg, variant: "info" });
        }}
      />
    </div>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} columns={5} label="Loading staff directory..." />}>
      <UsersPageContent />
    </Suspense>
  );
}
