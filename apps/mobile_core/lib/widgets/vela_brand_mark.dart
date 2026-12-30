import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';

enum VelaMarkVariant { customer, pos }

/// Pure-vector Flutter rendering of the official Vela Faceted 4-Point Star mark:
/// - [VelaMarkVariant.customer]: Ice-Mist plate + Royal Indigo star + Warm Gold diamond spark
/// - [VelaMarkVariant.pos]: Deep Royal Indigo plate + Frosted White-Ice star + Sky-Cyan 2×2 POS tiles
class VelaBrandMark extends StatelessWidget {
  const VelaBrandMark({
    super.key,
    this.size = 56,
    this.elevated = true,
    this.variant = VelaMarkVariant.customer,
  });

  final double size;
  final bool elevated;
  final VelaMarkVariant variant;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final colors = context.appColors;
    final radius = size * 0.23;
    final isPos = variant == VelaMarkVariant.pos;

    final List<Color> plateColors = isPos
        ? const <Color>[Color(0xFF354EEB), Color(0xFF2538BA), Color(0xFF111966)]
        : (isDark
              ? const <Color>[Color(0xFF1F2437), Color(0xFF0E111E)]
              : const <Color>[Color(0xFFFFFFFF), Color(0xFFF1F5FF), Color(0xFFE1E8FA)]);

    final Color borderColor = isPos
        ? const Color(0xFF6B82FF).withValues(alpha: 0.45)
        : (isDark ? const Color(0xFF34416B).withValues(alpha: 0.7) : const Color(0xFFD5DEF5));

    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(radius),
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: plateColors,
          ),
          border: Border.all(color: borderColor, width: 1),
          boxShadow: elevated
              ? <BoxShadow>[
                  BoxShadow(
                    color: colors.primary.withValues(alpha: isPos || isDark ? 0.3 : 0.14),
                    blurRadius: size * 0.28,
                    offset: Offset(0, size * 0.1),
                  ),
                ]
              : null,
        ),
        child: CustomPaint(painter: _VelaStarPainter(variant: variant)),
      ),
    );
  }
}

class _VelaStarPainter extends CustomPainter {
  const _VelaStarPainter({required this.variant});

  final VelaMarkVariant variant;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final cx = w / 2;
    final cy = h / 2;
    final r = w * 0.34;
    final pull = w * 0.082;
    final isPos = variant == VelaMarkVariant.pos;

    final starPath = Path()
      ..moveTo(cx, cy - r)
      ..quadraticBezierTo(cx + pull, cy - pull, cx + r, cy)
      ..quadraticBezierTo(cx + pull, cy + pull, cx, cy + r)
      ..quadraticBezierTo(cx - pull, cy + pull, cx - r, cy)
      ..quadraticBezierTo(cx - pull, cy - pull, cx, cy - r)
      ..close();

    final starPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: isPos
            ? const <Color>[Color(0xFFFFFFFF), Color(0xFFEAF1FF), Color(0xFFBDD0FF)]
            : const <Color>[Color(0xFF5B73FF), Color(0xFF2D43D6), Color(0xFF1B2A9E)],
      ).createShader(Rect.fromCircle(center: Offset(cx, cy), radius: r));

    canvas.drawPath(starPath, starPaint);

    // Top-left specular facet
    final topLeftFacet = Path()
      ..moveTo(cx, cy - r)
      ..quadraticBezierTo(cx - pull, cy - pull, cx - r, cy)
      ..lineTo(cx, cy)
      ..close();
    canvas.drawPath(
      topLeftFacet,
      Paint()..color = Colors.white.withValues(alpha: isPos ? 0.52 : 0.28),
    );

    // Bottom-right depth facet
    final bottomRightFacet = Path()
      ..moveTo(cx + r, cy)
      ..quadraticBezierTo(cx + pull, cy + pull, cx, cy + r)
      ..lineTo(cx, cy)
      ..close();
    canvas.drawPath(
      bottomRightFacet,
      Paint()..color = const Color(0xFF0F172A).withValues(alpha: isPos ? 0.18 : 0.24),
    );

    if (isPos) {
      // Sky-Cyan 2x2 POS register tile grid core
      final tileSize = w * 0.072;
      final gap = w * 0.022;
      final tileRadius = Radius.circular(w * 0.02);
      final halfSpan = tileSize + (gap / 2);
      final tilePaint = Paint()
        ..shader =
            const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: <Color>[Color(0xFF38BDF8), Color(0xFF2D43D6)],
            ).createShader(
              Rect.fromCenter(center: Offset(cx, cy), width: halfSpan * 2, height: halfSpan * 2),
            );

      final offsets = <Offset>[
        Offset(cx - halfSpan, cy - halfSpan),
        Offset(cx + gap / 2, cy - halfSpan),
        Offset(cx - halfSpan, cy + gap / 2),
        Offset(cx + gap / 2, cy + gap / 2),
      ];
      for (final pos in offsets) {
        canvas.drawRRect(
          RRect.fromRectAndRadius(Rect.fromLTWH(pos.dx, pos.dy, tileSize, tileSize), tileRadius),
          tilePaint,
        );
      }
      return;
    }

    // Center Warm Gold loyalty spark core
    final gr = w * 0.115;
    final gp = w * 0.032;
    final gemPath = Path()
      ..moveTo(cx, cy - gr)
      ..quadraticBezierTo(cx + gp, cy - gp, cx + gr, cy)
      ..quadraticBezierTo(cx + gp, cy + gp, cx, cy + gr)
      ..quadraticBezierTo(cx - gp, cy + gp, cx - gr, cy)
      ..quadraticBezierTo(cx - gp, cy - gp, cx, cy - gr)
      ..close();

    final gemPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: <Color>[Color(0xFFFDE68A), Color(0xFFF59E0B), Color(0xFFD97706)],
      ).createShader(Rect.fromCircle(center: Offset(cx, cy), radius: gr));
    canvas.drawPath(gemPath, gemPaint);

    final gemHighlight = Path()
      ..moveTo(cx, cy - gr)
      ..quadraticBezierTo(cx - gp, cy - gp, cx - gr, cy)
      ..lineTo(cx, cy)
      ..close();
    canvas.drawPath(gemHighlight, Paint()..color = Colors.white.withValues(alpha: 0.42));
  }

  @override
  bool shouldRepaint(covariant _VelaStarPainter oldDelegate) => oldDelegate.variant != variant;
}
