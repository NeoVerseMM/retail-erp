import '../../../core/preferences/preferences_models.dart';

enum AppActorType {
  customer,
  staff,
  preTenantStaff,
  platform;

  static AppActorType fromApi(String raw) => switch (raw.toUpperCase()) {
    'CUSTOMER' => AppActorType.customer,
    'STAFF' => AppActorType.staff,
    'PRE_TENANT_STAFF' => AppActorType.preTenantStaff,
    'PLATFORM' => AppActorType.platform,
    _ => throw FormatException('Unsupported actorType: $raw'),
  };
}

class AuthUser {
  const AuthUser({
    required this.id,
    required this.fullName,
    this.email,
    this.phone,
    this.platformRole,
  });

  final String id;
  final String fullName;
  final String? email;
  final String? phone;
  final String? platformRole;

  factory AuthUser.fromJson(Map<String, dynamic> json) => AuthUser(
    id: json['id'] as String? ?? '',
    fullName: json['fullName'] as String? ?? '',
    email: json['email'] as String?,
    phone: json['phone'] as String?,
    platformRole: json['platformRole'] as String?,
  );
}

class AuthTenant {
  const AuthTenant({
    required this.id,
    required this.slug,
    required this.name,
    required this.status,
    required this.defaultCurrency,
    required this.currencyScale,
    required this.timezone,
    this.nameSecondary,
    this.workspaceMode = AppWorkspaceMode.live,
    this.organizationGroupSlug,
  });

  final String id;
  final String slug;
  final String name;
  final String? nameSecondary;
  final String status;
  final AppWorkspaceMode workspaceMode;
  final String? organizationGroupSlug;
  final String defaultCurrency;
  final int currencyScale;
  final String timezone;

  factory AuthTenant.fromJson(Map<String, dynamic> json) => AuthTenant(
    id: json['id'] as String? ?? '',
    slug: json['slug'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    status: json['status'] as String? ?? 'ACTIVE',
    workspaceMode: AppWorkspaceMode.fromApi(json['workspaceMode'] as String?),
    organizationGroupSlug: json['organizationGroupSlug'] as String?,
    defaultCurrency: json['defaultCurrency'] as String? ?? 'MMK',
    currencyScale: (json['currencyScale'] as num?)?.toInt() ?? 0,
    timezone: json['timezone'] as String? ?? 'Asia/Yangon',
  );
}

class AuthCustomerSummary {
  const AuthCustomerSummary({
    required this.id,
    required this.code,
    required this.name,
    required this.phone,
    this.nameSecondary,
  });

  final String id;
  final String code;
  final String name;
  final String? nameSecondary;
  final String phone;

  factory AuthCustomerSummary.fromJson(Map<String, dynamic> json) => AuthCustomerSummary(
    id: json['id'] as String? ?? '',
    code: json['code'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    phone: json['phone'] as String? ?? '',
  );
}

class StaffMembership {
  const StaffMembership({
    required this.membershipId,
    required this.tenantId,
    required this.tenantSlug,
    required this.tenantName,
    required this.tenantStatus,
    required this.defaultCurrency,
    required this.currencyScale,
    required this.timezone,
    required this.isOwner,
    required this.status,
    this.tenantNameSecondary,
    this.workspaceMode = AppWorkspaceMode.live,
    this.organizationGroupSlug,
  });

  final String membershipId;
  final String tenantId;
  final String tenantSlug;
  final String tenantName;
  final String? tenantNameSecondary;
  final String tenantStatus;
  final AppWorkspaceMode workspaceMode;
  final String? organizationGroupSlug;
  final String defaultCurrency;
  final int currencyScale;
  final String timezone;
  final bool isOwner;
  final String status;

