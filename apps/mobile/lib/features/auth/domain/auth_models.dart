import '../../../core/money/money_formatter.dart';
import '../../../core/preferences/preferences_models.dart';

enum AppActorType {
  customer,
  unknown;

  static AppActorType fromApi(String raw) => switch (raw.toUpperCase()) {
    'CUSTOMER' => AppActorType.customer,
    _ => AppActorType.unknown,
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
    this.domainCode = '',
    this.nameSecondary,
  });

  final String id;
  final String slug;
  final String domainCode;
  final String name;
  final String? nameSecondary;
  final String status;
  final String defaultCurrency;
  final int currencyScale;
  final String timezone;

  factory AuthTenant.fromJson(Map<String, dynamic> json) => AuthTenant(
    id: json['id'] as String? ?? '',
    slug: json['slug'] as String? ?? '',
    domainCode: json['domainCode'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    status: json['status'] as String? ?? 'ACTIVE',
    defaultCurrency: json['defaultCurrency'] as String? ?? 'MMK',
    currencyScale: (json['currencyScale'] as num?)?.toInt() ?? MoneyFormatter.defaultMoneyScale,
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

class AuthSession {
  const AuthSession({
    required this.actorType,
    required this.audience,
    required this.user,
    this.tenant,
    this.customer,
    this.portalPreferences,
    this.permissions,
    this.disabledModules,
  });

  final AppActorType actorType;
  final String audience;
  final AuthUser user;
  final AuthTenant? tenant;
  final AuthCustomerSummary? customer;
  final PortalPreferences? portalPreferences;
  final Set<String>? permissions;
  final Set<String>? disabledModules;

  AuthSession copyWith({
    PortalPreferences? portalPreferences,
    Set<String>? permissions,
    Set<String>? disabledModules,
  }) => AuthSession(
    actorType: actorType,
    audience: audience,
    user: user,
    tenant: tenant,
    customer: customer,
    portalPreferences: portalPreferences ?? this.portalPreferences,
    permissions: permissions ?? this.permissions,
    disabledModules: disabledModules ?? this.disabledModules,
  );

  static Set<String>? _parseStringSet(Object? raw) {
    if (raw is! Iterable<Object?>) {
      return null;
    }
    final normalized = raw
        .map((Object? item) => item?.toString().trim() ?? '')
        .where((String s) => s.isNotEmpty)
        .toSet();
    // Standard CUSTOMER portal auth payloads return `permissions: []` because
    // customers do not carry staff RBAC permission keys. Treat an empty list
    // as omitted so callers can fall back to `capabilities` or default portal
    // access unless explicitly restricted by `disabledModules`.
    return normalized.isEmpty ? null : Set<String>.unmodifiable(normalized);
  }

  static Set<String>? _parseDisabledModules(
    Map<String, dynamic> json,
    Map<String, dynamic>? tenantMap,
  ) {
    final disabled = <String>{};

    void addList(Object? raw) {
      if (raw is Iterable<Object?>) {
        for (final item in raw) {
          final value = item?.toString().trim() ?? '';
          if (value.isNotEmpty) {
            disabled.add(value);
          }
        }
      }
    }

    void addFalseFlags(Object? raw) {
      if (raw is Map<dynamic, dynamic>) {
        for (final entry in raw.entries) {
          if (entry.value == false) {
            final key = entry.key.toString().trim();
            if (key.isNotEmpty) {
              disabled.add(key);
            }
          }
        }
      }
    }

    addList(json['disabledModules']);
    addList(tenantMap?['disabledModules']);
    addFalseFlags(json['portalCapabilities']);
    addFalseFlags(tenantMap?['features']);
    addFalseFlags(tenantMap?['modules']);

    return disabled.isEmpty ? null : Set<String>.unmodifiable(disabled);
  }

  factory AuthSession.fromJson(Map<String, dynamic> json) {
    final tenantMap = json['tenant'] as Map<String, dynamic>?;
    final customerMap = json['customer'] as Map<String, dynamic>?;
    final userMap = json['user'] as Map<String, dynamic>? ?? const <String, dynamic>{};
    final portalPrefsMap = json['portalPreferences'] as Map<String, dynamic>?;
    final actorType = AppActorType.fromApi(json['actorType'] as String? ?? '');
    final permissions =
        _parseStringSet(json['permissions']) ?? _parseStringSet(json['capabilities']);
    final disabledModules = _parseDisabledModules(json, tenantMap);

    return AuthSession(
      actorType: actorType,
      audience: json['audience'] as String? ?? '',
      user: AuthUser.fromJson(userMap),
      tenant: tenantMap != null ? AuthTenant.fromJson(tenantMap) : null,
      customer: customerMap != null ? AuthCustomerSummary.fromJson(customerMap) : null,
      portalPreferences: portalPrefsMap != null ? PortalPreferences.fromJson(portalPrefsMap) : null,
      permissions: permissions,
      disabledModules: disabledModules,
    );
  }
}
