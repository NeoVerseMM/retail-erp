import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

enum OwnerClosingStatus {
  confirmed('CONFIRMED', 'Confirmed'),
  reopened('REOPENED', 'Reopened'),
  notClosed('NOT_CLOSED', 'Not Closed'),
  partial('PARTIAL', 'Partial');

  const OwnerClosingStatus(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static OwnerClosingStatus fromApi(String? raw) => values.firstWhere(
    (s) => s.apiValue == (raw ?? '').trim().toUpperCase(),
    orElse: () => OwnerClosingStatus.notClosed,
  );
}

enum OwnerAlertSeverity {
  critical('CRITICAL', 'Critical'),
  warning('WARNING', 'Warning'),
  info('INFO', 'Info');

  const OwnerAlertSeverity(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static OwnerAlertSeverity fromApi(String? raw) => values.firstWhere(
    (s) => s.apiValue == (raw ?? '').trim().toUpperCase(),
    orElse: () => OwnerAlertSeverity.info,
  );
}

@immutable
class OwnerDashboardSales {
  const OwnerDashboardSales({
    required this.invoiceCount,
    required this.grossSales,
    required this.refundsTotal,
    required this.netSales,
    required this.cashSales,
    required this.mmqrSales,
    required this.kpaySales,
    required this.digitalSales,
    required this.otherSales,
    required this.creditSales,
    required this.customerCollections,
    required this.expensesTotal,
    required this.cashExpensesTotal,
  });

  final int invoiceCount;
  final String grossSales;
  final String refundsTotal;
  final String netSales;
  final String cashSales;
  final String mmqrSales;
  final String kpaySales;
  final String digitalSales;
  final String otherSales;
  final String creditSales;
  final String customerCollections;
  final String expensesTotal;
  final String cashExpensesTotal;

  factory OwnerDashboardSales.fromJson(Map<String, dynamic> json) => OwnerDashboardSales(
    invoiceCount: (json['invoiceCount'] as num?)?.toInt() ?? 0,
    grossSales: json['grossSales']?.toString() ?? '0',
    refundsTotal: json['refundsTotal']?.toString() ?? '0',
    netSales: json['netSales']?.toString() ?? '0',
    cashSales: json['cashSales']?.toString() ?? '0',
    mmqrSales: json['mmqrSales']?.toString() ?? '0',
    kpaySales: json['kpaySales']?.toString() ?? '0',
    digitalSales: json['digitalSales']?.toString() ?? '0',
    otherSales: json['otherSales']?.toString() ?? '0',
    creditSales: json['creditSales']?.toString() ?? '0',
    customerCollections: json['customerCollections']?.toString() ?? '0',
    expensesTotal: json['expensesTotal']?.toString() ?? '0',
    cashExpensesTotal: json['cashExpensesTotal']?.toString() ?? '0',
  );
}

@immutable
class OwnerDashboardClosingItem {
  const OwnerDashboardClosingItem({
    required this.id,
    required this.branchId,
    required this.branchName,
    required this.closingNumber,
    required this.status,
    required this.cashVariance,
  });

  final String id;
  final String branchId;
  final String branchName;
  final String closingNumber;
  final String status;
  final String cashVariance;

  factory OwnerDashboardClosingItem.fromJson(Map<String, dynamic> json) =>
      OwnerDashboardClosingItem(
        id: json['id'] as String? ?? '',
        branchId: json['branchId'] as String? ?? '',
        branchName: json['branchName'] as String? ?? '',
        closingNumber: json['closingNumber'] as String? ?? '',
        status: (json['status'] as String? ?? '').trim().toUpperCase(),
        cashVariance: json['cashVariance']?.toString() ?? '0',
      );
}

@immutable
class OwnerDashboardCashControl {
  const OwnerDashboardCashControl({
    required this.openSessionsCount,
    required this.closedSessionsCount,
    required this.unreviewedSessionCount,
    required this.totalCashVariance,
    required this.closingStatus,
    required this.closings,
  });

  final int openSessionsCount;
  final int closedSessionsCount;
  final int unreviewedSessionCount;
  final String totalCashVariance;
  final OwnerClosingStatus closingStatus;
  final List<OwnerDashboardClosingItem> closings;

