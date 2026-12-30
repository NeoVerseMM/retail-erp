import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

import '../theme/app_tokens.dart';
import 'esc_pos_encoder.dart';

/// Renders [EscPosReceiptDocument] instances onto an off-screen monochrome
/// canvas using Flutter's `dart:ui` text shaping (`Inter` + `NotoSansMyanmar`)
/// and encodes the raster image into standard ESC/POS `GS v 0` commands.
///
/// Thermal printers with limited UTF-8 / Myanmar codepage support produce
/// garbled text for Unicode scripts like Burmese (`\u1000-\u109F`). Rasterizing
/// receipts into 1-bit `GS v 0` bitmap strips guarantees crisp Myanmar + Latin
/// output on any standard 58mm (384-dot) or 80mm (576-dot) ESC/POS printer.
class EscPosBitmapRenderer {
  const EscPosBitmapRenderer({this.luminanceThreshold = defaultLuminanceThreshold});

  /// Default grayscale threshold (`0..255`). Pixels darker than this value are
  /// emitted as heated black thermal dots (`1`).
  static const int defaultLuminanceThreshold = 160;

  /// Maximum strip height per `GS v 0` command to keep memory bounded inside
  /// low-RAM thermal printer receive buffers.
  static const int maxStripHeightPx = 256;

  /// ESC/POS `GS v 0` raster bit-image command prefix in normal (`1x1`) mode.
  static const List<int> cmdRasterBitImagePrefix = <int>[0x1D, 0x76, 0x30, 0x00];

  /// Myanmar-safe line height for thermal receipt layout (prevents clipping of
  /// stacked Burmese consonants, pre-base vowels, and tone marks).
  static const double _receiptLineHeight = 1.45;

  final int luminanceThreshold;

  /// Encodes raw RGBA8888 pixels (`widthPx * heightPx * 4` bytes) into a
  /// complete ESC/POS `GS v 0` monochrome raster byte stream, chunked into
  /// vertical strips of at most [maxStripHeightPx] rows.
  static Uint8List encodeMonochromeRaster({
    required int widthPx,
    required int heightPx,
    required Uint8List rgbaBytes,
    int luminanceThreshold = defaultLuminanceThreshold,
    bool openCashDrawer = false,
    bool cutPaper = true,
  }) {
    if (widthPx <= 0) {
      throw ArgumentError.value(widthPx, 'widthPx', 'Must be greater than zero.');
    }
    if (heightPx <= 0) {
      throw ArgumentError.value(heightPx, 'heightPx', 'Must be greater than zero.');
    }
    final expectedLength = widthPx * heightPx * 4;
    if (rgbaBytes.length < expectedLength) {
      throw ArgumentError.value(
        rgbaBytes.length,
        'rgbaBytes.length',
        'Expected at least $expectedLength RGBA bytes for ${widthPx}x$heightPx image.',
      );
    }

    final widthBytes = (widthPx + 7) ~/ 8;
    final xL = widthBytes & 0xFF;
    final xH = (widthBytes >> 8) & 0xFF;

    final builder = BytesBuilder(copy: false);
    builder.add(EscPosReceiptEncoder.cmdInit);

    for (var yStart = 0; yStart < heightPx; yStart += maxStripHeightPx) {
      final stripHeight = math.min(maxStripHeightPx, heightPx - yStart);
      final yL = stripHeight & 0xFF;
      final yH = (stripHeight >> 8) & 0xFF;

      builder.add(<int>[...cmdRasterBitImagePrefix, xL, xH, yL, yH]);

      final stripData = Uint8List(widthBytes * stripHeight);
      for (var localY = 0; localY < stripHeight; localY++) {
        final y = yStart + localY;
        final rowPixelOffset = y * widthPx * 4;
        final rowByteOffset = localY * widthBytes;

        for (var x = 0; x < widthPx; x++) {
          final pxOffset = rowPixelOffset + (x << 2);
          final a = rgbaBytes[pxOffset + 3];
          if (a == 0) {
            continue;
          }

          final r = rgbaBytes[pxOffset];
          final g = rgbaBytes[pxOffset + 1];
          final b = rgbaBytes[pxOffset + 2];

          final int luminance;
          if (a == 255) {
            luminance = (299 * r + 587 * g + 114 * b) ~/ 1000;
          } else {
            // Composite semi-transparent anti-aliased edge pixels over white paper.
            final invA = 255 - a;
            final compR = (r * a + 255 * invA) ~/ 255;
            final compG = (g * a + 255 * invA) ~/ 255;
            final compB = (b * a + 255 * invA) ~/ 255;
            luminance = (299 * compR + 587 * compG + 114 * compB) ~/ 1000;
          }

          if (luminance < luminanceThreshold) {
            stripData[rowByteOffset + (x >> 3)] |= 1 << (7 - (x & 7));
          }
        }
      }

      builder.add(stripData);
    }

    // Advance paper past the tear bar / auto-cutter blade.
    builder.add(const <int>[0x0A, 0x0A, 0x0A]);

    if (openCashDrawer) {
      builder.add(EscPosReceiptEncoder.cmdOpenCashDrawer);
    }
    if (cutPaper) {
      builder.add(EscPosReceiptEncoder.cmdPartialCut);
    }

    return builder.takeBytes();
  }

