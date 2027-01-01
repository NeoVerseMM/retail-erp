import 'dart:convert';

import 'package:flutter/foundation.dart';

/// Standard thermal receipt paper widths in millimeters.
enum ThermalPaperWidth {
  mm80(widthMm: 80, columns: 48),
  mm58(widthMm: 58, columns: 32);

  const ThermalPaperWidth({required this.widthMm, required this.columns});

  final int widthMm;
  final int columns;

  /// Printable thermal head dot width at standard 203 DPI (`576` for 80mm,
  /// `384` for 58mm).
  int get dotWidth => this == ThermalPaperWidth.mm80 ? 576 : 384;
}

@immutable
class EscPosPaymentLine {
  const EscPosPaymentLine({required this.methodLabel, required this.amountLabel, this.referenceNo});

  final String methodLabel;
  final String amountLabel;
  final String? referenceNo;
}

@immutable
class EscPosReceiptLine {
  const EscPosReceiptLine({
    required this.name,
    required this.quantityLabel,
    required this.unitPriceLabel,
    required this.lineTotalLabel,
    this.discountNote,
  });

  final String name;
  final String quantityLabel;
  final String unitPriceLabel;
  final String lineTotalLabel;
  final String? discountNote;
}

@immutable
class EscPosReceiptDocument {
  const EscPosReceiptDocument({
    required this.shopName,
    this.shopPhone,
    this.shopAddress,
    required this.documentNumber,
    this.isOfflineReceipt = false,
    required this.issuedAtLabel,
    required this.cashierName,
    required this.customerName,
    required this.lines,
    required this.subtotalLabel,
    this.discountLabel,
    this.taxLabel,
    required this.grandTotalLabel,
    required this.paymentMethodLabel,
    required this.amountTenderedLabel,
    this.splitPayments = const <EscPosPaymentLine>[],
    this.changeDueLabel,
    this.footerNote,
  });

  final String shopName;
  final String? shopPhone;
  final String? shopAddress;
  final String documentNumber;
  final bool isOfflineReceipt;
  final String issuedAtLabel;
  final String cashierName;
  final String customerName;
  final List<EscPosReceiptLine> lines;
  final String subtotalLabel;
  final String? discountLabel;
  final String? taxLabel;
  final String grandTotalLabel;
  final String paymentMethodLabel;
  final String amountTenderedLabel;
  final List<EscPosPaymentLine> splitPayments;
  final String? changeDueLabel;
  final String? footerNote;
}

/// Returns `true` when [doc] contains any non-ASCII code units (> `0x7F`),
/// including Myanmar Unicode (`\u1000-\u109F`), so callers can route to
/// raster bitmap printing for crisp script output on thermal printers.
bool containsMyanmarOrNonAscii(EscPosReceiptDocument doc) =>
    EscPosReceiptEncoder.containsMyanmarOrNonAscii(doc);

/// Pure-Dart ESC/POS binary command builder supporting 80mm (48-col) and
/// 58mm (32-col) thermal receipt printers, partial cut (`GS V`), and
/// RJ11 cash-drawer kick pulse (`ESC p`).
class EscPosReceiptEncoder {
  const EscPosReceiptEncoder({this.paperWidth = ThermalPaperWidth.mm80});

  final ThermalPaperWidth paperWidth;

  static const List<int> cmdInit = <int>[0x1B, 0x40]; // ESC @
  static const List<int> cmdAlignLeft = <int>[0x1B, 0x61, 0x00];
  static const List<int> cmdAlignCenter = <int>[0x1B, 0x61, 0x01];
  static const List<int> cmdAlignRight = <int>[0x1B, 0x61, 0x02];
  static const List<int> cmdBoldOn = <int>[0x1B, 0x45, 0x01];
  static const List<int> cmdBoldOff = <int>[0x1B, 0x45, 0x00];
  static const List<int> cmdDoubleSizeOn = <int>[0x1D, 0x21, 0x11];
  static const List<int> cmdNormalSize = <int>[0x1D, 0x21, 0x00];
  static const List<int> cmdPartialCut = <int>[0x1D, 0x56, 0x42, 0x03]; // GS V 66 3
  static const List<int> cmdOpenCashDrawer = <int>[0x1B, 0x70, 0x00, 0x19, 0xFA]; // ESC p 0 25 250