  factory OwnerDashboardCashControl.fromJson(Map<String, dynamic> json) =>
      OwnerDashboardCashControl(
        openSessionsCount: (json['openSessionsCount'] as num?)?.toInt() ?? 0,
        closedSessionsCount: (json['closedSessionsCount'] as num?)?.toInt() ?? 0,
        unreviewedSessionCount: (json['unreviewedSessionCount'] as num?)?.toInt() ?? 0,
        totalCashVariance: json['totalCashVariance']?.toString() ?? '0',
        closingStatus: OwnerClosingStatus.fromApi(json['closingStatus'] as String?),
        closings: ((json['closings'] as List<dynamic>?) ?? const <dynamic>[])
            .whereType<Map<String, dynamic>>()
            .map(OwnerDashboardClosingItem.fromJson)
            .toList(growable: false),
      );
}

@immutable
class OwnerDashboardInventory {
  const OwnerDashboardInventory({
    required this.totalSkus,
    required this.totalWacValue,
    required this.lowStockCount,
    required this.outOfStockCount,
    required this.pendingAdjustmentCount,
    required this.openStockCountCount,
  });

  final int totalSkus;
  final String totalWacValue;
  final int lowStockCount;
  final int outOfStockCount;
  final int pendingAdjustmentCount;
  final int openStockCountCount;

  factory OwnerDashboardInventory.fromJson(Map<String, dynamic> json) => OwnerDashboardInventory(
    totalSkus: (json['totalSkus'] as num?)?.toInt() ?? 0,
    totalWacValue: json['totalWacValue']?.toString() ?? '0',
    lowStockCount: (json['lowStockCount'] as num?)?.toInt() ?? 0,
    outOfStockCount: (json['outOfStockCount'] as num?)?.toInt() ?? 0,
    pendingAdjustmentCount: (json['pendingAdjustmentCount'] as num?)?.toInt() ?? 0,
    openStockCountCount: (json['openStockCountCount'] as num?)?.toInt() ?? 0,
  );
}

@immutable
class OwnerDashboardCredit {
  const OwnerDashboardCredit({
    required this.totalOpenAr,
    required this.overdueArTotal,
    required this.overdueInvoiceCount,
    required this.totalOpenAp,
    required this.overdueApTotal,
    required this.dueIn7DaysApTotal,
    required this.overdueSupplierCount,
    required this.pendingPurchaseApprovalsCount,
  });

  final String totalOpenAr;
  final String overdueArTotal;
  final int overdueInvoiceCount;
  final String totalOpenAp;
  final String overdueApTotal;
  final String dueIn7DaysApTotal;
  final int overdueSupplierCount;
  final int pendingPurchaseApprovalsCount;

  factory OwnerDashboardCredit.fromJson(Map<String, dynamic> json) => OwnerDashboardCredit(
    totalOpenAr: json['totalOpenAr']?.toString() ?? '0',
    overdueArTotal: json['overdueArTotal']?.toString() ?? '0',
    overdueInvoiceCount: (json['overdueInvoiceCount'] as num?)?.toInt() ?? 0,
    totalOpenAp: json['totalOpenAp']?.toString() ?? '0',
    overdueApTotal: json['overdueApTotal']?.toString() ?? '0',
    dueIn7DaysApTotal: json['dueIn7DaysApTotal']?.toString() ?? '0',
    overdueSupplierCount: (json['overdueSupplierCount'] as num?)?.toInt() ?? 0,
    pendingPurchaseApprovalsCount: (json['pendingPurchaseApprovalsCount'] as num?)?.toInt() ?? 0,
  );
}

@immutable
class OwnerDashboardSessionItem {
  const OwnerDashboardSessionItem({
    required this.sessionId,
    required this.sessionNumber,
    required this.branchName,
    required this.drawerCode,
    required this.drawerName,
    required this.cashierName,
    required this.status,
    required this.openingFloat,
    this.expectedClosingCash,
    this.actualClosingCash,
    this.cashVariance,
    this.varianceReason,
    required this.openedAt,
    this.closedAt,
  });

