import 'package:decimal/decimal.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mocktail/mocktail.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';
import 'package:vela_pos/core/config/pos_app_config.dart';
import 'package:vela_pos/core/network/pos_api_client.dart';
import 'package:vela_pos/features/approvals/data/remote_approval_repository.dart';
import 'package:vela_pos/features/approvals/domain/approval_models.dart';
import 'package:vela_pos/features/approvals/domain/approval_repository.dart';
import 'package:vela_pos/features/approvals/presentation/manager_approval_sheets.dart';
import 'package:vela_pos/features/auth/domain/staff_auth_models.dart';
import 'package:vela_pos/features/held_carts/data/remote_held_cart_repository.dart';
import 'package:vela_pos/features/held_carts/domain/held_cart_models.dart';
import 'package:vela_pos/features/held_carts/domain/held_cart_repository.dart';
import 'package:vela_pos/features/held_carts/presentation/held_carts_sheet.dart';
import 'package:vela_pos/features/pin_switch/data/remote_pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/data/secure_pin_terminal_storage.dart';
import 'package:vela_pos/features/pin_switch/domain/pin_switch_models.dart';
import 'package:vela_pos/features/pin_switch/domain/pin_switch_repository.dart';
import 'package:vela_pos/features/pin_switch/presentation/pin_switch_sheet.dart';
import 'package:vela_pos/features/scanner/data/remote_product_lookup_repository.dart';
import 'package:vela_pos/features/scanner/domain/product_lookup_repository.dart';
import 'package:vela_pos/features/scanner/domain/scan_result_parser.dart';
import 'package:vela_pos/features/scanner/presentation/barcode_scanner_sheet.dart';
import 'package:vela_pos/features/shifts/data/remote_shift_repository.dart';
import 'package:vela_pos/features/shifts/domain/shift_models.dart';
import 'package:vela_pos/features/shifts/domain/shift_repository.dart';
import 'package:vela_pos/features/shifts/presentation/cash_shift_sheet.dart';

class _MockFlutterSecureStorage extends Mock implements FlutterSecureStorage {}

const _cashierSession = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'user-cashier-1',
  fullName: 'Su Su Cashier',
  email: 'cashier@duwunstar.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  branchId: '11111111-1111-4111-8111-111111111111',
  allowedBranchIds: <String>['11111111-1111-4111-8111-111111111111'],
  maxDiscountPercent: '5',
  permissions: <String>['sales.create', 'cash.session.operate'],
);

const _managerSession = StaffSession(
  actorType: 'STAFF',
  audience: 'retail-erp:staff',
  userId: 'user-manager-1',
  fullName: 'U Kyaw Manager',
  email: 'manager@duwunstar.com',
  tenantId: 'tenant-duwunstar',
  domainCode: 'DUWUNSTAR',
  shopName: 'Duwun Star Main',
  defaultCurrency: 'MMK',
  currencyScale: 0,
  branchId: '11111111-1111-4111-8111-111111111111',
  allowedBranchIds: <String>['11111111-1111-4111-8111-111111111111'],
  maxDiscountPercent: '20',
  permissions: <String>[
    'sales.create',
    'cash.session.operate',
    'cash.session.review',
    'pos.terminals.manage',
  ],
);

const _branchId = '11111111-1111-4111-8111-111111111111';
const _drawerId = '22222222-2222-4222-8222-222222222222';
const _sessionId = '33333333-3333-4333-8333-333333333333';
const _terminalId = '44444444-4444-4444-8444-444444444444';
const _membershipId = '55555555-5555-4555-8555-555555555555';
const _customerId = '66666666-6666-4666-8666-666666666666';
const _productId = '77777777-7777-4777-8777-777777777777';
const _unitId = '88888888-8888-4888-8888-888888888888';
const _saleId = '99999999-9999-4999-8999-999999999999';

CashierSession _sampleOpenSession() => const CashierSession(
  id: _sessionId,
  branchId: _branchId,
  branchCode: 'MAIN',
  branchName: 'Main Shop',
  cashDrawerId: _drawerId,
  cashDrawerCode: 'DRW-1',
  cashDrawerName: 'Main Counter Drawer',
  sessionNumber: 'CSH-MAIN-20261229-0001',
  businessDate: '2026-12-29',
  status: 'OPEN',
  cashierUserId: 'user-cashier-1',
  cashierMembershipId: _membershipId,
  cashierName: 'Su Su Cashier',
  openedAt: '2026-12-29T08:00:00Z',
  openingFloat: '50000',
);

CashierSessionSummary _sampleSummary({String expectedCash = '125000', String cashDrops = '0'}) =>
    CashierSessionSummary(
      session: _sampleOpenSession(),
      expectedCash: expectedCash,
      cashBreakdown: SessionCashBreakdown(
        openingFloat: '50000',
        cashSales: '75000',
        customerCashCollections: '0',
        otherCashIn: '0',
        cashRefunds: '0',
        cashExpenses: '0',
        supplierCashPayments: '0',
        cashDrops: cashDrops,
        cashPaymentReversals: '0',
        totalCashIn: '75000',
        totalCashOut: cashDrops,
        expectedClosingCash: expectedCash,
      ),
      salesCount: 6,
      salesTotal: '145000',
      paymentsByMethod: const <SessionPaymentMethodSummary>[
        SessionPaymentMethodSummary(paymentMethod: 'CASH', count: 4, totalAmount: '75000'),
        SessionPaymentMethodSummary(paymentMethod: 'KPAY', count: 2, totalAmount: '70000'),
      ],
    );

class _FakeApprovalRepository implements ApprovalRepository {
  ManagerApprovalAction? lastAction;
  Map<String, String>? lastBinding;
  String? lastPin;
  DiscountOverrideRequest? lastDiscountRequest;

  @override
  Future<List<ApproverOption>> listEligibleApprovers({
    required String branchId,
    String? action,
  }) async => const <ApproverOption>[
    ApproverOption(
      membershipId: _membershipId,
      userId: 'user-manager-1',
      displayName: 'U Kyaw Manager',
    ),
  ];

  @override
  Future<ManagerApprovalResult> requestManagerApproval({
    required ManagerApprovalAction action,
    required String branchId,
    required Map<String, String> binding,
    required String approverMembershipId,
    required String approverPin,
    required String reason,
  }) async {
    lastAction = action;
    lastBinding = binding;
    lastPin = approverPin;
    return ManagerApprovalResult(
      approvalToken: 'appr-token-xyz',
      expiresAt: '2026-12-29T16:00:00Z',
      approvedById: 'user-manager-1',
      approvedByName: 'U Kyaw Manager',
      action: action,
      bindingHash: 'hash-123',
    );
  }

  @override
  Future<DiscountOverrideResult> requestDiscountOverride(DiscountOverrideRequest request) async {
    lastDiscountRequest = request;
    return const DiscountOverrideResult(
      overrideToken: 'disc-override-token-789',
      expiresAt: '2026-12-29T16:00:00Z',
      approvedById: 'user-manager-1',
      approvedByName: 'U Kyaw Manager',
      effectiveDiscountPercent: '12.50',
      approvedDiscountTotal: '25000.00',
      cartPayloadHash: 'cart-hash-999',
    );
  }
}

class _FakeShiftRepository implements ShiftRepository {
  _FakeShiftRepository({this.isOpen = false, this.withPendingHandover = false});

