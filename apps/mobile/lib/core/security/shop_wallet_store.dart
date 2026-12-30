import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../features/auth/domain/auth_models.dart';

const String _linkedShopsPrefsKey = 'vela_linked_shops_v1';
const int _maxLinkedShops = 20;

/// Non-sensitive metadata for a shop linked in the customer's Vela wallet.
/// Access and refresh tokens remain isolated per shop in [TokenStorage] (Keychain/Keystore).
@immutable
class LinkedShopProfile {
  const LinkedShopProfile({
    required this.tenantCode,
    required this.shopName,
    this.shopNameSecondary,
    required this.customerName,
    required this.customerCode,
    required this.phone,
    required this.lastUsedAt,
  });

  final String tenantCode;
  final String shopName;
  final String? shopNameSecondary;
  final String customerName;
  final String customerCode;
  final String phone;
  final DateTime lastUsedAt;

  Map<String, Object?> toJson() => <String, Object?>{
    'tenantCode': tenantCode,
    'shopName': shopName,
    'shopNameSecondary': shopNameSecondary,
    'customerName': customerName,
    'customerCode': customerCode,
    'phone': phone,
    'lastUsedAt': lastUsedAt.toIso8601String(),
  };

  static LinkedShopProfile? fromJson(Map<String, dynamic> json) {
    final code = (json['tenantCode'] as String? ?? '').trim().toUpperCase();
    final name = (json['shopName'] as String? ?? '').trim();
    if (code.isEmpty || name.isEmpty) {
      return null;
    }
    return LinkedShopProfile(
      tenantCode: code,
      shopName: name,
      shopNameSecondary: (json['shopNameSecondary'] as String?)?.trim(),
      customerName: (json['customerName'] as String? ?? '').trim(),
      customerCode: (json['customerCode'] as String? ?? '').trim(),
      phone: (json['phone'] as String? ?? '').trim(),
      lastUsedAt:
          DateTime.tryParse(json['lastUsedAt'] as String? ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0),
    );
  }
}

@immutable
class ShopWalletState {
  const ShopWalletState({
    this.shops = const <LinkedShopProfile>[],
    this.isLoaded = false,
    this.prefillTenantCode,
    this.prefillPhone,
  });

  final List<LinkedShopProfile> shops;
  final bool isLoaded;
  final String? prefillTenantCode;
  final String? prefillPhone;

  LinkedShopProfile? findByCode(String tenantCode) {
    final normalized = tenantCode.trim().toUpperCase();
    for (final shop in shops) {
      if (shop.tenantCode == normalized) {
        return shop;
      }
    }
    return null;
  }

  ShopWalletState copyWith({
    List<LinkedShopProfile>? shops,
    bool? isLoaded,
    String? prefillTenantCode,
    String? prefillPhone,
    bool clearPrefill = false,
  }) {
    return ShopWalletState(
      shops: shops ?? this.shops,
      isLoaded: isLoaded ?? this.isLoaded,
      prefillTenantCode: clearPrefill ? null : (prefillTenantCode ?? this.prefillTenantCode),
      prefillPhone: clearPrefill ? null : (prefillPhone ?? this.prefillPhone),
    );
  }
}

class ShopWalletController extends Notifier<ShopWalletState> {
  @override
  ShopWalletState build() {
    Future<void>.microtask(_load);
    return const ShopWalletState();
  }

  Future<void> _load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!ref.mounted) {
        return;
      }
      final raw = prefs.getString(_linkedShopsPrefsKey);
      if (raw == null || raw.trim().isEmpty) {
        state = state.copyWith(isLoaded: true);
        return;
      }
      final decoded = jsonDecode(raw);
      if (decoded is! List) {
        state = state.copyWith(isLoaded: true);
        return;
      }
      final parsed =
          decoded
              .whereType<Map<String, dynamic>>()
              .map(LinkedShopProfile.fromJson)
              .whereType<LinkedShopProfile>()
              .toList(growable: false)
            ..sort((a, b) => b.lastUsedAt.compareTo(a.lastUsedAt));
      state = state.copyWith(shops: parsed, isLoaded: true);
    } catch (_) {
      if (ref.mounted) {
        state = state.copyWith(isLoaded: true);
      }
    }
  }

  Future<void> recordSignedInShop(AuthSession session, {String? fallbackTenantCode}) async {
    final rawCode = (session.tenant?.domainCode.trim().isNotEmpty ?? false)
        ? session.tenant!.domainCode
        : (fallbackTenantCode ?? '');
    final code = rawCode.trim().toUpperCase();
    if (code.isEmpty) {
      return;
    }

    final shopName = (session.tenant?.name.trim().isNotEmpty ?? false)
        ? session.tenant!.name.trim()
        : code;
    final profile = LinkedShopProfile(
      tenantCode: code,
      shopName: shopName,
      shopNameSecondary: session.tenant?.nameSecondary?.trim(),
      customerName: (session.customer?.name.trim().isNotEmpty ?? false)
          ? session.customer!.name.trim()
          : session.user.fullName.trim(),
      customerCode: session.customer?.code.trim() ?? '',
      phone: (session.customer?.phone ?? session.user.phone ?? '').trim(),
      lastUsedAt: DateTime.now().toUtc(),
    );

    final next = <LinkedShopProfile>[
      profile,
      ...state.shops.where((item) => item.tenantCode != code),
    ].take(_maxLinkedShops).toList(growable: false);

    state = state.copyWith(shops: next, isLoaded: true, clearPrefill: true);
    await _persist(next);
  }

  Future<void> removeShop(String tenantCode) async {
    final normalized = tenantCode.trim().toUpperCase();
    if (normalized.isEmpty) {
      return;
    }
    final next = state.shops.where((item) => item.tenantCode != normalized).toList(growable: false);
    state = state.copyWith(shops: next, isLoaded: true);
    await _persist(next);
  }

  void setLoginPrefill({String? tenantCode, String? phone}) {
    state = state.copyWith(
      prefillTenantCode: tenantCode?.trim().toUpperCase(),
      prefillPhone: phone?.trim(),
    );
  }

  void clearLoginPrefill() {
    state = state.copyWith(clearPrefill: true);
  }

  Future<void> _persist(List<LinkedShopProfile> shops) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final payload = jsonEncode(shops.map((s) => s.toJson()).toList(growable: false));
      await prefs.setString(_linkedShopsPrefsKey, payload);
    } catch (_) {
      // Non-fatal persistence failure; active Keychain tokens remain authoritative.
    }
  }
}

final shopWalletControllerProvider = NotifierProvider<ShopWalletController, ShopWalletState>(
  ShopWalletController.new,
);
