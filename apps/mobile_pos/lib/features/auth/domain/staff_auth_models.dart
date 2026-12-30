import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

/// Server-persisted staff preferences returned by `/api/v1/auth/staff/login`,
/// `/api/v1/auth/staff/pin-login`, `/api/v1/auth/me`, and `/api/v1/users/me/preferences`.
@immutable
class StaffServerPreferences {
  const StaffServerPreferences({
    this.themeMode = AppThemePreference.system,
    this.locale = AppLocaleCode.en,
    this.tableDensity = comfortableDensity,
    this.updatedAt,
  });

  static const String comfortableDensity = 'COMFORTABLE';
  static const String compactDensity = 'COMPACT';

  final AppThemePreference themeMode;
  final AppLocaleCode locale;
  final String tableDensity;
  final String? updatedAt;

  bool get isCompact => normalizeTableDensity(tableDensity) == compactDensity;

  static String normalizeTableDensity(String? raw) {
    return raw?.trim().toUpperCase() == compactDensity ? compactDensity : comfortableDensity;
  }

  factory StaffServerPreferences.fromJson(Map<String, dynamic> json) {
    final rawUpdatedAt = (json['updatedAt'] as String?)?.trim();
    return StaffServerPreferences(
      themeMode: AppThemePreference.fromApi(json['themeMode'] as String?),
      locale: AppLocaleCode.fromApi(json['locale'] as String?),
      tableDensity: normalizeTableDensity(json['tableDensity'] as String?),
      updatedAt: (rawUpdatedAt != null && rawUpdatedAt.isNotEmpty) ? rawUpdatedAt : null,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'themeMode': themeMode.apiValue,
    'locale': locale.apiValue,
    'tableDensity': normalizeTableDensity(tableDensity),
    if (updatedAt != null && updatedAt!.isNotEmpty) 'updatedAt': updatedAt,
  };

  StaffServerPreferences copyWith({
    AppThemePreference? themeMode,
    AppLocaleCode? locale,
    String? tableDensity,
    String? updatedAt,
    bool clearUpdatedAt = false,
  }) {
    return StaffServerPreferences(
      themeMode: themeMode ?? this.themeMode,
      locale: locale ?? this.locale,
      tableDensity: tableDensity != null ? normalizeTableDensity(tableDensity) : this.tableDensity,
      updatedAt: clearUpdatedAt ? null : (updatedAt ?? this.updatedAt),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is StaffServerPreferences &&
          runtimeType == other.runtimeType &&
          themeMode == other.themeMode &&
          locale == other.locale &&
          normalizeTableDensity(tableDensity) == normalizeTableDensity(other.tableDensity) &&
          updatedAt == other.updatedAt;

  @override
  int get hashCode =>
      Object.hash(themeMode, locale, normalizeTableDensity(tableDensity), updatedAt);
}

@immutable
class StaffSession {
  const StaffSession({
    required this.actorType,
    required this.audience,
    required this.userId,
    required this.fullName,
    required this.email,
    this.phone,
    required this.tenantId,
    required this.domainCode,
    required this.shopName,
    this.shopNameSecondary,
    required this.defaultCurrency,
    required this.currencyScale,
    required this.branchId,
    this.allowedBranchIds = const <String>[],
    required this.maxDiscountPercent,
    required this.permissions,
    this.sessionKind = 'PASSWORD',
    this.terminalId,
    this.cashDrawerId,
    this.preferences,
  });

  final String actorType;
  final String audience;
  final String userId;
  final String fullName;
  final String email;
  final String? phone;
  final String tenantId;
  final String domainCode;
  final String shopName;
  final String? shopNameSecondary;
  final String defaultCurrency;
  final int currencyScale;
  final String branchId;
  final List<String> allowedBranchIds;
  final String maxDiscountPercent;
  final List<String> permissions;
  final String sessionKind;
  final String? terminalId;
  final String? cashDrawerId;
  final StaffServerPreferences? preferences;

  bool get isStaff => actorType.toUpperCase() == 'STAFF' && audience == 'retail-erp:staff';

  static Map<String, dynamic>? _asStringKeyMap(Object? value) {
    if (value is Map<String, dynamic>) {
      return value;
    }
    if (value is Map<dynamic, dynamic>) {
      return value.map((Object? k, Object? v) => MapEntry<String, dynamic>(k.toString(), v));
    }
    return null;
  }

  static String? _nonEmptyTrimmed(Object? raw) {
    if (raw is! String) return null;
    final trimmed = raw.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  factory StaffSession.fromJson(Map<String, dynamic> json) {
    final user = _asStringKeyMap(json['user']) ?? const <String, dynamic>{};
    final tenant = _asStringKeyMap(json['tenant']) ?? const <String, dynamic>{};
    final allowedBranches = ((json['allowedBranchIds'] as List<dynamic>?) ?? const <dynamic>[])
        .map((e) => e.toString())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
    final rawBranchId = (json['branchId'] as String? ?? '').trim();
    final rawSessionKind = (json['sessionKind'] as String? ?? '').trim().toUpperCase();
    final rawPreferences = _asStringKeyMap(json['preferences']);

    return StaffSession(
      actorType: (json['actorType'] as String? ?? '').trim().toUpperCase(),
      audience: (json['audience'] as String? ?? '').trim(),
      userId: user['id'] as String? ?? '',
      fullName: user['fullName'] as String? ?? '',
      email: user['email'] as String? ?? '',
      phone: _nonEmptyTrimmed(user['phone']),
      tenantId: tenant['id'] as String? ?? '',
      domainCode: (tenant['domainCode'] as String? ?? '').trim().toUpperCase(),
      shopName: tenant['name'] as String? ?? '',
      shopNameSecondary: _nonEmptyTrimmed(tenant['nameSecondary']),
      defaultCurrency: tenant['defaultCurrency'] as String? ?? 'MMK',
      currencyScale: (tenant['currencyScale'] as num?)?.toInt() ?? MoneyFormatter.defaultMoneyScale,
      branchId: rawBranchId.isNotEmpty
          ? rawBranchId
          : (allowedBranches.isNotEmpty ? allowedBranches.first : ''),
      allowedBranchIds: allowedBranches,
      maxDiscountPercent: json['maxDiscountPercent']?.toString() ?? '0',
      permissions: ((json['permissions'] as List<dynamic>?) ?? const <dynamic>[])
          .map((e) => e.toString())
          .toList(growable: false),
      sessionKind: rawSessionKind.isNotEmpty ? rawSessionKind : 'PASSWORD',
      terminalId: _nonEmptyTrimmed(json['terminalId']),
      cashDrawerId: _nonEmptyTrimmed(json['cashDrawerId']),
      preferences: rawPreferences != null ? StaffServerPreferences.fromJson(rawPreferences) : null,
    );
  }

  /// Serializes non-secret session metadata for offline-first cold restart recovery.
  /// Never includes bearer tokens, refresh tokens, passwords, or PINs.
  Map<String, Object?> toJson() => <String, Object?>{
    'actorType': actorType,
    'audience': audience,
    'user': <String, Object?>{
      'id': userId,
      'fullName': fullName,
      'email': email,
      if (phone != null && phone!.isNotEmpty) 'phone': phone,
    },
    'tenant': <String, Object?>{
      'id': tenantId,
      'domainCode': domainCode,
      'name': shopName,
      if (shopNameSecondary != null && shopNameSecondary!.isNotEmpty)
        'nameSecondary': shopNameSecondary,
      'defaultCurrency': defaultCurrency,
      'currencyScale': currencyScale,
    },
    'branchId': branchId,
    'allowedBranchIds': allowedBranchIds,
    'maxDiscountPercent': maxDiscountPercent,
    'permissions': permissions,
    'sessionKind': sessionKind,
    if (terminalId != null && terminalId!.isNotEmpty) 'terminalId': terminalId,
    if (cashDrawerId != null && cashDrawerId!.isNotEmpty) 'cashDrawerId': cashDrawerId,
    if (preferences != null) 'preferences': preferences!.toJson(),
  };

  StaffSession copyWith({
    String? actorType,
    String? audience,
    String? userId,
    String? fullName,
    String? email,
    String? phone,
    bool clearPhone = false,
    String? tenantId,
    String? domainCode,
    String? shopName,
    String? shopNameSecondary,
    bool clearShopNameSecondary = false,
    String? defaultCurrency,
    int? currencyScale,
    String? branchId,
    List<String>? allowedBranchIds,
    String? maxDiscountPercent,
    List<String>? permissions,
    String? sessionKind,
    String? terminalId,
    bool clearTerminalId = false,
    String? cashDrawerId,
    bool clearCashDrawerId = false,
    StaffServerPreferences? preferences,
    bool clearPreferences = false,
  }) {
    return StaffSession(
      actorType: actorType ?? this.actorType,
      audience: audience ?? this.audience,
      userId: userId ?? this.userId,
      fullName: fullName ?? this.fullName,
      email: email ?? this.email,
      phone: clearPhone ? null : (phone ?? this.phone),
      tenantId: tenantId ?? this.tenantId,
      domainCode: domainCode ?? this.domainCode,
      shopName: shopName ?? this.shopName,
      shopNameSecondary: clearShopNameSecondary
          ? null
          : (shopNameSecondary ?? this.shopNameSecondary),
      defaultCurrency: defaultCurrency ?? this.defaultCurrency,
      currencyScale: currencyScale ?? this.currencyScale,
      branchId: branchId ?? this.branchId,
      allowedBranchIds: allowedBranchIds ?? this.allowedBranchIds,
      maxDiscountPercent: maxDiscountPercent ?? this.maxDiscountPercent,
      permissions: permissions ?? this.permissions,
      sessionKind: sessionKind ?? this.sessionKind,
      terminalId: clearTerminalId ? null : (terminalId ?? this.terminalId),
      cashDrawerId: clearCashDrawerId ? null : (cashDrawerId ?? this.cashDrawerId),
      preferences: clearPreferences ? null : (preferences ?? this.preferences),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is StaffSession &&
          runtimeType == other.runtimeType &&
          actorType == other.actorType &&
          audience == other.audience &&
          userId == other.userId &&
          fullName == other.fullName &&
          email == other.email &&
          phone == other.phone &&
          tenantId == other.tenantId &&
          domainCode == other.domainCode &&
          shopName == other.shopName &&
          shopNameSecondary == other.shopNameSecondary &&
          defaultCurrency == other.defaultCurrency &&
          currencyScale == other.currencyScale &&
          branchId == other.branchId &&
          listEquals(allowedBranchIds, other.allowedBranchIds) &&
          maxDiscountPercent == other.maxDiscountPercent &&
          listEquals(permissions, other.permissions) &&
          sessionKind == other.sessionKind &&
          terminalId == other.terminalId &&
          cashDrawerId == other.cashDrawerId &&
          preferences == other.preferences;

  @override
  int get hashCode => Object.hashAll(<Object?>[
    actorType,
    audience,
    userId,
    fullName,
    email,
    phone,
    tenantId,
    domainCode,
    shopName,
    shopNameSecondary,
    defaultCurrency,
    currencyScale,
    branchId,
    Object.hashAll(allowedBranchIds),
    maxDiscountPercent,
    Object.hashAll(permissions),
    sessionKind,
    terminalId,
    cashDrawerId,
    preferences,
  ]);
}