  /// Checks whether any printable text field in [doc] contains characters
  /// outside 7-bit ASCII (`> 0x7F`), such as Myanmar Unicode (`\u1000-\u109F`).
  static bool containsMyanmarOrNonAscii(EscPosReceiptDocument doc) {
    if (_hasNonAscii(doc.shopName) ||
        _hasNonAscii(doc.shopPhone) ||
        _hasNonAscii(doc.shopAddress) ||
        _hasNonAscii(doc.documentNumber) ||
        _hasNonAscii(doc.issuedAtLabel) ||
        _hasNonAscii(doc.cashierName) ||
        _hasNonAscii(doc.customerName) ||
        _hasNonAscii(doc.subtotalLabel) ||
        _hasNonAscii(doc.discountLabel) ||
        _hasNonAscii(doc.taxLabel) ||
        _hasNonAscii(doc.grandTotalLabel) ||
        _hasNonAscii(doc.paymentMethodLabel) ||
        _hasNonAscii(doc.amountTenderedLabel) ||
        _hasNonAscii(doc.changeDueLabel) ||
        _hasNonAscii(doc.footerNote)) {
      return true;
    }

    for (final line in doc.lines) {
      if (_hasNonAscii(line.name) ||
          _hasNonAscii(line.quantityLabel) ||
          _hasNonAscii(line.unitPriceLabel) ||
          _hasNonAscii(line.lineTotalLabel)) {
        return true;
      }
    }

    for (final payment in doc.splitPayments) {
      if (_hasNonAscii(payment.methodLabel) ||
          _hasNonAscii(payment.amountLabel) ||
          _hasNonAscii(payment.referenceNo)) {
        return true;
      }
    }

    return false;
  }

  static bool _hasNonAscii(String? value) {
    if (value == null || value.isEmpty) {
      return false;
    }
    for (var i = 0; i < value.length; i++) {
      if (value.codeUnitAt(i) > 0x7F) {
        return true;
      }
    }
    return false;
  }