  bool isOpen;
  bool withPendingHandover;
  String expectedCash = '125000';
  String cashDrops = '0';
  String? lastOpenHandoverId;
  String? lastMovementApprovalToken;
  String? lastCloseVarianceReason;
  ShiftCloseReason? lastCloseReason;

  @override
  Future<List<CashDrawer>> listDrawers({required String branchId}) async => const <CashDrawer>[
    CashDrawer(
      id: _drawerId,
      branchId: _branchId,
      branchCode: 'MAIN',
      branchName: 'Main Shop',
      code: 'DRW-1',
      name: 'Main Counter Drawer',
      defaultOpeningFloat: '50000',
    ),
  ];

  @override
  Future<CurrentCashierSessionStatus> getCurrentSession({
    required String branchId,
    String? cashDrawerId,
  }) async {
    if (isOpen) {
      return CurrentCashierSessionStatus(session: _sampleOpenSession(), activeDrawerCount: 1);
    }
    if (withPendingHandover) {
      return const CurrentCashierSessionStatus(
        activeDrawerCount: 1,
        pendingHandover: PendingHandover(
          sessionId: 'prev-handover-id',
          sessionNumber: 'CSH-MAIN-20261229-0000',
          cashDrawerId: _drawerId,
          cashDrawerCode: 'DRW-1',
          cashDrawerName: 'Main Counter Drawer',
          cashierUserId: 'user-prev',
          cashierName: 'Daw Mya Cashier',
          closedAt: '2026-12-29T07:55:00Z',
        ),
      );
    }
    return const CurrentCashierSessionStatus(
      activeDrawerCount: 1,
      openingFloatSuggestion: OpeningFloatSuggestion(
        source: 'PREVIOUS_DESIGNATED_FLOAT',
        suggestedOpeningFloat: '50000',
        drawerDefaultOpeningFloat: '50000',
        requiresOverrideApproval: true,
      ),
    );
  }

  @override
  Future<CashierSession> openSession({
    required String branchId,
    String? cashDrawerId,
    required String openingFloatAmount,
    required int currencyScale,
    String? openingNote,
    String? floatOverrideReason,
    String? overrideApprovalToken,
    String? handoverFromSessionId,
    String? handoverNote,
    String? idempotencyKey,
  }) async {
    lastOpenHandoverId = handoverFromSessionId;
    isOpen = true;
    withPendingHandover = false;
    return _sampleOpenSession();
  }

  @override
  Future<CashierSessionSummary> getSessionSummary(String sessionId) async =>
      _sampleSummary(expectedCash: expectedCash, cashDrops: cashDrops);

  @override
  Future<CashierSessionSummary> recordCashMovement({
    required String sessionId,
    required CashMovementKind type,
    required String amount,
    required int currencyScale,
    required String reason,
    String? approvalToken,
    String? idempotencyKey,
  }) async {
    lastMovementApprovalToken = approvalToken;
    if (type == CashMovementKind.cashDrop) {
      cashDrops = amount;
      expectedCash = (MoneyFormatter.parseOrZero(expectedCash) - MoneyFormatter.parseOrZero(amount))
          .toString();
    } else {
      expectedCash = (MoneyFormatter.parseOrZero(expectedCash) + MoneyFormatter.parseOrZero(amount))
          .toString();
    }
    return _sampleSummary(expectedCash: expectedCash, cashDrops: cashDrops);
  }

  @override
  Future<CashierSession> closeSession({
    required String sessionId,
    required String actualClosingCash,
    required int currencyScale,
    required ShiftCloseReason closeReason,
    String? varianceReason,
    String? closingNote,
    String? designatedNextFloat,
    String? idempotencyKey,
  }) async {
    lastCloseReason = closeReason;
    lastCloseVarianceReason = varianceReason;
    isOpen = false;
    return CashierSession(
      id: _sessionId,
      branchId: _branchId,
      cashDrawerId: _drawerId,
      sessionNumber: 'CSH-MAIN-20261229-0001',
      businessDate: '2026-12-29',
      status: 'CLOSED',
      cashierUserId: 'user-cashier-1',
      cashierMembershipId: _membershipId,
      cashierName: 'Su Su Cashier',
      openedAt: '2026-12-29T08:00:00Z',
      openingFloat: '50000',
      closeReason: closeReason,
      actualClosingCash: actualClosingCash,
      expectedClosingCash: expectedCash,
      varianceReason: varianceReason,
    );
  }
}

class _FakePinSwitchRepository implements PinSwitchRepository {
  String? lastRegisteredName;
  String? lastLoginPin;
  String? lastLoginMembershipId;
  int fetchPinRosterCalls = 0;
  final List<String> revokedTerminalIds = <String>[];

  @override
  Future<RegisterTerminalResult> registerTerminal({
    required String name,
    required String branchId,
    required String cashDrawerId,
  }) async {
    lastRegisteredName = name;
    return RegisterTerminalResult(
      terminal: PosTerminalInfo(
        id: _terminalId,
        branchId: branchId,
        cashDrawerId: cashDrawerId,
        cashDrawerName: 'Main Counter Drawer',
        name: name,
      ),
      deviceToken: 'secret-device-token-1234567890',
      domainCode: 'DUWUNSTAR',
    );
  }

  @override
  Future<List<PinRosterMember>> fetchPinRoster({
    required String domainCode,
    required String terminalId,
    required String deviceToken,
  }) async {
    fetchPinRosterCalls += 1;
    return const <PinRosterMember>[
      PinRosterMember(membershipId: _membershipId, userId: 'user-cashier-2', displayName: 'Mg Mg'),
      PinRosterMember(
        membershipId: '55555555-5555-4555-8555-555555555556',
        userId: 'user-cashier-3',
        displayName: 'Aye Aye',
      ),
    ];
  }

  @override
  Future<void> revokeTerminal({required String terminalId, String? reason}) async {
    revokedTerminalIds.add(terminalId);
  }

  @override
  Future<PinSwitchAuthResult> pinLogin({
    required String domainCode,
    required String terminalId,
    required String deviceToken,
    required String membershipId,
    required String pin,
  }) async {
    lastLoginMembershipId = membershipId;
    lastLoginPin = pin;
    return const PinSwitchAuthResult(
      session: _cashierSession,
      accessToken: 'new-access-jwt',
      refreshToken: 'new-refresh-jwt',
      sessionKind: 'POS_PIN',
      terminalId: _terminalId,
      cashDrawerId: _drawerId,
    );
  }
}

class _FakeHeldCartRepository implements HeldCartRepository {
  _FakeHeldCartRepository(this.drafts);

  List<HeldSaleRecord> drafts;
  final List<String> voidedIds = <String>[];

  @override
  Future<List<HeldSaleRecord>> listDrafts({
    required String branchId,
    int page = 1,
    int limit = 50,
  }) async => List<HeldSaleRecord>.of(drafts);

  @override
  Future<HeldSaleRecord> parkCart(ParkCartRequest request) async => drafts.first;

  @override
  Future<HeldSaleRecord> updateDraft({
    required String saleId,
    required UpdateHeldCartRequest request,
  }) async => drafts.first;

