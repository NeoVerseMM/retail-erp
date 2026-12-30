import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/permissions/pos_permission_dialogs.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../domain/scan_result_parser.dart';
import 'barcode_scanner_sheet.dart';

/// Optional route `extra` payload when pushing `/pos/scanner` via GoRouter.
@immutable
class BarcodeScannerRouteExtra {
  const BarcodeScannerRouteExtra({this.scannerViewBuilder, this.isMyanmar});

  final ScannerViewBuilder? scannerViewBuilder;
  final bool? isMyanmar;
}

/// Full-page opaque Material 3 Camera Barcode & Vela Member QR Scanner (`/pos/scanner`).
///
/// Integrates [VelaPermissionService] (`VelaAppPermission.camera`) with a bilingual
/// rationale dialog before invoking the OS prompt, an "Open App Settings" guide when
/// permanently denied, and an always-available manual / USB HID barcode entry dock.
class BarcodeScannerScreen extends ConsumerStatefulWidget {
  const BarcodeScannerScreen({
    super.key,
    this.scannerViewBuilder,
    this.onScanIntent,
    this.closeOnDetect = true,
    this.isMyanmar,
  });

  final ScannerViewBuilder? scannerViewBuilder;
  final ValueChanged<PosScanIntent>? onScanIntent;
  final bool closeOnDetect;
  final bool? isMyanmar;

  @override
  ConsumerState<BarcodeScannerScreen> createState() => _BarcodeScannerScreenState();
}