  /// Encodes a complete receipt into ESC/POS bytes ready for LAN TCP (`:9100`)
  /// or Bluetooth SPP/BLE serial writes.
  Uint8List encodeReceipt(
    EscPosReceiptDocument doc, {
    bool openCashDrawer = false,
    bool cutPaper = true,
  }) {
    final buf = <int>[];
    final cols = paperWidth.columns;
    final divider = '-' * cols;

    void writeLine(String text) {
      buf.addAll(utf8.encode(text));
      buf.add(0x0A);
    }

    void writeKeyValue(String left, String right) {
      final cleanLeft = left.trim();
      final cleanRight = right.trim();
      final maxLeft = cols - cleanRight.length - 1;
      if (maxLeft <= 0) {
        writeLine(cleanLeft);
        writeLine(cleanRight.padLeft(cols));
        return;
      }
      final truncatedLeft = cleanLeft.length > maxLeft
          ? '${cleanLeft.substring(0, maxLeft - 1)}…'
          : cleanLeft;
      final spaces = cols - truncatedLeft.length - cleanRight.length;
      writeLine('$truncatedLeft${' ' * (spaces > 0 ? spaces : 1)}$cleanRight');
    }

    buf.addAll(cmdInit);

    // Header
    buf.addAll(cmdAlignCenter);
    buf.addAll(cmdBoldOn);
    buf.addAll(cmdDoubleSizeOn);
    writeLine(doc.shopName.trim());
    buf.addAll(cmdNormalSize);
    buf.addAll(cmdBoldOff);

    if (doc.shopPhone != null && doc.shopPhone!.trim().isNotEmpty) {
      writeLine(doc.shopPhone!.trim());
    }
    if (doc.shopAddress != null && doc.shopAddress!.trim().isNotEmpty) {
      writeLine(doc.shopAddress!.trim());
    }
    if (doc.isOfflineReceipt) {
      buf.addAll(cmdBoldOn);
      writeLine('[OFFLINE RECEIPT - PENDING SYNC]');
      buf.addAll(cmdBoldOff);
    }

    // Metadata
    buf.addAll(cmdAlignLeft);
    writeLine(divider);
    writeKeyValue('Receipt:', doc.documentNumber);
    writeKeyValue('Date:', doc.issuedAtLabel);
    writeKeyValue('Cashier:', doc.cashierName);
    writeKeyValue('Customer:', doc.customerName);
    writeLine(divider);

    // Items
    for (final line in doc.lines) {
      writeLine(line.name.trim());
      writeKeyValue('  ${line.quantityLabel} x ${line.unitPriceLabel}', line.lineTotalLabel);
      final note = line.discountNote?.trim();
      if (note != null && note.isNotEmpty) {
        writeLine('  $note');
      }
    }

    // Totals
    writeLine(divider);
    writeKeyValue('Subtotal', doc.subtotalLabel);
    if (doc.discountLabel != null && doc.discountLabel!.trim().isNotEmpty) {
      writeKeyValue('Discount', doc.discountLabel!);
    }
    if (doc.taxLabel != null && doc.taxLabel!.trim().isNotEmpty) {
      writeKeyValue('Tax', doc.taxLabel!);
    }
    buf.addAll(cmdBoldOn);
    writeKeyValue('TOTAL', doc.grandTotalLabel);
    buf.addAll(cmdBoldOff);
    writeLine(divider);

    if (doc.splitPayments.isNotEmpty) {
      for (final payment in doc.splitPayments) {
        writeKeyValue('Paid (${payment.methodLabel.trim()})', payment.amountLabel);
        final referenceNo = payment.referenceNo?.trim();
        if (referenceNo != null && referenceNo.isNotEmpty) {
          writeLine('  Ref: $referenceNo');
        }
      }
    } else {
      writeKeyValue('Paid (${doc.paymentMethodLabel})', doc.amountTenderedLabel);
    }
    if (doc.changeDueLabel != null && doc.changeDueLabel!.trim().isNotEmpty) {
      writeKeyValue('Change', doc.changeDueLabel!);
    }

    if (doc.footerNote != null && doc.footerNote!.trim().isNotEmpty) {
      buf.add(0x0A);
      buf.addAll(cmdAlignCenter);
      writeLine(doc.footerNote!.trim());
    }

    buf.addAll(<int>[0x0A, 0x0A, 0x0A]);
    if (openCashDrawer) {
      buf.addAll(cmdOpenCashDrawer);
    }
    if (cutPaper) {
      buf.addAll(cmdPartialCut);
    }

    return Uint8List.fromList(buf);
  }

  /// Generates a clean diagnostic test-print ticket for printer setup screens.
  Uint8List encodeTestTicket({required String shopName, required String printerLabel}) {
    final buf = <int>[];
    final divider = '=' * paperWidth.columns;
    buf.addAll(cmdInit);
    buf.addAll(cmdAlignCenter);
    buf.addAll(cmdBoldOn);
    buf.addAll(utf8.encode('VELA POS TEST PRINT\n'));
    buf.addAll(cmdBoldOff);
    buf.addAll(utf8.encode('$divider\n'));
    buf.addAll(utf8.encode('$shopName\n'));
    buf.addAll(utf8.encode('Printer: $printerLabel\n'));
    buf.addAll(utf8.encode('Paper: ${paperWidth.widthMm}mm (${paperWidth.columns} cols)\n'));
    buf.addAll(utf8.encode('$divider\n\n\n'));
    buf.addAll(cmdPartialCut);
    return Uint8List.fromList(buf);
  }
}