  /// Renders [doc] with Myanmar-safe typography (`Inter` + `NotoSansMyanmar`,
  /// lineHeight `1.45`, zero `letterSpacing`) and returns ESC/POS `GS v 0` bytes.
  Future<Uint8List> renderReceiptToEscPos(
    EscPosReceiptDocument doc, {
    ThermalPaperWidth paperWidth = ThermalPaperWidth.mm80,
    bool openCashDrawer = false,
    bool cutPaper = true,
  }) async {
    final widthPx = paperWidth.dotWidth;
    final isNarrow = paperWidth == ThermalPaperWidth.mm58;
    final padX = isNarrow ? 8.0 : 12.0;
    final contentWidth = widthPx - (padX * 2);

    final titleStyle = _style(fontSize: isNarrow ? 24 : 30, fontWeight: FontWeight.w700);
    final bannerStyle = _style(fontSize: isNarrow ? 17 : 20, fontWeight: FontWeight.w700);
    final bodyStyle = _style(fontSize: isNarrow ? 18 : 22, fontWeight: FontWeight.w500);
    final bodyBoldStyle = _style(fontSize: isNarrow ? 18 : 22, fontWeight: FontWeight.w700);
    final subDetailStyle = _style(fontSize: isNarrow ? 16 : 20, fontWeight: FontWeight.w500);
    final amountStyle = _style(
      fontSize: isNarrow ? 18 : 22,
      fontWeight: FontWeight.w600,
      tabular: true,
    );
    final totalStyle = _style(
      fontSize: isNarrow ? 22 : 26,
      fontWeight: FontWeight.w700,
      tabular: true,
    );

    final blocks = <_ReceiptBlock>[];
    final painters = <TextPainter>[];

    TextPainter createPainter(String text, TextStyle style, {TextAlign align = TextAlign.left}) {
      final painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textAlign: align,
        textDirection: TextDirection.ltr,
      );
      painters.add(painter);
      return painter;
    }

    void addTextBlock(
      String text,
      TextStyle style, {
      TextAlign align = TextAlign.left,
      double bottomGap = 4,
    }) {
      final painter = createPainter(text, style, align: align)..layout(maxWidth: contentWidth);
      blocks.add(_TextBlock(painter: painter, align: align, bottomGap: bottomGap));
    }

    void addKeyValue(
      String left,
      String right, {
      TextStyle? leftStyle,
      TextStyle? rightStyle,
      double bottomGap = 4,
    }) {
      final cleanLeft = left.trim();
      final cleanRight = right.trim();
      final effectiveLeftStyle = leftStyle ?? bodyStyle;
      final effectiveRightStyle = rightStyle ?? amountStyle;

      final rightPainter = createPainter(cleanRight, effectiveRightStyle, align: TextAlign.right)
        ..layout(maxWidth: contentWidth);

      const gap = 12.0;
      final remainingLeft = contentWidth - rightPainter.width - gap;
      if (remainingLeft >= contentWidth * 0.30) {
        final leftPainter = createPainter(cleanLeft, effectiveLeftStyle)
          ..layout(maxWidth: remainingLeft);
        blocks.add(
          _KeyValueBlock(
            leftPainter: leftPainter,
            rightPainter: rightPainter,
            stacked: false,
            bottomGap: bottomGap,
          ),
        );
      } else {
        final leftPainter = createPainter(cleanLeft, effectiveLeftStyle)
          ..layout(maxWidth: contentWidth);
        blocks.add(
          _KeyValueBlock(
            leftPainter: leftPainter,
            rightPainter: rightPainter,
            stacked: true,
            bottomGap: bottomGap,
          ),
        );
      }
    }

    void addDivider({bool strong = false}) {
      blocks.add(_DividerBlock(thickness: strong ? 2.5 : 1.5, verticalPadding: 10));
    }