  final String sessionId;
  final String sessionNumber;
  final String branchName;
  final String drawerCode;
  final String drawerName;
  final String cashierName;
  final String status;
  final String openingFloat;
  final String? expectedClosingCash;
  final String? actualClosingCash;
  final String? cashVariance;
  final String? varianceReason;
  final String openedAt;
  final String? closedAt;

  factory OwnerDashboardSessionItem.fromJson(Map<String, dynamic> json) =>
      OwnerDashboardSessionItem(
        sessionId: json['sessionId'] as String? ?? '',
        sessionNumber: json['sessionNumber'] as String? ?? '',
        branchName: json['branchName'] as String? ?? '',
        drawerCode: json['drawerCode'] as String? ?? '',
        drawerName: json['drawerName'] as String? ?? '',
        cashierName: json['cashierName'] as String? ?? '',
        status: (json['status'] as String? ?? '').trim().toUpperCase(),
        openingFloat: json['openingFloat']?.toString() ?? '0',
        expectedClosingCash: json['expectedClosingCash']?.toString(),
        actualClosingCash: json['actualClosingCash']?.toString(),
        cashVariance: json['cashVariance']?.toString(),
        varianceReason: (json['varianceReason'] as String?)?.trim(),
        openedAt: json['openedAt'] as String? ?? '',
        closedAt: json['closedAt'] as String?,
      );
}

@immutable
class OwnerDashboardAlertItem {
  const OwnerDashboardAlertItem({
    required this.id,
    required this.severity,
    required this.category,
    required this.title,
    required this.detail,
    required this.route,
  });

  final String id;
  final OwnerAlertSeverity severity;
  final String category;
  final String title;
  final String detail;
  final String route;

  factory OwnerDashboardAlertItem.fromJson(Map<String, dynamic> json) => OwnerDashboardAlertItem(
    id: json['id'] as String? ?? '',
    severity: OwnerAlertSeverity.fromApi(json['severity'] as String?),
    category: (json['category'] as String? ?? '').trim().toUpperCase(),
    title: json['title'] as String? ?? '',
    detail: json['detail'] as String? ?? '',
    route: json['route'] as String? ?? '',
  );
}

@immutable
class OwnerDashboardReport {
  const OwnerDashboardReport({
    required this.currency,
    required this.currencyScale,
    required this.timezone,
    required this.businessDate,
    this.branchId,
    required this.sales,
    required this.cashControl,
    required this.inventory,
    required this.credit,
    required this.sessions,
    required this.alerts,
  });

  final String currency;
  final int currencyScale;
  final String timezone;
  final String businessDate;
  final String? branchId;
  final OwnerDashboardSales sales;
  final OwnerDashboardCashControl cashControl;
  final OwnerDashboardInventory inventory;
  final OwnerDashboardCredit credit;
  final List<OwnerDashboardSessionItem> sessions;
  final List<OwnerDashboardAlertItem> alerts;

  factory OwnerDashboardReport.fromJson(Map<String, dynamic> json) => OwnerDashboardReport(
    currency: json['currency'] as String? ?? 'MMK',
    currencyScale: (json['currencyScale'] as num?)?.toInt() ?? MoneyFormatter.defaultMoneyScale,
    timezone: json['timezone'] as String? ?? 'Asia/Yangon',
    businessDate: json['businessDate'] as String? ?? '',
    branchId: (json['branchId'] as String?)?.trim(),
    sales: OwnerDashboardSales.fromJson(
      json['sales'] as Map<String, dynamic>? ?? const <String, dynamic>{},
    ),
    cashControl: OwnerDashboardCashControl.fromJson(
      json['cashControl'] as Map<String, dynamic>? ?? const <String, dynamic>{},
    ),
    inventory: OwnerDashboardInventory.fromJson(
      json['inventory'] as Map<String, dynamic>? ?? const <String, dynamic>{},
    ),
    credit: OwnerDashboardCredit.fromJson(
      json['credit'] as Map<String, dynamic>? ?? const <String, dynamic>{},
    ),
    sessions: ((json['sessions'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(OwnerDashboardSessionItem.fromJson)
        .toList(growable: false),
    alerts: ((json['alerts'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(OwnerDashboardAlertItem.fromJson)
        .toList(growable: false),
  );
}