  factory StaffMembership.fromJson(Map<String, dynamic> json) => StaffMembership(
    membershipId: json['membershipId'] as String? ?? '',
    tenantId: json['tenantId'] as String? ?? '',
    tenantSlug: json['tenantSlug'] as String? ?? '',
    tenantName: json['tenantName'] as String? ?? '',
    tenantNameSecondary: json['tenantNameSecondary'] as String?,
    tenantStatus: json['tenantStatus'] as String? ?? 'ACTIVE',
    workspaceMode: AppWorkspaceMode.fromApi(json['workspaceMode'] as String?),
    organizationGroupSlug: json['organizationGroupSlug'] as String?,
    defaultCurrency: json['defaultCurrency'] as String? ?? 'MMK',
    currencyScale: (json['currencyScale'] as num?)?.toInt() ?? 0,
    timezone: json['timezone'] as String? ?? 'Asia/Yangon',
    isOwner: json['isOwner'] as bool? ?? false,
    status: json['status'] as String? ?? 'ACTIVE',
  );
}

class AuthSession {
  const AuthSession({
    required this.actorType,
    required this.audience,
    required this.requiresTenantSelection,
    required this.user,
    this.tenant,
    this.customer,
    this.branchId,
    this.allowedBranchIds = const <String>[],
    this.maxDiscountPercent,
    this.memberships = const <StaffMembership>[],
    this.permissions = const <String>[],
    this.preferences,
    this.portalPreferences,
  });

  final AppActorType actorType;
  final String audience;
  final bool requiresTenantSelection;
  final AuthUser user;
  final AuthTenant? tenant;
  final AuthCustomerSummary? customer;
  final String? branchId;
  final List<String> allowedBranchIds;
  final String? maxDiscountPercent;
  final List<StaffMembership> memberships;
  final List<String> permissions;
  final UserPreferences? preferences;
  final PortalPreferences? portalPreferences;

  bool hasPermission(String code) => permissions.contains(code);

  AuthSession copyWith({UserPreferences? preferences, PortalPreferences? portalPreferences}) =>
      AuthSession(
        actorType: actorType,
        audience: audience,
        requiresTenantSelection: requiresTenantSelection,
        user: user,
        tenant: tenant,
        customer: customer,
        branchId: branchId,
        allowedBranchIds: allowedBranchIds,
        maxDiscountPercent: maxDiscountPercent,
        memberships: memberships,
        permissions: permissions,
        preferences: preferences ?? this.preferences,
        portalPreferences: portalPreferences ?? this.portalPreferences,
      );

  factory AuthSession.fromJson(Map<String, dynamic> json) {
    final rawMemberships = json['memberships'] as List<dynamic>? ?? const <dynamic>[];
    final rawPermissions = json['permissions'] as List<dynamic>? ?? const <dynamic>[];
    final rawAllowedBranches = json['allowedBranchIds'] as List<dynamic>? ?? const <dynamic>[];
    final tenantMap = json['tenant'] as Map<String, dynamic>?;
    final customerMap = json['customer'] as Map<String, dynamic>?;
    final userMap = json['user'] as Map<String, dynamic>? ?? const <String, dynamic>{};
    final prefsMap = json['preferences'] as Map<String, dynamic>?;
    final portalPrefsMap = json['portalPreferences'] as Map<String, dynamic>?;
    final actorType = AppActorType.fromApi(json['actorType'] as String? ?? '');

    return AuthSession(
      actorType: actorType,
      audience: json['audience'] as String? ?? '',
      requiresTenantSelection:
          json['requiresTenantSelection'] as bool? ?? (actorType == AppActorType.preTenantStaff),
      user: AuthUser.fromJson(userMap),
      tenant: tenantMap != null ? AuthTenant.fromJson(tenantMap) : null,
      customer: customerMap != null ? AuthCustomerSummary.fromJson(customerMap) : null,
      branchId: json['branchId'] as String?,
      allowedBranchIds: rawAllowedBranches.map((e) => e.toString()).toList(growable: false),
      maxDiscountPercent: json['maxDiscountPercent'] as String?,
      memberships: rawMemberships
          .whereType<Map<String, dynamic>>()
          .map(StaffMembership.fromJson)
          .toList(growable: false),
      permissions: rawPermissions.map((e) => e.toString()).toList(growable: false),
      preferences: prefsMap != null ? UserPreferences.fromJson(prefsMap) : null,
      portalPreferences: portalPrefsMap != null ? PortalPreferences.fromJson(portalPrefsMap) : null,
    );
  }
}