    ui.Picture? picture;
    ui.Image? image;
    try {
      // Header
      addTextBlock(doc.shopName.trim(), titleStyle, align: TextAlign.center, bottomGap: 6);
      final phone = doc.shopPhone?.trim();
      if (phone != null && phone.isNotEmpty) {
        addTextBlock(phone, subDetailStyle, align: TextAlign.center, bottomGap: 2);
      }
      final address = doc.shopAddress?.trim();
      if (address != null && address.isNotEmpty) {
        addTextBlock(address, subDetailStyle, align: TextAlign.center, bottomGap: 4);
      }
      if (doc.isOfflineReceipt) {
        final bannerPainter = createPainter(
          '[OFFLINE RECEIPT - PENDING SYNC]',
          bannerStyle,
          align: TextAlign.center,
        )..layout(maxWidth: contentWidth - 20);
        blocks.add(_BannerBlock(painter: bannerPainter, padding: 8, bottomGap: 8));
      }

      // Metadata
      addDivider(strong: true);
      addKeyValue('Receipt:', doc.documentNumber, rightStyle: bodyBoldStyle);
      addKeyValue('Date:', doc.issuedAtLabel, rightStyle: amountStyle);
      addKeyValue('Cashier:', doc.cashierName, rightStyle: bodyStyle);
      addKeyValue('Customer:', doc.customerName, rightStyle: bodyStyle);
      addDivider();

      // Line Items
      for (final line in doc.lines) {
        addTextBlock(line.name.trim(), bodyBoldStyle, bottomGap: 2);
        addKeyValue(
          '  ${line.quantityLabel} x ${line.unitPriceLabel}',
          line.lineTotalLabel,
          leftStyle: subDetailStyle,
          rightStyle: amountStyle,
          bottomGap: 8,
        );
      }

      // Totals
      addDivider();
      addKeyValue('Subtotal', doc.subtotalLabel);
      final discount = doc.discountLabel?.trim();
      if (discount != null && discount.isNotEmpty) {
        addKeyValue('Discount', discount);
      }
      final tax = doc.taxLabel?.trim();
      if (tax != null && tax.isNotEmpty) {
        addKeyValue('Tax', tax);
      }
      addKeyValue(
        'TOTAL',
        doc.grandTotalLabel,
        leftStyle: totalStyle,
        rightStyle: totalStyle,
        bottomGap: 6,
      );
      addDivider(strong: true);

      // Payments
      if (doc.splitPayments.isNotEmpty) {
        for (final payment in doc.splitPayments) {
          addKeyValue('Paid (${payment.methodLabel.trim()})', payment.amountLabel);
          final referenceNo = payment.referenceNo?.trim();
          if (referenceNo != null && referenceNo.isNotEmpty) {
            addTextBlock('  Ref: $referenceNo', subDetailStyle, bottomGap: 4);
          }
        }
      } else {
        addKeyValue('Paid (${doc.paymentMethodLabel})', doc.amountTenderedLabel);
      }

      final changeDue = doc.changeDueLabel?.trim();
      if (changeDue != null && changeDue.isNotEmpty) {
        addKeyValue('Change', changeDue, leftStyle: bodyBoldStyle, rightStyle: amountStyle);
      }

      // Footer
      final footer = doc.footerNote?.trim();
      if (footer != null && footer.isNotEmpty) {
        blocks.add(const _SpacerBlock(12));
        addTextBlock(footer, subDetailStyle, align: TextAlign.center, bottomGap: 4);
      }

      const topPadding = 16.0;
      const bottomPadding = 24.0;
      var totalHeight = topPadding + bottomPadding;
      for (final block in blocks) {
        totalHeight += block.height;
      }
      final heightPx = math.max(1, totalHeight.ceil());

      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder, Rect.fromLTWH(0, 0, widthPx.toDouble(), heightPx.toDouble()));

      // Solid white thermal paper background.
      canvas.drawRect(
        Rect.fromLTWH(0, 0, widthPx.toDouble(), heightPx.toDouble()),
        Paint()..color = const Color(0xFFFFFFFF),
      );

      var y = topPadding;
      for (final block in blocks) {
        block.paint(canvas, padX, y, contentWidth);
        y += block.height;
      }

      picture = recorder.endRecording();
      image = await picture.toImage(widthPx, heightPx);
      final byteData = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
      if (byteData == null) {
        throw StateError('Failed to extract RGBA bitmap bytes for thermal receipt.');
      }