  @override
  Future<HeldSaleRecord> voidDraft(String saleId) async {
    voidedIds.add(saleId);
    final match = drafts.firstWhere((d) => d.id == saleId);
    drafts = drafts.where((d) => d.id != saleId).toList();
    return match;
  }
}

Widget _wrapTestApp(Widget child, {List<dynamic> overrides = const <dynamic>[]}) {
  return ProviderScope(
    overrides: overrides.cast(),
    child: MaterialApp(
      theme: AppTheme.light(),
      home: Scaffold(body: child),
    ),
  );
}

void main() {
  group('ShiftMoneyMath (exact Decimal precision & currencyScale)', () {
    test('formats opening float and movement amounts strictly to currencyScale and rejects excess decimals', () {
      expect(ShiftMoneyMath.formatForApi('50000', 0), '50000');
      expect(ShiftMoneyMath.formatForApi('၅၀၀၀၀', 0), '50000');
      expect(ShiftMoneyMath.formatForApi('50000', 2), '50000.00');
      expect(ShiftMoneyMath.formatForApi('125.5', 2), '125.50');

      expect(() => ShiftMoneyMath.formatForApi('50000.5', 0), throwsFormatException);
      expect(() => ShiftMoneyMath.formatForApi('50000.123', 2), throwsFormatException);
      expect(() => ShiftMoneyMath.formatForApi('-100', 0), throwsFormatException);
    });

    test('computes exact Decimal shift variance and validates designatedNextFloat', () {
      final shortVar = ShiftMoneyMath.calculateVariance(
        expectedCash: '125000',
        actualCash: '120000',
        currencyScale: 0,
      );
      expect(shortVar, Decimal.fromInt(-5000));
      expect(
        ShiftMoneyMath.requiresVarianceReason(
          expectedCash: '125000',
          actualCash: '120000',
          currencyScale: 0,
        ),
        isTrue,
      );

      final exactVar = ShiftMoneyMath.calculateVariance(
        expectedCash: '125000.50',
        actualCash: '125000.5',
        currencyScale: 2,
      );
      expect(exactVar, Decimal.zero);
      expect(
        ShiftMoneyMath.requiresVarianceReason(
          expectedCash: '125000.50',
          actualCash: '125000.5',
          currencyScale: 2,
        ),
        isFalse,
      );

      expect(
        ShiftMoneyMath.validateDesignatedNextFloat(
          designatedRaw: '50000',
          actualClosingRaw: '120000',
          currencyScale: 0,
        ),
        isNull,
      );
      expect(
        ShiftMoneyMath.validateDesignatedNextFloat(
          designatedRaw: '150000',
          actualClosingRaw: '120000',
          currencyScale: 0,
        ),
        isNotNull,
      );
    });
  });

  group('ScanResultParser (Vela Member QR + Product Barcode/SKU)', () {
    test('parses Vela Member Pass codes, URIs, and JSON payloads into CustomerScanIntent', () {
      expect(
        ScanResultParser.parse('CUST-DW-001'),
        const PosScanIntent.customer(code: 'CUST-DW-001', rawValue: 'CUST-DW-001'),
      );
      expect(
        ScanResultParser.parse('cust-dw-၀၀၂\r\n'),
        const PosScanIntent.customer(code: 'CUST-DW-002', rawValue: 'cust-dw-၀၀၂'),
      );
      expect(
        ScanResultParser.parse('vela://member/CUST-DW-009'),
        const PosScanIntent.customer(code: 'CUST-DW-009', rawValue: 'vela://member/CUST-DW-009'),
      );
      expect(
        ScanResultParser.parse('{"type":"VELA_MEMBER","code":"CUST-DW-010"}'),
        const PosScanIntent.customer(
          code: 'CUST-DW-010',
          rawValue: '{"type":"VELA_MEMBER","code":"CUST-DW-010"}',
        ),
      );
    });

    test('parses EAN-13, SKUs, and Myanmar-digit barcodes into ProductScanIntent', () {
      expect(
        ScanResultParser.parse('8850001001234\n'),
        const PosScanIntent.product(code: '8850001001234', rawValue: '8850001001234'),
      );
      expect(
        ScanResultParser.parse('၈၈၅၀၀၀၁'),
        const PosScanIntent.product(code: '8850001', rawValue: '၈၈၅၀၀၀၁'),
      );
      expect(
        ScanResultParser.parse('WIRE-2.5MM'),
        const PosScanIntent.product(code: 'WIRE-2.5MM', rawValue: 'WIRE-2.5MM'),
      );
      expect(ScanResultParser.parse('   \r\n  '), isNull);
    });
  });

  group('SecurePinTerminalStorage (FlutterSecureStorage isolation & token redaction)', () {
    test('reads, writes, and clears PairedTerminal strictly via FlutterSecureStorage', () async {
      final mockStorage = _MockFlutterSecureStorage();
      String? storedJson;

      when(
        () => mockStorage.write(
          key: any(named: 'key'),
          value: any(named: 'value'),
        ),
      ).thenAnswer((inv) async {
        storedJson = inv.namedArguments[#value] as String?;
      });
      when(() => mockStorage.read(key: any(named: 'key'))).thenAnswer((_) async => storedJson);
      when(() => mockStorage.delete(key: any(named: 'key'))).thenAnswer((_) async {
        storedJson = null;
      });

      final terminalStorage = SecurePinTerminalStorage(mockStorage);
      const terminal = PairedTerminal(
        terminalId: _terminalId,
        terminalName: 'Counter Tablet #1',
        branchId: _branchId,
        cashDrawerId: _drawerId,
        domainCode: 'DUWUNSTAR',
        deviceToken: 'super-secret-device-token',
      );

      expect(terminal.toString(), isNot(contains('super-secret-device-token')));
      expect(terminal.toString(), contains('[REDACTED]'));

      await terminalStorage.writePairedTerminal(terminal);
      verify(
        () => mockStorage.write(
          key: SecurePinTerminalStorage.storageKey,
          value: any(named: 'value'),
        ),
      ).called(1);

      final loaded = await terminalStorage.readPairedTerminal();
      expect(loaded, isNotNull);
      expect(loaded!.terminalId, _terminalId);
      expect(loaded.deviceToken, 'super-secret-device-token');

      await terminalStorage.clearPairedTerminal();
      expect(await terminalStorage.readPairedTerminal(), isNull);
    });
  });

  group('NestJS Wire Contracts (Mock Dio Interceptor across all 5 Stage 2 repositories)', () {
    test('RemoteShiftRepository sends exact NestJS DTOs, scale formatting, and Idempotency-Key headers', () async {
      final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));
      final apiClient = PosApiClient(
        config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
        tokenStorage: InMemoryTokenStorage(),
        dio: dio,
      );
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            if (options.path == '/api/v1/cash/drawers') {
              expect(options.queryParameters['branchId'], _branchId);
              handler.resolve(
                Response<List<dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <Map<String, dynamic>>[
                    <String, dynamic>{
                      'id': _drawerId,
                      'branchId': _branchId,
                      'code': 'MAIN-DRW',
                      'name': 'Main Counter',
                      'defaultOpeningFloat': '50000',
                      'isActive': true,
                    },
                  ],
                ),
              );
              return;
            }
            if (options.path == '/api/v1/cashier-sessions/current') {
              expect(options.queryParameters['branchId'], _branchId);
              expect(options.queryParameters['cashDrawerId'], _drawerId);
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'session': null,
                    'activeDrawerSession': null,
                    'openDrawerSessions': const <dynamic>[],
                    'activeDrawerCount': 1,
                    'pendingHandover': null,
                    'openingFloatSuggestion': <String, dynamic>{
                      'source': 'DRAWER_DEFAULT',
                      'suggestedOpeningFloat': '50000',
                      'previousSessionId': null,
                      'previousSessionNumber': null,
                      'drawerDefaultOpeningFloat': '50000',
                      'requiresOverrideApproval': false,
                    },
                  },
                ),
              );
              return;
            }
            if (options.path == '/api/v1/cashier-sessions/open') {
              expect(options.headers['Idempotency-Key'], 'idem-open-1');
              final body = options.data as Map<String, Object?>;
              expect(body['branchId'], _branchId);
              expect(body['cashDrawerId'], _drawerId);
              expect(body['openingFloatAmount'], '50000.00');
              expect(body.containsKey('handoverFromSessionId'), isFalse);
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 201,
                  data: <String, dynamic>{
                    'id': _sessionId,
                    'branchId': _branchId,
                    'cashDrawerId': _drawerId,
                    'sessionNumber': 'CSH-2026-0001',
                    'businessDate': '2026-12-29',
                    'status': 'OPEN',
                    'cashierUserId': 'user-cashier-1',
                    'cashierMembershipId': _membershipId,
                    'cashierName': 'Su Su',
                    'openedAt': '2026-12-29T08:00:00Z',
                    'openingFloat': '50000.00',
                  },
                ),
              );
              return;
            }
            if (options.path == '/api/v1/cashier-sessions/$_sessionId/cash-movements') {
              expect(options.headers['Idempotency-Key'], 'idem-drop-1');
              final body = options.data as Map<String, Object?>;
              expect(body, <String, Object?>{
                'type': 'CASH_DROP',
                'amount': '20000',
                'reason': 'Safe drop',
                'approvalToken': 'tok-drop-1',
              });
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 201,
                  data: <String, dynamic>{
                    'session': <String, dynamic>{
                      'id': _sessionId,
                      'branchId': _branchId,
                      'cashDrawerId': _drawerId,
                      'sessionNumber': 'CSH-2026-0001',
                      'businessDate': '2026-12-29',
                      'status': 'OPEN',
                      'cashierUserId': 'user-cashier-1',
                      'cashierMembershipId': _membershipId,
                      'cashierName': 'Su Su',
                      'openedAt': '2026-12-29T08:00:00Z',
                      'openingFloat': '50000',
                    },
                    'expectedCash': '30000',
                    'cashBreakdown': <String, dynamic>{
                      'openingFloat': '50000',
                      'cashDrops': '20000',
                      'expectedClosingCash': '30000',
                    },
                    'salesCount': 0,
                    'salesTotal': '0',
                    'paymentsByMethod': const <dynamic>[],
                    'movements': const <dynamic>[],
                    'counts': const <dynamic>[],
                  },
                ),
              );
              return;
            }
            if (options.path == '/api/v1/cashier-sessions/$_sessionId/close') {
              expect(options.headers['Idempotency-Key'], 'idem-close-1');
              final body = options.data as Map<String, Object?>;
              expect(body, <String, Object?>{
                'actualClosingCash': '28000',
                'closeReason': 'END_OF_DAY',
                'varianceReason': 'Short 2000 change error',
                'designatedNextFloat': '20000',
              });
              handler.resolve(
                Response<Map<String, dynamic>>(
                  requestOptions: options,
                  statusCode: 200,
                  data: <String, dynamic>{
                    'id': _sessionId,
                    'branchId': _branchId,
                    'cashDrawerId': _drawerId,
                    'sessionNumber': 'CSH-2026-0001',
                    'businessDate': '2026-12-29',
                    'status': 'CLOSED',
                    'cashierUserId': 'user-cashier-1',
                    'cashierMembershipId': _membershipId,
                    'cashierName': 'Su Su',
                    'openedAt': '2026-12-29T08:00:00Z',
                    'openingFloat': '50000',
                    'closeReason': 'END_OF_DAY',
                    'actualClosingCash': '28000',
                    'designatedNextFloat': '20000',
                  },
                ),
              );
              return;
            }
            handler.reject(DioException(requestOptions: options, message: 'Unexpected route'));
          },
        ),
      );

      final repo = RemoteShiftRepository(apiClient: apiClient);

      final drawers = await repo.listDrawers(branchId: _branchId);
      expect(drawers.single.code, 'MAIN-DRW');

      final current = await repo.getCurrentSession(branchId: _branchId, cashDrawerId: _drawerId);
      expect(current.openingFloatSuggestion?.suggestedOpeningFloat, '50000');

      final opened = await repo.openSession(
        branchId: _branchId,
        cashDrawerId: _drawerId,
        openingFloatAmount: '50000',
        currencyScale: 2,
        idempotencyKey: 'idem-open-1',
      );
      expect(opened.isOpen, isTrue);

      final summary = await repo.recordCashMovement(
        sessionId: _sessionId,
        type: CashMovementKind.cashDrop,
        amount: '20000',
        currencyScale: 0,
        reason: 'Safe drop',
        approvalToken: 'tok-drop-1',
        idempotencyKey: 'idem-drop-1',
      );
      expect(summary.expectedCash, '30000');

      final closed = await repo.closeSession(
        sessionId: _sessionId,
        actualClosingCash: '28000',
        currencyScale: 0,
        closeReason: ShiftCloseReason.endOfDay,
        varianceReason: 'Short 2000 change error',
        designatedNextFloat: '20000',
        idempotencyKey: 'idem-close-1',
      );
      expect(closed.status, 'CLOSED');
      expect(closed.closeReason, ShiftCloseReason.endOfDay);
    });

    test('RemotePinSwitchRepository, RemoteApprovalRepository, RemoteProductLookupRepository, and RemoteHeldCartRepository match NestJS contracts', () async {
      final tokenStorage = InMemoryTokenStorage();
      await tokenStorage.writeTokens(accessToken: 'staff-jwt-token');

      final dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:4000'));
      final apiClient = PosApiClient(
        config: const PosAppConfig(apiBaseUrl: 'http://127.0.0.1:4000'),
        tokenStorage: tokenStorage,
        dio: dio,
      );
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            expect(options.headers['x-client-platform'], 'mobile');
            switch (options.path) {
              case '/api/v1/pos/terminals':
                expect(options.headers['Authorization'], 'Bearer staff-jwt-token');
                expect(options.data, <String, Object?>{
                  'name': 'Counter #1',
                  'branchId': _branchId,
                  'cashDrawerId': _drawerId,
                });
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 201,
                    data: <String, dynamic>{
                      'terminal': <String, dynamic>{
                        'id': _terminalId,
                        'name': 'Counter #1',
                        'branchId': _branchId,
                        'cashDrawerId': _drawerId,
                        'cashDrawerName': 'Main Drawer',
                      },
                      'deviceToken': 'dev-tok-1234567890123456',
                      'domainCode': 'DUWUNSTAR',
                    },
                  ),
                );
                return;
              case '/api/v1/auth/staff/pin-roster':
                expect(options.headers.containsKey('Authorization'), isFalse);
                expect(options.data, <String, Object?>{
                  'domainCode': 'DUWUNSTAR',
                  'terminalId': _terminalId,
                  'deviceToken': 'dev-tok-1234567890123456',
                });
                handler.resolve(
                  Response<List<dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <Map<String, dynamic>>[
                      <String, dynamic>{
                        'membershipId': _membershipId,
                        'userId': 'user-1',
                        'displayName': 'Su Su',
                      },
                    ],
                  ),
                );
                return;
              case '/api/v1/auth/staff/pin-login':
                expect(options.headers.containsKey('Authorization'), isFalse);
                expect((options.data as Map<String, Object?>)['pin'], '482910');
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'accessToken': 'pin-access-jwt',
                      'refreshToken': 'pin-refresh-jwt',
                      'actorType': 'STAFF',
                      'audience': 'retail-erp:staff',
                      'sessionKind': 'POS_PIN',
                      'terminalId': _terminalId,
                      'cashDrawerId': _drawerId,
                      'branchId': _branchId,
                      'allowedBranchIds': <String>[_branchId],
                      'permissions': <String>['sales.create'],
                      'user': <String, dynamic>{
                        'id': 'user-1',
                        'fullName': 'Su Su',
                        'email': 'susu@duwunstar.com',
                      },
                      'tenant': <String, dynamic>{
                        'id': 'tenant-1',
                        'domainCode': 'DUWUNSTAR',
                        'name': 'Duwun Star',
                        'defaultCurrency': 'MMK',
                        'currencyScale': 0,
                      },
                    },
                  ),
                );
                return;
              case '/api/v1/approvals/approvers':
                expect(options.queryParameters['branchId'], _branchId);
                expect(options.queryParameters['action'], 'CASH_DROP');
                handler.resolve(
                  Response<List<dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <Map<String, dynamic>>[
                      <String, dynamic>{
                        'membershipId': _membershipId,
                        'userId': 'user-mgr',
                        'displayName': 'Manager A',
                      },
                    ],
                  ),
                );
                return;
              case '/api/v1/approvals':
                expect(options.data, <String, Object?>{
                  'action': 'CASH_DROP',
                  'branchId': _branchId,
                  'binding': <String, String>{'cashierSessionId': _sessionId, 'amount': '50000'},
                  'approverMembershipId': _membershipId,
                  'approverPin': '123456',
                  'reason': 'Mid-day safe drop',
                });
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 201,
                    data: <String, dynamic>{
                      'approvalToken': 'appr-1',
                      'expiresAt': '2026-12-29T16:00:00Z',
                      'approvedById': 'user-mgr',
                      'approvedByName': 'Manager A',
                      'action': 'CASH_DROP',
                      'bindingHash': 'sha256-abc',
                    },
                  ),
                );
                return;
              case '/api/v1/sales/discount-overrides':
                final body = options.data as Map<String, Object?>;
                expect(body['branchId'], _branchId);
                expect(body['customerId'], _customerId);
                expect(body['approverMembershipId'], _membershipId);
                expect(body['approverPin'], '654321');
                expect(body.containsKey('approverEmail'), isFalse);
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 201,
                    data: <String, dynamic>{
                      'overrideToken': 'ov-1',
                      'expiresAt': '2026-12-29T16:00:00Z',
                      'approvedById': 'user-mgr',
                      'approvedByName': 'Manager A',
                      'effectiveDiscountPercent': '15.00',
                      'approvedDiscountTotal': '15000.00',
                      'cartPayloadHash': 'hash-cart',
                    },
                  ),
                );
                return;
              case '/api/v1/products/lookup':
                expect(options.queryParameters['code'], '8850001001');
                expect(options.queryParameters['branchId'], _branchId);
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'matchType': 'EXACT',
                      'matches': <Map<String, dynamic>>[
                        <String, dynamic>{
                          'id': _productId,
                          'sku': 'CBL-100',
                          'barcode': '8850001001',
                          'name': 'Copper Cable',
                          'baseUnitId': _unitId,
                          'baseUnitCode': 'MTR',
                          'baseUnitName': 'Meter',
                          'baseUnitAllowsDecimal': true,
                          'defaultSellingPrice': '2500.00',
                          'taxRate': '0.00',
                          'reorderLevel': '10.0000',
                          'branchQuantityOnHand': '45.5000',
                          'unitConversions': const <dynamic>[],
                        },
                      ],
                    },
                  ),
                );
                return;
              case '/api/v1/sales':
                if (options.method == 'GET') {
                  expect(options.queryParameters['status'], 'DRAFT');
                  expect(options.queryParameters['branchId'], _branchId);
                  handler.resolve(
                    Response<Map<String, dynamic>>(
                      requestOptions: options,
                      statusCode: 200,
                      data: <String, dynamic>{
                        'data': <Map<String, dynamic>>[
                          <String, dynamic>{
                            'id': _saleId,
                            'tenantId': 'tenant-1',
                            'branchId': _branchId,
                            'customerId': _customerId,
                            'customerName': 'U Aung Gyi',
                            'saleNumber': 'SAL-2026-0001',
                            'channel': 'POS',
                            'status': 'DRAFT',
                            'soldAt': '2026-12-29T09:00:00Z',
                            'cashierId': 'user-1',
                            'notes': 'Waiting for wire color',
                            'createdAt': '2026-12-29T09:00:00Z',
                            'updatedAt': '2026-12-29T09:05:00Z',
                            'items': <Map<String, dynamic>>[
                              <String, dynamic>{
                                'id': 'item-1',
                                'productId': _productId,
                                'sku': 'CBL-100',
                                'productName': 'Copper Cable',
                                'unitId': _unitId,
                                'unitCode': 'MTR',
                                'quantity': '5',
                                'conversionFactor': '1',
                                'catalogUnitPrice': '2500',
                                'actualUnitPrice': '2500',
                                'lineTotal': '12500',
                              },
                            ],
                          },
                        ],
                        'meta': <String, dynamic>{'hasNextPage': false},
                      },
                    ),
                  );
                  return;
                }
                expect(options.method, 'POST');
                final body = options.data as Map<String, Object?>;
                expect(body['channel'], 'POS');
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 201,
                    data: <String, dynamic>{
                      'id': _saleId,
                      'tenantId': 'tenant-1',
                      'branchId': _branchId,
                      'customerId': _customerId,
                      'customerName': 'U Aung Gyi',
                      'saleNumber': 'SAL-2026-0002',
                      'channel': 'POS',
                      'status': 'DRAFT',
                      'soldAt': '2026-12-29T09:10:00Z',
                      'cashierId': 'user-1',
                      'createdAt': '2026-12-29T09:10:00Z',
                      'updatedAt': '2026-12-29T09:10:00Z',
                      'items': const <dynamic>[],
                    },
                  ),
                );
                return;
              case '/api/v1/sales/$_saleId':
                expect(options.method, 'PATCH');
                expect(options.headers['Authorization'], 'Bearer staff-jwt-token');
                expect((options.data as Map<String, Object?>)['notes'], 'Updated note');
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'id': _saleId,
                      'tenantId': 'tenant-1',
                      'branchId': _branchId,
                      'customerId': _customerId,
                      'customerName': 'U Aung Gyi',
                      'saleNumber': 'SAL-2026-0001',
                      'channel': 'POS',
                      'status': 'DRAFT',
                      'soldAt': '2026-12-29T09:00:00Z',
                      'cashierId': 'user-1',
                      'notes': 'Updated note',
                      'createdAt': '2026-12-29T09:00:00Z',
                      'updatedAt': '2026-12-29T09:15:00Z',
                      'items': const <dynamic>[],
                    },
                  ),
                );
                return;
              case '/api/v1/sales/$_saleId/void':
                expect(options.method, 'POST');
                handler.resolve(
                  Response<Map<String, dynamic>>(
                    requestOptions: options,
                    statusCode: 200,
                    data: <String, dynamic>{
                      'id': _saleId,
                      'tenantId': 'tenant-1',
                      'branchId': _branchId,
                      'customerId': _customerId,
                      'customerName': 'U Aung Gyi',
                      'saleNumber': 'SAL-2026-0001',
                      'channel': 'POS',
                      'status': 'VOIDED',
                      'soldAt': '2026-12-29T09:00:00Z',
                      'cashierId': 'user-1',
                      'createdAt': '2026-12-29T09:00:00Z',
                      'updatedAt': '2026-12-29T09:20:00Z',
                      'items': const <dynamic>[],
                    },
                  ),
                );
                return;
              default:
                handler.reject(DioException(requestOptions: options, message: 'Unexpected route'));
            }
          },
        ),
      );

      // PIN Switch repository
      final pinRepo = RemotePinSwitchRepository(apiClient: apiClient);
      final reg = await pinRepo.registerTerminal(
        name: 'Counter #1',
        branchId: _branchId,
        cashDrawerId: _drawerId,
      );
      expect(reg.deviceToken, 'dev-tok-1234567890123456');
      final roster = await pinRepo.fetchPinRoster(
        domainCode: 'duwunstar',
        terminalId: _terminalId,
        deviceToken: reg.deviceToken,
      );
      expect(roster.single.displayName, 'Su Su');
      final pinAuth = await pinRepo.pinLogin(
        domainCode: 'duwunstar',
        terminalId: _terminalId,
        deviceToken: reg.deviceToken,
        membershipId: _membershipId,
        pin: '၄၈၂၉၁၀',
      );
      expect(pinAuth.accessToken, 'pin-access-jwt');
      expect(pinAuth.sessionKind, 'POS_PIN');
      expect(pinAuth.terminalId, _terminalId);

      // Approvals repository
      final approvalRepo = RemoteApprovalRepository(apiClient: apiClient);
      final approvers = await approvalRepo.listEligibleApprovers(
        branchId: _branchId,
        action: 'CASH_DROP',
      );
      expect(approvers.single.displayName, 'Manager A');
      final approval = await approvalRepo.requestManagerApproval(
        action: ManagerApprovalAction.cashDrop,
        branchId: _branchId,
        binding: const <String, String>{'cashierSessionId': _sessionId, 'amount': '50000'},
        approverMembershipId: _membershipId,
        approverPin: '၁၂၃၄၅၆',
        reason: 'Mid-day safe drop',
      );
      expect(approval.approvalToken, 'appr-1');

      final override = await approvalRepo.requestDiscountOverride(
        const DiscountOverrideRequest(
          branchId: _branchId,
          customerId: _customerId,
          invoiceDiscount: InvoiceDiscountPayload(discountType: 'PERCENTAGE', discountValue: '15'),
          items: <DiscountOverrideLineInput>[
            DiscountOverrideLineInput(
              productId: _productId,
              unitId: _unitId,
              quantity: '2',
              actualUnitPrice: '2500',
            ),
          ],
          reason: 'Bulk discount',
          approverMembershipId: _membershipId,
          approverPin: '၆၅၄၃၂၁',
        ),
      );
      expect(override.overrideToken, 'ov-1');

      // Scanner product lookup repository
      final lookupRepo = RemoteProductLookupRepository(apiClient: apiClient);
      final lookup = await lookupRepo.lookup(code: '၈၈၅၀၀၀၁၀၀၁', branchId: _branchId);
      expect(lookup.matchType, ProductLookupMatchType.exact);
      expect(lookup.matches.single.availableStock, '45.5');

      // Held carts repository (GET, POST, PATCH, VOID)
      final heldRepo = RemoteHeldCartRepository(
        apiClient: apiClient,
        patchDio: dio,
        tokenStorage: tokenStorage,
      );
      final drafts = await heldRepo.listDrafts(branchId: _branchId);
      expect(drafts.single.saleNumber, 'SAL-2026-0001');
      expect(drafts.single.linesSubtotal, Decimal.fromInt(12500));

      final parked = await heldRepo.parkCart(
        const ParkCartRequest(
          branchId: _branchId,
          customerId: _customerId,
          items: <HeldCartLineInput>[
            HeldCartLineInput(
              productId: _productId,
              unitId: _unitId,
              quantity: '2',
              actualUnitPrice: '2500',
            ),
          ],
        ),
      );
      expect(parked.saleNumber, 'SAL-2026-0002');

      final updated = await heldRepo.updateDraft(
        saleId: _saleId,
        request: const UpdateHeldCartRequest(notes: 'Updated note'),
      );
      expect(updated.notes, 'Updated note');

      final voided = await heldRepo.voidDraft(_saleId);
      expect(voided.status, 'VOIDED');
    });
  });

  group('Stage 2 Counter Operations Widget Flows', () {
    testWidgets(
      'CashShiftSheet handles pending handover open, Cash Drop Manager PIN approval, and Close Shift live variance',
      (tester) async {
        tester.view.physicalSize = const Size(500, 950);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final shiftRepo = _FakeShiftRepository(isOpen: false, withPendingHandover: true);
        final approvalRepo = _FakeApprovalRepository();

        await tester.pumpWidget(
          _wrapTestApp(
            const CashShiftSheet(session: _cashierSession, branchId: _branchId),
            overrides: [
              shiftRepositoryProvider.overrideWithValue(shiftRepo),
              approvalRepositoryProvider.overrideWithValue(approvalRepo),
            ],
          ),
        );
        await tester.pumpAndSettle();

        // Pending handover card visible + opening shift passes handoverFromSessionId
        expect(find.byKey(const ValueKey<String>('shift-pending-handover-card')), findsOneWidget);
        await tester.enterText(
          find.byKey(const ValueKey<String>('shift-opening-float-input')),
          '50000',
        );
        await tester.tap(find.byKey(const ValueKey<String>('shift-open-submit-button')));
        await tester.pumpAndSettle();

        expect(shiftRepo.lastOpenHandoverId, 'prev-handover-id');
        expect(find.byKey(const ValueKey<String>('shift-expected-cash-value')), findsOneWidget);
        expect(find.text('125,000 MMK'), findsOneWidget);

        // Switch to Cash In/Drop -> Cash Drop triggers Manager PIN approval for cashier
        await tester.tap(find.text('Cash In/Drop'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Cash Drop'));
        await tester.pumpAndSettle();
        await tester.enterText(
          find.byKey(const ValueKey<String>('shift-movement-amount-input')),
          '25000',
        );
        await tester.enterText(
          find.byKey(const ValueKey<String>('shift-movement-reason-input')),
          'Safe drop mid-day',
        );
        await tester.tap(find.byKey(const ValueKey<String>('shift-movement-submit-button')));
        await tester.pumpAndSettle();

        // Manager PIN Approval sheet popped up
        expect(find.byKey(const ValueKey<String>('approval-pin-input')), findsOneWidget);
        await tester.enterText(find.byKey(const ValueKey<String>('approval-pin-input')), '၄၈၂၉၁၀');
        await tester.tap(find.byKey(const ValueKey<String>('approval-submit-button')));
        await tester.pumpAndSettle();

        expect(approvalRepo.lastAction, ManagerApprovalAction.cashDrop);
        expect(approvalRepo.lastBinding, const <String, String>{
          'cashierSessionId': _sessionId,
          'amount': '25000',
        });
        expect(shiftRepo.lastMovementApprovalToken, 'appr-token-xyz');
        expect(find.text('100,000 MMK'), findsOneWidget);

        // Switch to Close Shift -> live variance shows Short -5,000 MMK & requires varianceReason
        await tester.tap(find.text('Close Shift'));
        await tester.pumpAndSettle();
        await tester.enterText(
          find.byKey(const ValueKey<String>('shift-close-actual-input')),
          '95000',
        );
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('shift-live-variance-card')), findsOneWidget);
        expect(find.text('Short -5,000 MMK'), findsOneWidget);

        await tester.enterText(
          find.byKey(const ValueKey<String>('shift-close-variance-reason-input')),
          'Counted 5000 short in coins',
        );
        await tester.ensureVisible(find.byKey(const ValueKey<String>('shift-close-submit-button')));
        await tester.tap(find.byKey(const ValueKey<String>('shift-close-submit-button')));
        await tester.pumpAndSettle();

        expect(shiftRepo.lastCloseReason, ShiftCloseReason.handover);
        expect(shiftRepo.lastCloseVarianceReason, 'Counted 5000 short in coins');
      },
    );

    testWidgets(
      'PinSwitchSheet pairs counter terminal into secure storage and switches staff via 6-digit PIN pad',
      (tester) async {
        tester.view.physicalSize = const Size(500, 950);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        final storage = InMemoryPinTerminalStorage();
        final pinRepo = _FakePinSwitchRepository();
        final shiftRepo = _FakeShiftRepository();
        PinSwitchAuthResult? switchedResult;

        await tester.pumpWidget(
          _wrapTestApp(
            PinSwitchSheet(
              currentSession: _managerSession,
              branchId: _branchId,
              onSwitched: (res) => switchedResult = res,
            ),
            overrides: [
              pinTerminalStorageProvider.overrideWithValue(storage),
              pinSwitchRepositoryProvider.overrideWithValue(pinRepo),
              shiftRepositoryProvider.overrideWithValue(shiftRepo),
            ],
          ),
        );
        await tester.pumpAndSettle();

        // Pair terminal first
        await tester.enterText(
          find.byKey(const ValueKey<String>('pin-pair-terminal-name-input')),
          'Front Counter #1',
        );
        await tester.tap(find.byKey(const ValueKey<String>('pin-pair-submit-button')));
        await tester.pumpAndSettle();

        expect(pinRepo.lastRegisteredName, 'Front Counter #1');
        final savedTerminal = await storage.readPairedTerminal();
        expect(savedTerminal?.terminalId, _terminalId);

        // Roster loaded -> tap 6 digits on tactile keypad (verify touch target >= 48dp)
        expect(find.text('Mg Mg'), findsOneWidget);
        final key1Size = tester.getSize(find.byKey(const ValueKey<String>('pin-key-1')));
        expect(key1Size.height, greaterThanOrEqualTo(48));

        for (final d in const <String>['1', '2', '3', '4', '5', '6']) {
          await tester.tap(find.byKey(ValueKey<String>('pin-key-$d')));
        }
        await tester.pumpAndSettle();

        // Masked dots never expose raw PIN text
        expect(find.text('123456'), findsNothing);
        expect(find.text('6 / 6–8 digits'), findsOneWidget);

        await tester.ensureVisible(find.byKey(const ValueKey<String>('pin-switch-submit-button')));
        await tester.tap(find.byKey(const ValueKey<String>('pin-switch-submit-button')));
        await tester.pumpAndSettle();

        expect(pinRepo.lastLoginPin, '123456');
        expect(pinRepo.lastLoginMembershipId, _membershipId);
        expect(switchedResult?.accessToken, 'new-access-jwt');
      },
    );

    testWidgets('PinSwitchSheet informs non-manager cashiers when terminal is not yet paired', (
      tester,
    ) async {
      final storage = InMemoryPinTerminalStorage();
      final pinRepo = _FakePinSwitchRepository();
      final shiftRepo = _FakeShiftRepository();

      await tester.pumpWidget(
        _wrapTestApp(
          const PinSwitchSheet(currentSession: _cashierSession, branchId: _branchId),
          overrides: [
            pinTerminalStorageProvider.overrideWithValue(storage),
            pinSwitchRepositoryProvider.overrideWithValue(pinRepo),
            shiftRepositoryProvider.overrideWithValue(shiftRepo),
          ],
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const ValueKey<String>('pin-switch-manager-required-notice')),
        findsOneWidget,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    });

    testWidgets('DiscountOverrideSheet supports Manager PIN and Email+Password override modes', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(500, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final approvalRepo = _FakeApprovalRepository();
      DiscountOverrideResult? result;

      await tester.pumpWidget(
        _wrapTestApp(
          Builder(
            builder: (ctx) => Center(
              child: FilledButton(
                onPressed: () async {
                  result = await showDiscountOverrideSheet(
                    context: ctx,
                    repository: approvalRepo,
                    branchId: _branchId,
                    customerId: _customerId,
                    invoiceDiscount: const InvoiceDiscountPayload(
                      discountType: 'PERCENTAGE',
                      discountValue: '15',
                    ),
                    items: const <DiscountOverrideLineInput>[
                      DiscountOverrideLineInput(
                        productId: _productId,
                        unitId: _unitId,
                        quantity: '2',
                        actualUnitPrice: '4500',
                      ),
                    ],
                  );
                },
                child: const Text('Open Override'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Override'));
      await tester.pumpAndSettle();

      // Switch to Email & Password mode
      await tester.tap(find.text('Email & Password'));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey<String>('discount-override-email-input')),
        'owner@duwunstar.com',
      );
      await tester.enterText(
        find.byKey(const ValueKey<String>('discount-override-password-input')),
        'OwnerPass123!',
      );
      await tester.enterText(
        find.byKey(const ValueKey<String>('discount-override-reason-input')),
        'Contractor VIP order',
      );
      await tester.tap(find.byKey(const ValueKey<String>('discount-override-submit-button')));
      await tester.pumpAndSettle();

      expect(result?.overrideToken, 'disc-override-token-789');
      expect(approvalRepo.lastDiscountRequest?.approverEmail, 'owner@duwunstar.com');
      expect(approvalRepo.lastDiscountRequest?.approverPin, isNull);
    });

    testWidgets(
      'BarcodeScannerSheet detects Vela Member QR via deterministic scannerViewBuilder and manual barcode input',
      (tester) async {
        PosScanIntent? scannedIntent;

        await tester.pumpWidget(
          _wrapTestApp(
            BarcodeScannerSheet(
              closeOnDetect: false,
              onScanIntent: (intent) => scannedIntent = intent,
              scannerViewBuilder: (onDetect) => Center(
                child: FilledButton(
                  key: const ValueKey<String>('mock-camera-emit-member'),
                  onPressed: () => onDetect('vela://member/CUST-DW-001'),
                  child: const Text('Emit Member QR'),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(const ValueKey<String>('mock-camera-emit-member')));
        await tester.pumpAndSettle();
        expect(
          scannedIntent,
          const PosScanIntent.customer(code: 'CUST-DW-001', rawValue: 'vela://member/CUST-DW-001'),
        );

        // Manual / USB barcode entry with Myanmar digits
        await tester.enterText(
          find.byKey(const ValueKey<String>('scanner-manual-input')),
          '၈၈၅၀၀၀၁၀၀၁',
        );
        await tester.tap(find.byKey(const ValueKey<String>('scanner-manual-submit-button')));
        await tester.pumpAndSettle();
        expect(
          scannedIntent,
          const PosScanIntent.product(code: '8850001001', rawValue: '၈၈၅၀၀၀၁၀၀၁'),
        );
      },
    );

    testWidgets(
      'HeldCartsSheet lists parked drafts, supports Resume Cart and confirmed Discard Draft',
      (tester) async {
        final draft1 = const HeldSaleRecord(
          id: 'draft-1',
          tenantId: 'tenant-1',
          branchId: _branchId,
          customerId: _customerId,
          customerName: 'U Aung Gyi Electrical',
          saleNumber: 'SAL-2026-0011',
          channel: 'POS',
          status: 'DRAFT',
          soldAt: '2026-12-29T09:00:00Z',
          cashierId: 'user-1',
          notes: 'Picking extra breakers',
          createdAt: '2026-12-29T09:00:00Z',
          updatedAt: '2026-12-29T09:05:00Z',
          items: <HeldSaleItem>[
            HeldSaleItem(
              id: 'item-1',
              productId: _productId,
              sku: 'CBL-100',
              productName: 'Copper Cable 2.5mm',
              unitId: _unitId,
              unitCode: 'MTR',
              quantity: '10',
              conversionFactor: '1',
              catalogUnitPrice: '2500',
              actualUnitPrice: '2500',
              lineTotal: '25000',
            ),
          ],
        );
        final draft2 = const HeldSaleRecord(
          id: 'draft-2',
          tenantId: 'tenant-1',
          branchId: _branchId,
          customerId: 'cust-walkin',
          customerName: 'Walk-In Customer',
          saleNumber: 'SAL-2026-0012',
          channel: 'POS',
          status: 'DRAFT',
          soldAt: '2026-12-29T09:10:00Z',
          cashierId: 'user-1',
          createdAt: '2026-12-29T09:10:00Z',
          updatedAt: '2026-12-29T09:10:00Z',
          items: <HeldSaleItem>[
            HeldSaleItem(
              id: 'item-2',
              productId: 'prod-2',
              sku: 'LED-12W',
              productName: 'LED Bulb 12W',
              unitId: 'unit-pcs',
              unitCode: 'PCS',
              quantity: '2',
              conversionFactor: '1',
              catalogUnitPrice: '4500',
              actualUnitPrice: '4500',
              lineTotal: '9000',
            ),
          ],
        );

        final repo = _FakeHeldCartRepository(<HeldSaleRecord>[draft1, draft2]);
        HeldSaleRecord? resumed;

        await tester.pumpWidget(
          _wrapTestApp(
            HeldCartsSheet(
              branchId: _branchId,
              currency: 'MMK',
              currencyScale: 0,
              onResume: (draft) => resumed = draft,
            ),
            overrides: [heldCartRepositoryProvider.overrideWithValue(repo)],
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Held Carts (2)'), findsOneWidget);
        expect(find.text('U Aung Gyi Electrical'), findsOneWidget);
        expect(find.text('25,000 MMK'), findsOneWidget);
        expect(find.text('Picking extra breakers'), findsOneWidget);

        // Discard draft-2 with confirmation dialog
        await tester.tap(find.byKey(const ValueKey<String>('held-cart-discard-draft-2')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey<String>('held-cart-discard-confirm')));
        await tester.pumpAndSettle();

        expect(repo.voidedIds, const <String>['draft-2']);
        expect(find.text('Held Carts (1)'), findsOneWidget);

        // Resume draft-1
        await tester.tap(find.byKey(const ValueKey<String>('held-cart-resume-draft-1')));
        await tester.pumpAndSettle();
        expect(resumed?.id, 'draft-1');
      },
    );

    testWidgets(
      'Security F-01 & F-03: PinSwitchSheet clears foreign-tenant paired terminal without fetching roster & revokes on Unpair',
      (tester) async {
        final storage = InMemoryPinTerminalStorage();
        await storage.writePairedTerminal(
          const PairedTerminal(
            terminalId: _terminalId,
            terminalName: 'Shop A Counter',
            branchId: _branchId,
            cashDrawerId: _drawerId,
            domainCode: 'SHOPA',
            deviceToken: 'shop-a-device-token-secret',
          ),
        );
        final pinRepo = _FakePinSwitchRepository();
        final shiftRepo = _FakeShiftRepository();

        // Opened while signed into DUWUNSTAR (Shop B) -> MUST NOT fetch SHOPA roster
        await tester.pumpWidget(
          _wrapTestApp(
            const PinSwitchSheet(
              key: ValueKey<String>('pin-switch-first-mount'),
              currentSession: _managerSession,
              branchId: _branchId,
            ),
            overrides: [
              pinTerminalStorageProvider.overrideWithValue(storage),
              pinSwitchRepositoryProvider.overrideWithValue(pinRepo),
              shiftRepositoryProvider.overrideWithValue(shiftRepo),
            ],
          ),
        );
        await tester.pumpAndSettle();

        expect(pinRepo.fetchPinRosterCalls, 0);
        expect(await storage.readPairedTerminal(), isNull);
        expect(find.textContaining('tenant isolation'), findsOneWidget);

        // Now pair with DUWUNSTAR and verify Unpair revokes terminal server-side
        await storage.writePairedTerminal(
          const PairedTerminal(
            terminalId: _terminalId,
            terminalName: 'Duwun Counter #1',
            branchId: _branchId,
            cashDrawerId: _drawerId,
            domainCode: 'DUWUNSTAR',
            deviceToken: 'duwun-device-token-secret',
          ),
        );
        await tester.pumpWidget(
          _wrapTestApp(
            const PinSwitchSheet(
              key: ValueKey<String>('pin-switch-second-mount'),
              currentSession: _managerSession,
              branchId: _branchId,
            ),
            overrides: [
              pinTerminalStorageProvider.overrideWithValue(storage),
              pinSwitchRepositoryProvider.overrideWithValue(pinRepo),
              shiftRepositoryProvider.overrideWithValue(shiftRepo),
            ],
          ),
        );
        await tester.pumpAndSettle();

        expect(pinRepo.fetchPinRosterCalls, 1);
        await tester.tap(find.byKey(const ValueKey<String>('pin-switch-unpair-button')));
        await tester.pumpAndSettle();

        expect(pinRepo.revokedTerminalIds, const <String>[_terminalId]);
        expect(await storage.readPairedTerminal(), isNull);
      },
    );
  });
}
