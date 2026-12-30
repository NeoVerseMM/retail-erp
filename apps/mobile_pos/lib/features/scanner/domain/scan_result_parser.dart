import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

enum PosScanIntentType { customer, product }

@immutable
sealed class PosScanIntent {
  const PosScanIntent({required this.code, required this.rawValue});

  const factory PosScanIntent.customer({required String code, required String rawValue}) =
      CustomerScanIntent;

  const factory PosScanIntent.product({required String code, required String rawValue}) =
      ProductScanIntent;

  final String code;
  final String rawValue;

  PosScanIntentType get type;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PosScanIntent &&
          runtimeType == other.runtimeType &&
          code == other.code &&
          rawValue == other.rawValue;

  @override
  int get hashCode => Object.hash(runtimeType, code, rawValue);
}

@immutable
final class CustomerScanIntent extends PosScanIntent {
  const CustomerScanIntent({required super.code, required super.rawValue});

  @override
  PosScanIntentType get type => PosScanIntentType.customer;
}

@immutable
final class ProductScanIntent extends PosScanIntent {
  const ProductScanIntent({required super.code, required super.rawValue});

  @override
  PosScanIntentType get type => PosScanIntentType.product;
}

/// Pure Dart scanner payload parser classifying raw camera/USB scans into either:
/// - [CustomerScanIntent] (Vela Member Pass QR: `CUST-...`, `vela://member/...`, or JSON `{"type":"VELA_MEMBER","code":"..."}`)
/// - [ProductScanIntent] (EAN-13, UPC, Code-128, QR SKU, normalizing Myanmar digits to ASCII)
abstract final class ScanResultParser {
  static final RegExp _controlChars = RegExp(r'[\x00-\x1F\x7F]+');
  static final RegExp _custPrefix = RegExp(r'^CUST-[A-Z0-9_-]+$', caseSensitive: false);

  static PosScanIntent? parse(String rawInput) {
    final cleaned = rawInput.replaceAll(_controlChars, ' ').trim();
    if (cleaned.isEmpty) return null;

    // 1) Structured JSON Vela Member Pass QR: {"type":"VELA_MEMBER","code":"CUST-..."}
    if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
      try {
        final decoded = jsonDecode(cleaned);
        if (decoded is Map<String, dynamic>) {
          final kind = (decoded['type'] as String? ?? '').trim().toUpperCase();
          if (kind == 'VELA_MEMBER') {
            final rawCode =
                (decoded['code'] ??
                        decoded['customerCode'] ??
                        decoded['memberCode'] ??
                        decoded['id'])
                    ?.toString();
            if (rawCode != null) {
              final normalized = normalizeMyanmarDigits(rawCode).trim();
              if (normalized.isNotEmpty) {
                return PosScanIntent.customer(
                  code: normalized.toUpperCase().startsWith('CUST-')
                      ? normalized.toUpperCase()
                      : normalized,
                  rawValue: cleaned,
                );
              }
            }
          }
        }
      } catch (_) {
        // Fall through to URI / direct code parsing.
      }
    }

    // 2) Vela Member Pass deep-link URI: vela://member/<code-or-id>
    final uri = Uri.tryParse(cleaned);
    if (uri != null && uri.scheme.toLowerCase() == 'vela' && uri.host.toLowerCase() == 'member') {
      final segments = uri.pathSegments.where((s) => s.trim().isNotEmpty).toList(growable: false);
      if (segments.isEmpty) {
        return null;
      }
      // Dart's Uri.pathSegments already percent-decodes each segment cleanly.
      final rawSegment = segments.first.trim();
      final normalized = normalizeMyanmarDigits(rawSegment).trim();
      if (normalized.isEmpty) {
        return null;
      }
      return PosScanIntent.customer(
        code: normalized.toUpperCase().startsWith('CUST-') ? normalized.toUpperCase() : normalized,
        rawValue: cleaned,
      );
    }

    // 3) Direct Customer Member Pass code: CUST-... (case-insensitive, Myanmar-digit safe)
    final normalizedAscii = normalizeMyanmarDigits(cleaned).trim();
    if (_custPrefix.hasMatch(normalizedAscii)) {
      return PosScanIntent.customer(code: normalizedAscii.toUpperCase(), rawValue: cleaned);
    }

    // 4) Default: Product barcode / SKU (EAN-13, Code-128, QR SKU)
    return PosScanIntent.product(code: normalizedAscii, rawValue: cleaned);
  }
}