      final rgbaBytes = byteData.buffer.asUint8List(byteData.offsetInBytes, byteData.lengthInBytes);
      return encodeMonochromeRaster(
        widthPx: widthPx,
        heightPx: heightPx,
        rgbaBytes: rgbaBytes,
        luminanceThreshold: luminanceThreshold,
        openCashDrawer: openCashDrawer,
        cutPaper: cutPaper,
      );
    } finally {
      for (final painter in painters) {
        painter.dispose();
      }
      image?.dispose();
      picture?.dispose();
    }
  }

  static TextStyle _style({
    required double fontSize,
    required FontWeight fontWeight,
    bool tabular = false,
  }) {
    return TextStyle(
      fontFamily: AppTypography.latinFontFamily,
      fontFamilyFallback: AppTypography.myanmarFontFallback,
      fontSize: fontSize,
      height: _receiptLineHeight,
      letterSpacing: 0,
      fontWeight: fontWeight,
      color: const Color(0xFF000000),
      fontFeatures: tabular ? AppTypography.tabularFeatures : null,
    );
  }
}

sealed class _ReceiptBlock {
  const _ReceiptBlock();

  double get height;
  void paint(Canvas canvas, double padX, double y, double contentWidth);
}

final class _TextBlock extends _ReceiptBlock {
  const _TextBlock({required this.painter, required this.align, required this.bottomGap});

  final TextPainter painter;
  final TextAlign align;
  final double bottomGap;

  @override
  double get height => painter.height + bottomGap;

  @override
  void paint(Canvas canvas, double padX, double y, double contentWidth) {
    final dx = switch (align) {
      TextAlign.center => padX + ((contentWidth - painter.width) / 2),
      TextAlign.right || TextAlign.end => padX + (contentWidth - painter.width),
      _ => padX,
    };
    painter.paint(canvas, Offset(dx, y));
  }
}

final class _KeyValueBlock extends _ReceiptBlock {
  const _KeyValueBlock({
    required this.leftPainter,
    required this.rightPainter,
    required this.stacked,
    required this.bottomGap,
  });

  final TextPainter leftPainter;
  final TextPainter rightPainter;
  final bool stacked;
  final double bottomGap;

  @override
  double get height => stacked
      ? leftPainter.height + rightPainter.height + bottomGap
      : math.max(leftPainter.height, rightPainter.height) + bottomGap;

  @override
  void paint(Canvas canvas, double padX, double y, double contentWidth) {
    if (stacked) {
      leftPainter.paint(canvas, Offset(padX, y));
      rightPainter.paint(
        canvas,
        Offset(padX + contentWidth - rightPainter.width, y + leftPainter.height),
      );
      return;
    }
    leftPainter.paint(canvas, Offset(padX, y));
    rightPainter.paint(canvas, Offset(padX + contentWidth - rightPainter.width, y));
  }
}

final class _BannerBlock extends _ReceiptBlock {
  const _BannerBlock({required this.painter, required this.padding, required this.bottomGap});

  final TextPainter painter;
  final double padding;
  final double bottomGap;

  @override
  double get height => painter.height + (padding * 2) + bottomGap + 6;

  @override
  void paint(Canvas canvas, double padX, double y, double contentWidth) {
    final rect = Rect.fromLTWH(padX, y + 4, contentWidth, painter.height + (padding * 2));
    final borderPaint = Paint()
      ..color = const Color(0xFF000000)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0;
    canvas.drawRect(rect, borderPaint);
    final dx = padX + ((contentWidth - painter.width) / 2);
    painter.paint(canvas, Offset(dx, rect.top + padding));
  }
}

final class _DividerBlock extends _ReceiptBlock {
  const _DividerBlock({required this.thickness, required this.verticalPadding});

  final double thickness;
  final double verticalPadding;

  @override
  double get height => thickness + (verticalPadding * 2);

  @override
  void paint(Canvas canvas, double padX, double y, double contentWidth) {
    final lineY = y + verticalPadding + (thickness / 2);
    final paint = Paint()
      ..color = const Color(0xFF000000)
      ..strokeWidth = thickness;
    if (thickness >= 2.0) {
      canvas.drawLine(Offset(padX, lineY), Offset(padX + contentWidth, lineY), paint);
      return;
    }
    // Crisp dashed thermal rule for secondary section breaks.
    const dashWidth = 8.0;
    const dashGap = 5.0;
    var cursor = padX;
    final endX = padX + contentWidth;
    while (cursor < endX) {
      final segEnd = math.min(cursor + dashWidth, endX);
      canvas.drawLine(Offset(cursor, lineY), Offset(segEnd, lineY), paint);
      cursor += dashWidth + dashGap;
    }
  }
}

final class _SpacerBlock extends _ReceiptBlock {
  const _SpacerBlock(this.space);

  final double space;

  @override
  double get height => space;

  @override
  void paint(Canvas canvas, double padX, double y, double contentWidth) {}
}
