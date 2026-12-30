import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../domain/scan_result_parser.dart';

typedef ScannerViewBuilder = Widget Function(void Function(String rawCode) onDetect);

/// Opens the opaque Material 3 Camera Barcode & Vela Member QR Scanner bottom sheet.
/// Returns the parsed [PosScanIntent] when a valid barcode, SKU, or Vela Member Pass QR is detected.
Future<PosScanIntent?> showBarcodeScannerSheet({
  required BuildContext context,
  ScannerViewBuilder? scannerViewBuilder,
  bool isMyanmar = false,
}) {
  return showModalBottomSheet<PosScanIntent>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) =>
        BarcodeScannerSheet(scannerViewBuilder: scannerViewBuilder, isMyanmar: isMyanmar),
  );
}

class BarcodeScannerSheet extends StatefulWidget {
  const BarcodeScannerSheet({
    super.key,
    this.scannerViewBuilder,
    this.onScanIntent,
    this.closeOnDetect = true,
    this.isMyanmar = false,
  });

  /// Optional test/preview override replacing the native [MobileScanner] camera widget.
  final ScannerViewBuilder? scannerViewBuilder;
  final ValueChanged<PosScanIntent>? onScanIntent;
  final bool closeOnDetect;
  final bool isMyanmar;

  @override
  State<BarcodeScannerSheet> createState() => _BarcodeScannerSheetState();
}

class _BarcodeScannerSheetState extends State<BarcodeScannerSheet> {
  final TextEditingController _manualController = TextEditingController();
  MobileScannerController? _cameraController;

  bool _torchOn = false;
  bool _hasEmitted = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    if (widget.scannerViewBuilder == null) {
      _cameraController = MobileScannerController(
        detectionSpeed: DetectionSpeed.normal,
        detectionTimeoutMs: 400,
      );
    }
  }

  @override
  void dispose() {
    _manualController.dispose();
    _cameraController?.dispose();
    super.dispose();
  }

  void _handleRawCode(String rawCode) {
    if (widget.closeOnDetect && _hasEmitted) return;
    final intent = ScanResultParser.parse(rawCode);
    if (intent == null) {
      setState(() {
        _errorMessage = widget.isMyanmar
            ? 'ဘားကုဒ် သို့မဟုတ် SKU ထည့်သွင်းပါ။'
            : 'Enter or scan a valid barcode, SKU, or Vela Member QR.';
      });
      return;
    }

    HapticFeedback.mediumImpact();
    setState(() {
      _errorMessage = null;
      if (widget.closeOnDetect) {
        _hasEmitted = true;
      }
    });
    widget.onScanIntent?.call(intent);
    if (widget.closeOnDetect && mounted) {
      Navigator.of(context).pop(intent);
    }
  }

  Future<void> _toggleTorch() async {
    final controller = _cameraController;
    if (controller == null) return;
    try {
      await controller.toggleTorch();
      if (mounted) {
        setState(() => _torchOn = !_torchOn);
      }
    } catch (_) {
      // Torch unavailable on device/simulator.
    }
  }

  Future<void> _switchCamera() async {
    final controller = _cameraController;
    if (controller == null) return;
    try {
      await controller.switchCamera();
    } catch (_) {
      // Secondary camera unavailable.
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMyanmar;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          AppSpacing.xl,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.border,
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Row(
              children: <Widget>[
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        isMy ? 'ဘားကုဒ် / မန်ဘာ QR စကန်ဖတ်ရန်' : 'Scan Barcode or Member QR',
                        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      Text(
                        isMy
                            ? 'ပစ္စည်းဘားကုဒ် သို့မဟုတ် Vela Member Pass QR ကို ချိန်ပါ'
                            : 'Point at product barcode/SKU or Vela Member Pass QR',
                        style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                      ),
                    ],
                  ),
                ),
                if (widget.scannerViewBuilder == null) ...<Widget>[
                  IconButton(
                    key: const ValueKey<String>('scanner-torch-button'),
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    onPressed: _toggleTorch,
                    icon: Icon(_torchOn ? Icons.flash_on_rounded : Icons.flash_off_rounded),
                    tooltip: isMy ? 'မီးဖွင့်/ပိတ်' : 'Toggle Torch',
                  ),
                  IconButton(
                    key: const ValueKey<String>('scanner-flip-camera-button'),
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    onPressed: _switchCamera,
                    icon: const Icon(Icons.cameraswitch_outlined),
                    tooltip: isMy ? 'ကင်မရာပြောင်းရန်' : 'Switch Camera',
                  ),
                ],
                IconButton(
                  key: const ValueKey<String>('scanner-close-button'),
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                  tooltip: isMy ? 'ပိတ်ရန်' : 'Close',
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            // Camera viewfinder (opaque container + crisp corner border frame, zero BackdropFilter)
            ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.card),
              child: Container(
                height: 230,
                color: const Color(0xFF0B0D12),
                child: Stack(
                  fit: StackFit.expand,
                  children: <Widget>[
                    if (widget.scannerViewBuilder != null)
                      widget.scannerViewBuilder!(_handleRawCode)
                    else
                      MobileScanner(
                        controller: _cameraController,
                        onDetect: (capture) {
                          for (final barcode in capture.barcodes) {
                            final raw = barcode.rawValue;
                            if (raw != null && raw.trim().isNotEmpty) {
                              _handleRawCode(raw);
                              break;
                            }
                          }
                        },
                        errorBuilder: (ctx, error) => Center(
                          child: Padding(
                            padding: const EdgeInsets.all(AppSpacing.lg),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: <Widget>[
                                const Icon(
                                  Icons.videocam_off_outlined,
                                  color: Colors.white70,
                                  size: 32,
                                ),
                                const SizedBox(height: AppSpacing.sm),
                                Text(
                                  isMy
                                      ? 'ကင်မရာ အသုံးပြုမရပါ။ အောက်တွင် ကုဒ်ရိုက်ထည့်နိုင်ပါသည်။'
                                      : 'Camera unavailable (${error.errorCode.name}). Use manual/USB entry below.',
                                  textAlign: TextAlign.center,
                                  style: AppTypography.caption(Colors.white70, myanmar: isMy),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    IgnorePointer(
                      child: Center(
                        child: Container(
                          width: 220,
                          height: 120,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(AppRadius.sm),
                            border: Border.all(color: colors.primary, width: 2.5),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            if (_errorMessage != null) ...<Widget>[
              Text(_errorMessage!, style: AppTypography.helperText(colors.danger, myanmar: isMy)),
              const SizedBox(height: AppSpacing.sm),
            ],
            // Instant manual / USB HID barcode entry field
            Row(
              children: <Widget>[
                Expanded(
                  child: TextField(
                    key: const ValueKey<String>('scanner-manual-input'),
                    controller: _manualController,
                    textInputAction: TextInputAction.search,
                    onSubmitted: _handleRawCode,
                    decoration: InputDecoration(
                      labelText: isMy
                          ? 'ဘားကုဒ် / SKU / CUST-... ရိုက်ထည့်ရန်'
                          : 'Manual / USB Barcode, SKU or CUST-...',
                      prefixIcon: const Icon(Icons.qr_code_scanner_rounded),
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                SizedBox(
                  height: 52,
                  child: FilledButton(
                    key: const ValueKey<String>('scanner-manual-submit-button'),
                    onPressed: () => _handleRawCode(_manualController.text),
                    style: FilledButton.styleFrom(
                      backgroundColor: colors.primary,
                      foregroundColor: colors.onPrimary,
                      shape: AppRadius.pillShape,
                    ),
                    child: Text(isMy ? 'ရှာမည်' : 'Lookup'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