class _BarcodeScannerScreenState extends ConsumerState<BarcodeScannerScreen>
    with WidgetsBindingObserver {
  final TextEditingController _manualController = TextEditingController();
  MobileScannerController? _cameraController;

  VelaPermissionResult? _permissionResult;
  bool _isCheckingPermission = true;
  bool _torchOn = false;
  bool _hasEmitted = false;
  String? _errorMessage;

  bool _awaitingSettingsReturn = false;

  bool get _isMy =>
      widget.isMyanmar ?? (ref.read(posPreferencesProvider).locale == AppLocaleCode.my);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.hideCurrentSnackBar();
        unawaited(_requestCameraAccess());
      }
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _manualController.dispose();
    _cameraController?.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _awaitingSettingsReturn && mounted) {
      _awaitingSettingsReturn = false;
      unawaited(_recheckPermissionAfterSettings());
    }
  }

  Future<void> _recheckPermissionAfterSettings() async {
    final permissionService = ref.read(velaPermissionServiceProvider);
    final status = await permissionService.check(VelaAppPermission.camera);
    if (!mounted) return;
    if (status == VelaPermissionStatus.granted) {
      _ensureCameraController();
    }
    setState(() {
      _permissionResult = VelaPermissionResult(
        permission: VelaAppPermission.camera,
        status: status,
      );
      _isCheckingPermission = false;
    });
  }

  bool get _canShowCamera {
    final result = _permissionResult;
    if (result == null) return false;
    if (result.isGranted) return true;
    return result.status == VelaPermissionStatus.unsupported && widget.scannerViewBuilder != null;
  }

  void _ensureCameraController() {
    if (widget.scannerViewBuilder != null || _cameraController != null) return;
    _cameraController = MobileScannerController(
      detectionSpeed: DetectionSpeed.normal,
      detectionTimeoutMs: 400,
    );
  }

  Future<void> _requestCameraAccess() async {
    if (!mounted) return;
    setState(() => _isCheckingPermission = true);
    VelaPermissionResult result = const VelaPermissionResult(
      permission: VelaAppPermission.camera,
      status: VelaPermissionStatus.denied,
    );
    try {
      final permissionService = ref.read(velaPermissionServiceProvider);
      result = await requestPosCameraPermission(
        context,
        permissionService: permissionService,
        isMy: _isMy,
      );
    } on PlatformException {
      result = const VelaPermissionResult(
        permission: VelaAppPermission.camera,
        status: VelaPermissionStatus.denied,
      );
    } finally {
      if (mounted) {
        if (result.isGranted) {
          _ensureCameraController();
        }
        setState(() {
          _permissionResult = result;
          _isCheckingPermission = false;
        });
      }
    }
  }

  Future<void> _openSettings() async {
    _awaitingSettingsReturn = true;
    final permissionService = ref.read(velaPermissionServiceProvider);
    await permissionService.openSettings();
  }

  void _popWithResult(PosScanIntent intent) {
    if (!mounted) return;
    final router = GoRouter.maybeOf(context);
    if (router != null && context.canPop()) {
      context.pop(intent);
      return;
    }
    Navigator.of(context).pop(intent);
  }

  void _handleRawCode(String rawCode) {
    if (widget.closeOnDetect && _hasEmitted) return;
    PosScanIntent? intent;
    try {
      intent = ScanResultParser.parse(rawCode);
    } catch (_) {
      intent = null;
    }
    if (intent == null) {
      setState(() {
        _errorMessage = _isMy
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
    if (widget.closeOnDetect) {
      _popWithResult(intent);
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
    final responsive = context.velaResponsive;
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = widget.isMyanmar ?? (prefs.locale == AppLocaleCode.my);
    final canScanLive = _canShowCamera;

    return Scaffold(
      key: const ValueKey<String>('pos-barcode-scanner-screen'),
      backgroundColor: colors.canvas,
      appBar: AppBar(
        title: Text(
          isMy ? 'ဘားကုဒ် / မန်ဘာ QR စကန်' : 'Scan Barcode / QR',
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
        ),
        actions: <Widget>[
          if (canScanLive && widget.scannerViewBuilder == null) ...<Widget>[
            IconButton(
              key: const ValueKey<String>('scanner-torch-button'),
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              onPressed: _toggleTorch,
              icon: Icon(
                _torchOn ? Icons.flash_on_rounded : Icons.flash_off_rounded,
                size: responsive.iconSize(22),
              ),
              tooltip: isMy ? 'မီးဖွင့်/ပိတ်' : 'Toggle Torch',
            ),
            IconButton(
              key: const ValueKey<String>('scanner-flip-camera-button'),
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              onPressed: _switchCamera,
              icon: Icon(Icons.cameraswitch_outlined, size: responsive.iconSize(22)),
              tooltip: isMy ? 'ကင်မရာပြောင်းရန်' : 'Switch Camera',
            ),
          ],
        ],
      ),
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Expanded(
              child: Padding(
                padding: EdgeInsets.fromLTRB(
                  responsive.pagePadding,
                  AppSpacing.sm,
                  responsive.pagePadding,
                  AppSpacing.md,
                ),
                child: Align(
                  alignment: Alignment.center,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: VelaConstants.maxDetailWidth),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(AppRadius.dialog),
                      child: ColoredBox(
                        color: const Color(0xFF0B0D12),
                        child: _buildViewfinderContent(context, isMy: isMy),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Container(
              decoration: BoxDecoration(
                color: colors.surface,
                border: Border(
                  top: BorderSide(
                    color: context.isHighContrast ? colors.controlBorder : colors.border,
                  ),
                ),
              ),
              child: VelaResponsiveContainer(
                maxWidth: VelaConstants.maxDetailWidth,
                padding: EdgeInsets.fromLTRB(
                  responsive.pagePadding,
                  AppSpacing.md,
                  responsive.pagePadding,
                  AppSpacing.lg,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Text(
                      isMy
                          ? 'ပစ္စည်းဘားကုဒ်၊ SKU သို့မဟုတ် Vela Member Pass (CUST-...) ရိုက်ထည့်နိုင်ပါသည်'
                          : 'Point camera at barcode/QR or use manual / USB HID entry below',
                      style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    if (_errorMessage != null) ...<Widget>[
                      Text(
                        _errorMessage!,
                        style: AppTypography.helperText(colors.danger, myanmar: isMy),
                      ),
                      const SizedBox(height: AppSpacing.xs),
                    ],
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
                                  ? 'ဘားကုဒ် / SKU / CUST-...'
                                  : 'Manual / USB Barcode, SKU or CUST-...',
                              prefixIcon: Icon(
                                Icons.qr_code_scanner_rounded,
                                size: responsive.iconSize(20),
                              ),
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
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildViewfinderContent(BuildContext context, {required bool isMy}) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;

    if (_isCheckingPermission) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(color: colors.surfaceSubtle, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: Icon(
                Icons.camera_alt_outlined,
                size: responsive.iconSize(26),
                color: colors.textPrimary,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              isMy ? 'ကင်မရာ စစ်ဆေးနေသည်...' : 'Preparing camera...',
              style: AppTypography.caption(Colors.white70, myanmar: isMy),
            ),
          ],
        ),
      );
    }

    if (_canShowCamera) {
      return Stack(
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
                      Icon(
                        Icons.videocam_off_outlined,
                        color: Colors.white70,
                        size: responsive.iconSize(32),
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
                width: responsive.isCompactPhone ? 200 : 240,
                height: responsive.isCompactPhone ? 120 : 144,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(AppRadius.sm),
                  border: Border.all(color: colors.primary, width: 2.5),
                ),
              ),
            ),
          ),
        ],
      );
    }

    final result = _permissionResult;
    final needsSettings = result?.needsAppSettings ?? false;
    final isUnsupported = result?.status == VelaPermissionStatus.unsupported;

    return Center(
      child: SingleChildScrollView(
        padding: EdgeInsets.all(responsive.pagePadding),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Container(
                width: 56,
                height: 56,
                decoration: BoxDecoration(
                  color: needsSettings ? colors.warningSoft : colors.surfaceSubtle,
                  shape: BoxShape.circle,
                ),
                alignment: Alignment.center,
                child: Icon(
                  needsSettings ? Icons.no_photography_outlined : Icons.camera_alt_outlined,
                  size: responsive.iconSize(28),
                  color: needsSettings ? colors.warning : colors.textPrimary,
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                needsSettings
                    ? (isMy ? 'ကင်မရာခွင့်ပြုချက် ပိတ်ထားပါသည်' : 'Camera Permission Disabled')
                    : isUnsupported
                    ? (isMy ? 'ဤစက်တွင် ကင်မရာမရနိုင်ပါ' : 'Camera Unavailable on This Device')
                    : (isMy ? 'ကင်မရာခွင့်ပြုချက် လိုအပ်ပါသည်' : 'Camera Access Needed'),
                textAlign: TextAlign.center,
                style: AppTypography.sectionTitle(Colors.white, myanmar: isMy),
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                needsSettings
                    ? (isMy
                          ? 'App Settings တွင် ကင်မရာဖွင့်ပါ သို့မဟုတ် အောက်တွင် ဘားကုဒ်/SKU ကိုယ်တိုင် ရိုက်ထည့်ပါ။'
                          : 'Enable Camera access in OS App Settings, or enter barcodes manually below.')
                    : isUnsupported
                    ? (isMy
                          ? 'အောက်ရှိ ဘားကုဒ်/SKU အကွက်တွင် ကိုယ်တိုင် သို့မဟုတ် USB စကင်နာဖြင့် ရိုက်ထည့်ပါ။'
                          : 'Use manual entry or a USB HID barcode scanner below.')
                    : (isMy
                          ? 'ကုန်ပစ္စည်းနှင့် Vela Member QR များကို စကန်ဖတ်ရန် ကင်မရာခွင့်ပြုပါ။'
                          : 'Allow camera access to scan products and Vela Member QR codes.'),
                textAlign: TextAlign.center,
                style: AppTypography.caption(Colors.white70, myanmar: isMy),
              ),
              if (!isUnsupported) ...<Widget>[
                const SizedBox(height: AppSpacing.lg),
                Wrap(
                  spacing: AppSpacing.sm,
                  runSpacing: AppSpacing.sm,
                  alignment: WrapAlignment.center,
                  children: <Widget>[
                    if (needsSettings)
                      FilledButton.icon(
                        key: const ValueKey<String>('scanner-open-settings-button'),
                        onPressed: _openSettings,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(160, AppTouchTarget.minSize),
                          backgroundColor: colors.primary,
                          foregroundColor: colors.onPrimary,
                          shape: AppRadius.pillShape,
                        ),
                        icon: const Icon(Icons.settings_outlined, size: 18),
                        label: Text(isMy ? 'App Settings ဖွင့်မည်' : 'Open App Settings'),
                      )
                    else
                      FilledButton.icon(
                        key: const ValueKey<String>('scanner-request-permission-button'),
                        onPressed: _requestCameraAccess,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(160, AppTouchTarget.minSize),
                          backgroundColor: colors.primary,
                          foregroundColor: colors.onPrimary,
                          shape: AppRadius.pillShape,
                        ),
                        icon: const Icon(Icons.camera_alt_outlined, size: 18),
                        label: Text(isMy ? 'ကင်မရာ ခွင့်ပြုမည်' : 'Grant Camera Access'),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
