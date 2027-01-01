import 'dart:async';

import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/config/pos_server_url_controller.dart';
import '../../../core/permissions/pos_permission_dialogs.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../../profile/presentation/staff_profile_settings_sheet.dart';
import '../../scanner/presentation/pos_hardware_scanner_listener.dart';
import '../domain/pos_permissions.dart';
import 'pos_controller.dart';

/// Shared pending-outbox safety guard displayed before signing out of Vela POS.
///
/// When [pendingOutboxCount] > 0, warns the operator prominently that unsynced
/// offline sales have NOT been uploaded to cloud yet and signing out will
/// permanently erase them from this device (`ADR-0028`).
Future<bool> confirmPosSignOutWithOutboxGuard(
  BuildContext context, {
  required int pendingOutboxCount,
  required bool isMy,
}) {
  if (pendingOutboxCount > 0) {
    return showVelaConfirmDialog(
      context: context,
      title: isMy
          ? 'မပို့ရသေးသော အော့ဖ်လိုင်းအရောင်းများ ရှိနေသည်'
          : 'Unsynced Offline Sales Warning',
      message: isMy
          ? 'ဆာဗာသို့ မပို့ရသေးသော အော့ဖ်လိုင်းအရောင်း $pendingOutboxCount ခု ကျန်ရှိနေပါသည်။ အကောင့်ထွက်ပါက ဤစက်မှ အပြီးတိုင် ဖျက်ပစ်ပါမည်။ ဦးစွာ Outbox စင့်ခ်လုပ်ပါ သို့မဟုတ် ဖျက်၍ ထွက်ပါ။'
          : '$pendingOutboxCount unsynced offline sale(s) have NOT been uploaded to cloud yet. Signing out will permanently erase them from this device.',
      cancelLabel: isMy ? 'မထွက်တော့ပါ (စင့်ခ်အရင်လုပ်မည်)' : 'Cancel (Go Sync First)',
      confirmLabel: isMy ? 'ဖျက်၍ အကောင့်ထွက်မည်' : 'Sign Out & Discard',
      tone: VelaDialogTone.danger,
      icon: Icons.warning_amber_rounded,
      isMyanmar: isMy,
    );
  }

  return showVelaConfirmDialog(
    context: context,
    title: isMy ? 'အကောင့်ထွက်မည်လား?' : 'Sign Out of Vela POS?',
    message: isMy
        ? 'ဤစက်ပေါ်ရှိ သင့်အကောင့်နှင့် စက်တွင်း Cache ဒေတာများကို ရှင်းလင်းပြီး အကောင့်ထွက်ပါမည်။'
        : 'Your session and cached operational data will be cleared from this device.',
    confirmLabel: isMy ? 'အကောင့်ထွက်မည်' : 'Sign Out',
    tone: VelaDialogTone.danger,
    icon: Icons.logout_rounded,
    isMyanmar: isMy,
  );
}

/// Clean, modular **Settings Hub** tab organizing Vela POS settings into
/// a top Staff Profile summary card (tapping straight into profile-only
/// Manage Profile) followed by dedicated grouped sections (Counter & Hardware,
/// Counter Operations, Security & Counter Access, Offline Storage & Diagnostics)
/// without duplicate entries (`ADR-0023` / `ADR-0027`).
class PosSettingsHubTab extends ConsumerWidget {
  const PosSettingsHubTab({
    super.key,
    required this.session,
    required this.isMy,
    required this.onOpenProfileSettings,
    required this.onOpenPrinterSettings,
    required this.onOpenDisplayPreferences,
    required this.onOpenSyncData,
    required this.onOpenApiLogs,
    this.onOpenShift,
    this.onOpenPinSwitch,
    this.onOpenSecuritySettings,
    this.activeBranchName,
  });

  final StaffSession session;
  final bool isMy;
  final String? activeBranchName;
  final Future<void> Function() onOpenProfileSettings;
  final Future<void> Function() onOpenPrinterSettings;
  final Future<void> Function() onOpenDisplayPreferences;
  final Future<void> Function() onOpenSyncData;
  final Future<void> Function() onOpenApiLogs;
  final Future<void> Function()? onOpenShift;
  final Future<void> Function()? onOpenPinSwitch;
  final Future<void> Function()? onOpenSecuritySettings;

  String _themeLabel(AppThemePreference pref) => switch (pref) {
    AppThemePreference.light => isMy ? 'အလင်း' : 'Light',
    AppThemePreference.dark => isMy ? 'အမှောင်' : 'Dark',
    AppThemePreference.system => isMy ? 'စနစ်အတိုင်း' : 'System',
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final permissions = PosPermissions(session.permissions);
    final branchLabel = (activeBranchName ?? workspace.activeBranch?.name ?? '').trim();
    final hasBranch =
        workspace.activeBranchId.trim().isNotEmpty || session.branchId.trim().isNotEmpty;

    final String printerSubtitle = workspace.printerConfig.isConfigured
        ? workspace.printerConfig.displayLabel
        : (isMy ? 'ပရင်တာ မချိတ်ရသေး' : 'Not configured yet');
    final String displaySubtitle =
        '${_themeLabel(prefs.themeMode)} · ${prefs.locale == AppLocaleCode.my ? 'မြန်မာ' : 'English'} · ${prefs.hardwareScannerEnabled ? (isMy ? 'စကင်နာ ဖွင့်' : 'Scanner On') : (isMy ? 'စကင်နာ ပိတ်' : 'Scanner Off')}';
    final String syncSubtitle =
        '${workspace.catalog.length} ${isMy ? 'ပစ္စည်း' : 'items'} · ${workspace.pendingOutboxCount} ${isMy ? 'ကျန်' : 'pending'}';

    final counterSections = <_SettingsHubTileSpec>[
      _SettingsHubTileSpec(
        key: const ValueKey<String>('settings-tile-printer'),
        icon: Icons.print_rounded,
        title: isMy ? 'ပရင်တာ ဆက်တင်' : 'Printer Settings',
        subtitle: printerSubtitle,
        iconBg: colors.accentSoft,
        iconFg: colors.accent,
        onTap: onOpenPrinterSettings,
      ),
      _SettingsHubTileSpec(
        key: const ValueKey<String>('settings-tile-preferences'),
        icon: Icons.tune_rounded,
        title: isMy ? 'အပြင်အဆင်နှင့် ဘာသာ' : 'Display & Preferences',
        subtitle: displaySubtitle,
        iconBg: colors.warningSoft,
        iconFg: colors.warning,
        onTap: onOpenDisplayPreferences,
      ),
    ];

    final counterOperationSections = <_SettingsHubTileSpec>[
      if (onOpenShift != null && permissions.canAccessShifts && hasBranch)
        _SettingsHubTileSpec(
          key: const ValueKey<String>('settings-tile-shift'),
          icon: Icons.point_of_sale_rounded,
          title: isMy ? 'ကောင်တာအဆိုင်း စီမံရန်' : 'Cashier Shift',
          subtitle: isMy
              ? 'ငွေသေတ္တာဖွင့်ခြင်း၊ ငွေထည့်/ထုတ်နှင့် အဆိုင်းပိတ်ခြင်း'
              : 'Open drawer, cash movements & shift close',
          iconBg: colors.accentSoft,
          iconFg: colors.accent,
          onTap: onOpenShift!,
        ),
      if (onOpenPinSwitch != null && hasBranch)
        _SettingsHubTileSpec(
          key: const ValueKey<String>('settings-tile-pin-switch'),
          icon: Icons.dialpad_rounded,
          title: isMy ? 'ဝန်ထမ်း PIN အမြန်ပြောင်းရန်' : 'Quick Staff PIN Switch',
          subtitle: isMy
              ? 'ကောင်တာစက်ပေါ်တွင် ဝန်ထမ်းအမြန်ပြောင်းလဲရန်'
              : 'Switch active cashier at the counter terminal',
          iconBg: colors.accentSoft,
          iconFg: colors.accent,
          onTap: onOpenPinSwitch!,
        ),
    ];

    final securitySections = <_SettingsHubTileSpec>[
      _SettingsHubTileSpec(
        key: const ValueKey<String>('settings-tile-security'),
        icon: Icons.security_rounded,
        title: isMy ? 'လုံခြုံရေးနှင့် ကောင်တာဝင်ခွင့်' : 'Security & Counter Access',
        subtitle: isMy
            ? 'စကားဝှက်၊ POS PIN၊ 2FA နှင့် စက်များ'
            : 'Password, POS PIN, 2FA & active devices',
        iconBg: colors.accentSoft,
        iconFg: colors.accent,
        onTap:
            onOpenSecuritySettings ??
            () => Navigator.of(context).push<void>(
              MaterialPageRoute<void>(builder: (_) => const PosSecuritySettingsScreen()),
            ),
      ),
    ];

    final dataDiagnosticSections = <_SettingsHubTileSpec>[
      _SettingsHubTileSpec(
        key: const ValueKey<String>('settings-tile-sync'),
        icon: Icons.sync_rounded,
        title: isMy ? 'အော့ဖ်လိုင်း ဒေတာနှင့် စစ်ဆေးရန်' : 'Offline Storage & Diagnostics',
        subtitle: syncSubtitle,
        iconBg: workspace.pendingOutboxCount > 0 ? colors.warningSoft : colors.surfaceSubtle,
        iconFg: workspace.pendingOutboxCount > 0 ? colors.warning : colors.textPrimary,
        badgeCount: workspace.pendingOutboxCount,
        onTap: onOpenSyncData,
      ),
      _SettingsHubTileSpec(
        key: const ValueKey<String>('pos-open-api-logs-tile'),
        icon: Icons.receipt_long_outlined,
        title: isMy ? 'API လှုပ်ရှားမှု မှတ်တမ်း' : 'API Activity Logs',
        subtitle: isMy ? 'ဆာဗာတောင်းဆိုမှု မှတ်တမ်းများ' : 'Local sanitized request history',
        iconBg: colors.accentSoft,
        iconFg: colors.accent,
        onTap: onOpenApiLogs,
      ),
    ];

    return ListView(
      key: const ValueKey<String>('pos-settings-tab-scroll'),
      padding: EdgeInsets.zero,
      children: <Widget>[
        VelaResponsiveContainer(
          maxWidth: VelaConstants.maxDetailWidth,
          padding: EdgeInsets.fromLTRB(
            responsive.pagePadding,
            AppSpacing.sm + 2,
            responsive.pagePadding,
            VelaBottomNavBar.scrollBottomClearance(context, extra: AppSpacing.xxl),
          ),
          child: Column(
            key: const ValueKey<String>('pos-settings-section-list'),
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              // Top Section: User Profile Summary Card -> Manage Profile
              VelaCard(
                key: const ValueKey<String>('pos-open-profile-settings-card'),
                padding: const EdgeInsets.all(AppSpacing.md),
                onTap: () => unawaited(onOpenProfileSettings()),
                child: Row(
                  children: <Widget>[
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(color: colors.accentSoft, shape: BoxShape.circle),
                      alignment: Alignment.center,
                      child: Icon(Icons.badge_outlined, size: 22, color: colors.accent),
                    ),
                    const SizedBox(width: AppSpacing.sm + 4),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            session.fullName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                          ),
                          Text(
                            session.email,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.caption(colors.textSecondary),
                          ),
                          Text(
                            '${branchLabel.isNotEmpty ? '$branchLabel · ' : ''}${session.shopName} (${session.domainCode}) · Max Discount ${session.maxDiscountPercent}%',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            isMy ? 'ပရိုဖိုင် ပြင်ဆင်ရန် နှိပ်ပါ' : 'Tap to manage profile',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.caption(colors.accent, myanmar: isMy),
                          ),
                        ],
                      ),
                    ),
                    Icon(Icons.chevron_right_rounded, color: colors.textSecondary),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.md),

              // Section 1: Counter & Hardware
              Padding(
                padding: const EdgeInsets.only(left: 4, bottom: 6),
                child: Text(
                  isMy ? 'ကောင်တာနှင့် စက်ပစ္စည်း' : 'Counter & Hardware',
                  style: AppTypography.label(colors.textMuted, myanmar: isMy),
                ),
              ),
              _SettingsGroupedListCard(items: counterSections, isMy: isMy),
              const SizedBox(height: AppSpacing.md),

              // Section 2: Counter Operations
              if (counterOperationSections.isNotEmpty) ...<Widget>[
                Padding(
                  padding: const EdgeInsets.only(left: 4, bottom: 6),
                  child: Text(
                    isMy ? 'ကောင်တာ လုပ်ငန်းများ' : 'Counter Operations',
                    style: AppTypography.label(colors.textMuted, myanmar: isMy),
                  ),
                ),
                _SettingsGroupedListCard(items: counterOperationSections, isMy: isMy),
                const SizedBox(height: AppSpacing.md),
              ],

              // Section 3: Security & Counter Access
              Padding(
                padding: const EdgeInsets.only(left: 4, bottom: 6),
                child: Text(
                  isMy ? 'လုံခြုံရေးနှင့် ကောင်တာဝင်ခွင့်' : 'Security & Counter Access',
                  style: AppTypography.label(colors.textMuted, myanmar: isMy),
                ),
              ),
              _SettingsGroupedListCard(items: securitySections, isMy: isMy),
              const SizedBox(height: AppSpacing.md),

              // Section 4: Offline Storage & Diagnostics
              Padding(
                padding: const EdgeInsets.only(left: 4, bottom: 6),
                child: Text(
                  isMy ? 'အော့ဖ်လိုင်း ဒေတာနှင့် စစ်ဆေးရန်' : 'Offline Storage & Diagnostics',
                  style: AppTypography.label(colors.textMuted, myanmar: isMy),
                ),
              ),
              _SettingsGroupedListCard(items: dataDiagnosticSections, isMy: isMy),
              const SizedBox(height: AppSpacing.md),

              // Sign Out Action
              VelaButton(
                key: const ValueKey<String>('pos-signout-button'),
                label: isMy ? 'အကောင့်ထွက်မည်' : 'Sign Out',
                icon: Icons.logout_rounded,
                variant: VelaButtonVariant.softDanger,
                fullWidth: true,
                isMyanmar: isMy,
                onPressed: () async {
                  final totalPending = await ref
                      .read(posWorkspaceControllerProvider.notifier)
                      .countPendingOutboxAcrossAllBranches();
                  if (!context.mounted) return;
                  final confirmed = await confirmPosSignOutWithOutboxGuard(
                    context,
                    pendingOutboxCount: totalPending,
                    isMy: isMy,
                  );
                  if (!confirmed || !context.mounted) return;
                  await ref.read(staffAuthControllerProvider.notifier).logout();
                },
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Dedicated full-page **Security & Counter Access** screen (`/pos/settings/security`)
/// exposing Change Password, Counter POS PIN, Two-Factor Authentication (2FA),
/// and Sign Out All Devices (with multi-branch pending-outbox guard).
class PosSecuritySettingsScreen extends ConsumerWidget {
  const PosSecuritySettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return const Scaffold(body: Center(child: VelaLoadingIndicator()));
    }

    return StaffProfileSettingsSheet(
      fullPage: true,
      mode: StaffSettingsSectionMode.securityOnly,
      session: session,
      activeBranchName: workspace.activeBranch?.name,
      pendingOutboxCount: workspace.pendingOutboxCount,
      readCurrentRefreshToken: () async =>
          (await ref.read(posTokenStorageProvider).readTokens())?.refreshToken,
      countTenantPendingOutbox: () =>
          ref.read(posWorkspaceControllerProvider.notifier).countPendingOutboxAcrossAllBranches(),
      onForceSignOut: () => unawaited(ref.read(staffAuthControllerProvider.notifier).logout()),
      onSignOut: () async {
        final totalPending = await ref
            .read(posWorkspaceControllerProvider.notifier)
            .countPendingOutboxAcrossAllBranches();
        if (!context.mounted) return;
        final confirmed = await confirmPosSignOutWithOutboxGuard(
          context,
          pendingOutboxCount: totalPending,
          isMy: isMy,
        );
        if (!confirmed || !context.mounted) return;
        await ref.read(staffAuthControllerProvider.notifier).logout();
      },
    );
  }
}

@immutable
class _SettingsHubTileSpec {
  const _SettingsHubTileSpec({
    required this.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.iconBg,
    required this.iconFg,
    required this.onTap,
    this.badgeCount = 0,
  });

  final Key key;
  final IconData icon;
  final String title;
  final String subtitle;
  final Color iconBg;
  final Color iconFg;
  final Future<void> Function() onTap;
  final int badgeCount;
}

class _SettingsGroupedListCard extends StatelessWidget {
  const _SettingsGroupedListCard({required this.items, required this.isMy});

  final List<_SettingsHubTileSpec> items;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return VelaCard(
      padding: EdgeInsets.zero,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          for (var i = 0; i < items.length; i++) ...<Widget>[
            if (i > 0) Divider(height: 1, indent: 60, color: colors.border),
            _SettingsListRow(spec: items[i], isMy: isMy),
          ],
        ],
      ),
    );
  }
}

class _SettingsListRow extends StatelessWidget {
  const _SettingsListRow({required this.spec, required this.isMy});

  final _SettingsHubTileSpec spec;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return InkWell(
      key: spec.key,
      onTap: () => unawaited(spec.onTap()),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget + 8),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.sm + 2,
          ),
          child: Row(
            children: <Widget>[
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: spec.iconBg,
                  borderRadius: BorderRadius.circular(AppRadius.sm),
                ),
                alignment: Alignment.center,
                child: Icon(spec.icon, size: 19, color: spec.iconFg),
              ),
              const SizedBox(width: AppSpacing.sm + 4),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      spec.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.bodyStrong(
                        colors.textPrimary,
                        myanmar: isMy,
                      ).copyWith(fontSize: 13.5),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      spec.subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.caption(
                        colors.textMuted,
                        myanmar: isMy,
                      ).copyWith(fontSize: 11.5),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.xs + 2),
              if (spec.badgeCount > 0) ...<Widget>[
                VelaStatusBadge(
                  label: '${spec.badgeCount}',
                  tone: VelaStatusTone.warning,
                  compact: true,
                ),
                const SizedBox(width: 4),
              ],
              Icon(Icons.chevron_right_rounded, size: 20, color: colors.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

/// Dedicated full-page **Printer Settings** screen containing ONLY thermal
/// receipt printing and cash-drawer configuration (`ADR-0023` / `ADR-0027`,
/// zero `BackdropFilter`).
class PosPrinterSettingsScreen extends ConsumerStatefulWidget {
  const PosPrinterSettingsScreen({super.key});

  @override
  ConsumerState<PosPrinterSettingsScreen> createState() => _PosPrinterSettingsScreenState();
}

class _PosPrinterSettingsScreenState extends ConsumerState<PosPrinterSettingsScreen> {
  late ThermalPrinterConnectionType _connType;
  late TextEditingController _hostController;
  late TextEditingController _portController;
  late TextEditingController _btNameController;
  late TextEditingController _btAddressController;
  late int _paperWidthMm;
  late bool _autoOpenDrawer;
  late bool _preferBitmapForMyanmar;
  bool _isScanningBt = false;
  List<BluetoothPrinterDevice> _pairedPrinters = const <BluetoothPrinterDevice>[];

  @override
  void initState() {
    super.initState();
    final cfg = ref.read(posWorkspaceControllerProvider).printerConfig;
    _connType = cfg.connectionType;
    _hostController = TextEditingController(text: cfg.host);
    _portController = TextEditingController(text: cfg.port.toString());
    _btNameController = TextEditingController(text: cfg.bluetoothName);
    _btAddressController = TextEditingController(text: cfg.bluetoothAddress);
    _paperWidthMm = cfg.paperWidthMm;
    _autoOpenDrawer = cfg.autoOpenCashDrawer;
    _preferBitmapForMyanmar = cfg.preferBitmapForMyanmar;
  }

  @override
  void dispose() {
    _hostController.dispose();
    _portController.dispose();
    _btNameController.dispose();
    _btAddressController.dispose();
    super.dispose();
  }

  ThermalPrinterConfig _buildConfig() {
    final parsedPort = int.tryParse(normalizeMyanmarDigits(_portController.text.trim())) ?? 9100;
    return ThermalPrinterConfig(
      connectionType: _connType,
      host: _hostController.text.trim(),
      port: parsedPort,
      bluetoothName: _btNameController.text.trim(),
      bluetoothAddress: _btAddressController.text.trim(),
      paperWidthMm: _paperWidthMm,
      autoOpenCashDrawer: _autoOpenDrawer,
      preferBitmapForMyanmar: _preferBitmapForMyanmar,
    );
  }

  Future<void> _scanBluetoothPrinters(bool isMy) async {
    try {
      final permissionService = ref.read(velaPermissionServiceProvider);
      final permResult = await requestPosBluetoothPrinterPermission(
        context,
        permissionService: permissionService,
        isMy: isMy,
      );
      if (!mounted) return;
      if (!permResult.isGranted && permResult.status != VelaPermissionStatus.unsupported) {
        if (!permResult.needsAppSettings) {
          VelaToast.show(
            context,
            title: isMy ? 'Bluetooth ခွင့်ပြုချက် လိုအပ်သည်' : 'Bluetooth permission required',
            description: isMy
                ? 'Bluetooth ပရင်တာရှာရန် ခွင့်ပြုချက် လိုအပ်ပါသည်။'
                : 'Allow Bluetooth access to scan paired thermal printers.',
            tone: VelaStatusTone.warning,
            isMyanmar: isMy,
          );
        }
        return;
      }

      setState(() => _isScanningBt = true);
      final devices = await ref
          .read(posWorkspaceControllerProvider.notifier)
          .discoverBluetoothPrinters();
      if (!mounted) return;
      setState(() => _pairedPrinters = devices);
      if (devices.isEmpty) {
        VelaToast.show(
          context,
          title: isMy ? 'Bluetooth ပရင်တာ မတွေ့ပါ' : 'No paired printers found',
          description: isMy
              ? 'OS Settings တွင် ဦးစွာတွဲချိတ်ပါ။'
              : 'Pair your thermal printer in OS Settings first.',
          tone: VelaStatusTone.info,
          isMyanmar: isMy,
        );
      }
    } on PlatformException catch (err) {
      if (!mounted) return;
      VelaToast.show(
        context,
        title: isMy ? 'Bluetooth မရရှိပါ' : 'Bluetooth unavailable',
        description: err.message?.trim().isNotEmpty == true ? err.message!.trim() : err.code,
        tone: VelaStatusTone.danger,
        isMyanmar: isMy,
      );
    } catch (_) {
      if (!mounted) return;
      VelaToast.show(
        context,
        title: isMy ? 'Bluetooth ရှာဖွေ၍မရပါ' : 'Bluetooth scan failed',
        tone: VelaStatusTone.danger,
        isMyanmar: isMy,
      );
    } finally {
      if (mounted) setState(() => _isScanningBt = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final prefs = ref.watch(posPreferencesProvider);
    final prefsNotifier = ref.read(posPreferencesProvider.notifier);
    final isMy = prefs.locale == AppLocaleCode.my;

    return Scaffold(
      key: const ValueKey<String>('pos-printer-settings-screen'),
      backgroundColor: colors.canvas,
      appBar: AppBar(
        title: Text(
          isMy ? 'ပရင်တာ ဆက်တင်များ' : 'Printer Settings',
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
        ),
      ),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: EdgeInsets.zero,
          children: <Widget>[
            VelaResponsiveContainer(
              maxWidth: VelaConstants.maxDetailWidth,
              padding: EdgeInsets.all(responsive.pagePadding),
              child: VelaCard(
                padding: const EdgeInsets.all(AppSpacing.md),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Text(
                      isMy ? 'ချိတ်ဆက်မှု အမျိုးအစား' : 'Connection Type',
                      style: AppTypography.label(colors.textSecondary, myanmar: isMy),
                    ),
                    const SizedBox(height: AppSpacing.xs + 2),
                    VelaSegmentedControl<ThermalPrinterConnectionType>(
                      key: const ValueKey<String>('pos-printer-conn-toggle'),
                      isMyanmar: isMy,
                      selectedValue: _connType,
                      options: const <VelaSegmentOption<ThermalPrinterConnectionType>>[
                        VelaSegmentOption<ThermalPrinterConnectionType>(
                          value: ThermalPrinterConnectionType.lanTcp,
                          icon: Icons.wifi_rounded,
                          label: 'LAN (:9100)',
                        ),
                        VelaSegmentOption<ThermalPrinterConnectionType>(
                          value: ThermalPrinterConnectionType.bluetooth,
                          icon: Icons.bluetooth_rounded,
                          label: 'Bluetooth',
                        ),
                      ],
                      onChanged: (next) => setState(() => _connType = next),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    if (_connType == ThermalPrinterConnectionType.lanTcp) ...<Widget>[
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Expanded(
                            flex: 3,
                            child: VelaTextField(
                              fieldKey: const ValueKey<String>('pos-printer-host'),
                              controller: _hostController,
                              label: isMy ? 'ပရင်တာ IP လိပ်စာ' : 'Printer IP Address',
                              hintText: '192.168.1.100',
                              prefixIcon: Icons.router_rounded,
                              keyboardType: TextInputType.url,
                              isMyanmar: isMy,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            flex: 2,
                            child: VelaTextField(
                              fieldKey: const ValueKey<String>('pos-printer-port'),
                              controller: _portController,
                              normalizeMyanmarDigits: true,
                              label: 'TCP Port',
                              hintText: '9100',
                              prefixIcon: Icons.settings_ethernet_rounded,
                              keyboardType: TextInputType.number,
                              isMyanmar: isMy,
                            ),
                          ),
                        ],
                      ),
                    ] else ...<Widget>[
                      VelaButton(
                        key: const ValueKey<String>('pos-bt-discover-button'),
                        label: isMy
                            ? 'တွဲထားသော Bluetooth ပရင်တာရှာမည်'
                            : 'Scan Paired Bluetooth Printers',
                        icon: Icons.bluetooth_searching_rounded,
                        variant: VelaButtonVariant.secondary,
                        size: VelaButtonSize.compact,
                        fullWidth: true,
                        isLoading: _isScanningBt,
                        isMyanmar: isMy,
                        onPressed: _isScanningBt ? null : () => _scanBluetoothPrinters(isMy),
                      ),
                      if (_pairedPrinters.isNotEmpty) ...<Widget>[
                        const SizedBox(height: AppSpacing.sm),
                        for (final device in _pairedPrinters)
                          ListTile(
                            dense: true,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(AppRadius.control),
                            ),
                            tileColor: colors.surfaceSubtle,
                            leading: Icon(Icons.print_outlined, color: colors.accent),
                            title: Text(
                              device.name,
                              style: AppTypography.bodyStrong(colors.textPrimary),
                            ),
                            subtitle: Text(
                              device.address,
                              style: AppTypography.caption(colors.textMuted),
                            ),
                            onTap: () {
                              _btNameController.text = device.name;
                              _btAddressController.text = device.address;
                              setState(() {});
                            },
                          ),
                      ],
                      const SizedBox(height: AppSpacing.sm),
                      VelaTextField(
                        controller: _btNameController,
                        label: 'Bluetooth Printer Name',
                        hintText: 'XP-58 / Sunmi InnerPrinter',
                        prefixIcon: Icons.bluetooth_connected_rounded,
                        isMyanmar: isMy,
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      VelaTextField(
                        controller: _btAddressController,
                        label: 'Bluetooth MAC / UUID',
                        hintText: '00:11:22:33:44:55',
                        prefixIcon: Icons.tag_rounded,
                        isMyanmar: isMy,
                      ),
                    ],
                    const SizedBox(height: AppSpacing.md),
                    Text(
                      isMy ? 'စက္ကူအကျယ်' : 'Receipt Paper Width',
                      style: AppTypography.label(colors.textSecondary, myanmar: isMy),
                    ),
                    const SizedBox(height: AppSpacing.xs + 2),
                    VelaSegmentedControl<int>(
                      key: const ValueKey<String>('pos-printer-width-toggle'),
                      isMyanmar: isMy,
                      selectedValue: _paperWidthMm,
                      options: const <VelaSegmentOption<int>>[
                        VelaSegmentOption<int>(value: 80, label: '80mm (48 col)'),
                        VelaSegmentOption<int>(value: 58, label: '58mm (32 col)'),
                      ],
                      onChanged: (next) => setState(() => _paperWidthMm = next),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    _SettingsSwitchTile(
                      key: const ValueKey<String>('pos-settings-autoprint-switch'),
                      title: isMy
                          ? 'အရောင်းအတည်ပြုတိုင်း ပရင့်ဖွင့်ထားမည်'
                          : 'Default Print Receipt ON at Checkout',
                      subtitle: isMy
                          ? 'အရောင်းအတည်ပြု Dialog တွင် ပရင့်ခလုတ်ကို အလိုအလျောက်ဖွင့်ထားမည်'
                          : 'Pre-selects thermal print inside the sale confirmation dialog',
                      value: prefs.autoPrintReceipts,
                      onChanged: prefsNotifier.setAutoPrintReceipts,
                      isMy: isMy,
                      enableHaptics: prefs.hapticsEnabled,
                    ),
                    _SettingsSwitchTile(
                      key: const ValueKey<String>('pos-bitmap-myanmar-switch'),
                      title: isMy
                          ? 'မြန်မာစာ ဘောင်ချာ Bitmap ပရင့် (GS v 0)'
                          : 'Myanmar Unicode Bitmap Mode (GS v 0)',
                      subtitle: isMy
                          ? 'မြန်မာစာလုံးများ ပရင်တာတိုင်းတွင် ကြည်လင်စွာထွက်စေရန်'
                          : 'Rasterizes Burmese text cleanly on 58mm/80mm printers',
                      value: _preferBitmapForMyanmar,
                      onChanged: (v) => setState(() => _preferBitmapForMyanmar = v),
                      isMy: isMy,
                      enableHaptics: prefs.hapticsEnabled,
                    ),
                    _SettingsSwitchTile(
                      key: const ValueKey<String>('pos-auto-drawer-switch'),
                      title: isMy
                          ? 'ငွေသားအရောင်းတွင် Cash Drawer အလိုအလျောက်ဖွင့်မည်'
                          : 'Auto-open Cash Drawer on Cash sales',
                      value: _autoOpenDrawer,
                      onChanged: (v) => setState(() => _autoOpenDrawer = v),
                      isMy: isMy,
                      enableHaptics: prefs.hapticsEnabled,
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Row(
                      children: <Widget>[
                        Expanded(
                          child: VelaButton(
                            key: const ValueKey<String>('pos-save-printer-button'),
                            label: isMy ? 'သိမ်းမည်' : 'Save',
                            icon: Icons.save_rounded,
                            variant: VelaButtonVariant.secondary,
                            size: VelaButtonSize.standard,
                            fullWidth: true,
                            isMyanmar: isMy,
                            onPressed: () async {
                              final config = _buildConfig();
                              await ref
                                  .read(posWorkspaceControllerProvider.notifier)
                                  .savePrinterConfig(config);
                              if (context.mounted) {
                                VelaToast.show(
                                  context,
                                  title: isMy
                                      ? 'ပရင်တာ ဆက်တင် သိမ်းဆည်းပြီး'
                                      : 'Printer settings saved',
                                  description: config.displayLabel,
                                  tone: VelaStatusTone.success,
                                  isMyanmar: isMy,
                                );
                              }
                            },
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: VelaButton(
                            key: const ValueKey<String>('pos-test-print-button'),
                            label: isMy ? 'စမ်းသပ်ပရင့်' : 'Test Print',
                            icon: Icons.print_rounded,
                            variant: VelaButtonVariant.primary,
                            size: VelaButtonSize.standard,
                            fullWidth: true,
                            isMyanmar: isMy,
                            onPressed: () async {
                              final config = _buildConfig();
                              if (config.connectionType == ThermalPrinterConnectionType.bluetooth) {
                                final permissionService = ref.read(velaPermissionServiceProvider);
                                final permResult = await requestPosBluetoothPrinterPermission(
                                  context,
                                  permissionService: permissionService,
                                  isMy: isMy,
                                );
                                if (!context.mounted) return;
                                if (!permResult.isGranted &&
                                    permResult.status != VelaPermissionStatus.unsupported) {
                                  return;
                                }
                              }
                              final notifier = ref.read(posWorkspaceControllerProvider.notifier);
                              await notifier.savePrinterConfig(config);
                              final result = await notifier.testPrint();
                              if (context.mounted) {
                                VelaToast.show(
                                  context,
                                  title: result.ok
                                      ? (isMy ? 'စမ်းသပ်ပရင့် အောင်မြင်သည်' : 'Test print sent')
                                      : (isMy ? 'စမ်းသပ်ပရင့် မအောင်မြင်ပါ' : 'Test print failed'),
                                  description: result.message,
                                  tone: result.ok ? VelaStatusTone.success : VelaStatusTone.warning,
                                  isMyanmar: isMy,
                                );
                              }
                            },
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
}

/// Dedicated full-page **Display, Input & Hardware Preferences** screen
/// (Theme, Language, Display Density, Haptics, Barcode Scan Beep, and
/// Hardware HID Barcode Gun toggle & test card).
class PosDisplayPreferencesScreen extends ConsumerWidget {
  const PosDisplayPreferencesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final prefs = ref.watch(posPreferencesProvider);
    final prefsNotifier = ref.read(posPreferencesProvider.notifier);
    final isMy = prefs.locale == AppLocaleCode.my;

    return Scaffold(
      key: const ValueKey<String>('pos-display-prefs-screen'),
      backgroundColor: colors.canvas,
      appBar: AppBar(
        title: Text(
          isMy ? 'အပြင်အဆင်နှင့် ဘာသာစကား' : 'Display & Preferences',
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
        ),
      ),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: EdgeInsets.zero,
          children: <Widget>[
            VelaResponsiveContainer(
              maxWidth: VelaConstants.maxDetailWidth,
              padding: EdgeInsets.all(responsive.pagePadding),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  VelaCard(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        Text(
                          isMy ? 'အရောင်အပြင်အဆင်' : 'Appearance',
                          style: AppTypography.label(colors.textSecondary, myanmar: isMy),
                        ),
                        const SizedBox(height: AppSpacing.xs + 2),
                        VelaSegmentedControl<AppThemePreference>(
                          key: const ValueKey<String>('pos-printer-theme-toggle'),
                          isMyanmar: isMy,
                          selectedValue: prefs.themeMode,
                          options: <VelaSegmentOption<AppThemePreference>>[
                            VelaSegmentOption<AppThemePreference>(
                              value: AppThemePreference.light,
                              label: isMy ? 'အလင်း' : 'Light',
                            ),
                            VelaSegmentOption<AppThemePreference>(
                              value: AppThemePreference.dark,
                              label: isMy ? 'အမှောင်' : 'Dark',
                            ),
                            VelaSegmentOption<AppThemePreference>(
                              value: AppThemePreference.system,
                              label: isMy ? 'စနစ်အတိုင်း' : 'System',
                            ),
                          ],
                          onChanged: prefsNotifier.setThemeMode,
                        ),
                        const SizedBox(height: AppSpacing.sm + 4),
                        Text(
                          isMy ? 'ဘာသာစကား' : 'Language',
                          style: AppTypography.label(colors.textSecondary, myanmar: isMy),
                        ),
                        const SizedBox(height: AppSpacing.xs + 2),
                        VelaSegmentedControl<AppLocaleCode>(
                          key: const ValueKey<String>('pos-printer-locale-toggle'),
                          isMyanmar: isMy,
                          selectedValue: prefs.locale,
                          options: const <VelaSegmentOption<AppLocaleCode>>[
                            VelaSegmentOption<AppLocaleCode>(
                              value: AppLocaleCode.en,
                              label: 'English',
                            ),
                            VelaSegmentOption<AppLocaleCode>(
                              value: AppLocaleCode.my,
                              label: 'မြန်မာ',
                            ),
                          ],
                          onChanged: prefsNotifier.setLocale,
                        ),
                        const SizedBox(height: AppSpacing.sm + 4),
                        Text(
                          isMy ? 'ဇယားနှင့် စာရင်းအကွာအဝေး' : 'Display Density',
                          style: AppTypography.label(colors.textSecondary, myanmar: isMy),
                        ),
                        const SizedBox(height: AppSpacing.xs + 2),
                        VelaSegmentedControl<bool>(
                          key: const ValueKey<String>('pos-settings-density-toggle'),
                          isMyanmar: isMy,
                          selectedValue: prefs.compactDensity,
                          options: <VelaSegmentOption<bool>>[
                            VelaSegmentOption<bool>(
                              key: const ValueKey<String>('pos-settings-density-comfortable'),
                              value: false,
                              icon: Icons.view_agenda_outlined,
                              label: isMy ? 'ပုံမှန်' : 'Comfortable',
                            ),
                            VelaSegmentOption<bool>(
                              key: const ValueKey<String>('pos-settings-density-compact'),
                              value: true,
                              icon: Icons.view_headline_rounded,
                              label: isMy ? 'ကျစ်လစ်' : 'Compact',
                            ),
                          ],
                          onChanged: prefsNotifier.setCompactDensity,
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        _SettingsSwitchTile(
                          key: const ValueKey<String>('pos-settings-haptics-switch'),
                          title: isMy ? 'ထိတွေ့တုန်ခါမှု (Haptics)' : 'Haptic Feedback',
                          subtitle: isMy
                              ? 'ခလုတ်နှိပ်ချိန်နှင့် အရောင်းပြီးချိန်တွင် တုန်ခါမှုပေးမည်'
                              : 'Subtle tactile vibration on taps, scans, and checkout',
                          value: prefs.hapticsEnabled,
                          onChanged: prefsNotifier.setHapticsEnabled,
                          isMy: isMy,
                          enableHaptics: prefs.hapticsEnabled,
                        ),
                        _SettingsSwitchTile(
                          key: const ValueKey<String>('pos-settings-scanbeep-switch'),
                          title: isMy ? 'Barcode စကင်န်ဖတ်အသံ' : 'Barcode Scan Beep',
                          subtitle: isMy
                              ? 'ဘားကုဒ်ဖတ်ပြီးချိန်တွင် အသံဖြင့် အချက်ပြမည်'
                              : 'Play audible beep confirmation after scanning a barcode',
                          value: prefs.scanBeepEnabled,
                          onChanged: prefsNotifier.setScanBeepEnabled,
                          isMy: isMy,
                          enableHaptics: prefs.hapticsEnabled,
                        ),
                        Divider(height: AppSpacing.md, color: colors.border),
                        _SettingsSwitchTile(
                          key: const ValueKey<String>('pos-settings-hid-scanner-switch'),
                          title: isMy
                              ? 'USB / Bluetooth ဘားကုဒ်စကင်နာ (HID)'
                              : 'Hardware Barcode Gun (USB / Bluetooth HID)',
                          subtitle: isMy
                              ? 'ကောင်တာနှင့် လက်ကျန်စစ် စာမျက်နှာများတွင် ဘားကုဒ်စကင်နာ အလိုအလျောက်ဖတ်မည်'
                              : 'Captures rapid USB/Bluetooth HID barcode bursts on POS & Stock tabs',
                          value: prefs.hardwareScannerEnabled,
                          onChanged: prefsNotifier.setHardwareScannerEnabled,
                          isMy: isMy,
                          enableHaptics: prefs.hapticsEnabled,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  PosHardwareScannerTestCard(
                    hardwareScannerEnabled: prefs.hardwareScannerEnabled,
                    isMyanmar: isMy,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Dedicated full-page **Offline Storage & Diagnostics** screen (Cached counts,
/// manual catalog refresh, safe cache clear, sanitized diagnostics & error logs,
/// debug server configuration, and read-only app version).
class PosSyncDataSettingsScreen extends ConsumerStatefulWidget {
  const PosSyncDataSettingsScreen({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  ConsumerState<PosSyncDataSettingsScreen> createState() => _PosSyncDataSettingsScreenState();
}

class _PosSyncDataSettingsScreenState extends ConsumerState<PosSyncDataSettingsScreen> {
  bool _isClearingCache = false;

  Future<void> _confirmClearLocalCache(bool isMy) async {
    if (_isClearingCache) return;
    final confirmed = await showVelaConfirmDialog(
      context: context,
      title: isMy ? 'စက်တွင်း Cache ရှင်းလင်းမည်လား?' : 'Clear Local Cache?',
      message: isMy
          ? 'ကုန်ပစ္စည်းနှင့် ဖောက်သည် cache ကို ရှင်းလင်းပြီး ပြန်လည်ဖတ်ရှုမည်။ မပို့ရသေးသော အော့ဖ်လိုင်းအရောင်းများနှင့် ဘောင်ချာမှတ်တမ်းများ မပျက်စီးပါ။'
          : 'Cached products, customers, and sync cursors will be cleared and refreshed. Unsynced offline sales and archived receipts are always preserved.',
      confirmLabel: isMy ? 'ရှင်းလင်းမည်' : 'Clear Cache',
      cancelLabel: isMy ? 'မလုပ်တော့ပါ' : 'Cancel',
      tone: VelaDialogTone.warning,
      icon: Icons.cleaning_services_outlined,
      isMyanmar: isMy,
    );
    if (!confirmed || !mounted) return;
    setState(() => _isClearingCache = true);
    try {
      await ref.read(posWorkspaceControllerProvider.notifier).clearLocalCatalogCache();
      if (!mounted) return;
      VelaToast.show(
        context,
        title: isMy ? 'Cache ရှင်းလင်းပြီးပါပြီ' : 'Local cache cleared',
        tone: VelaStatusTone.success,
        isMyanmar: isMy,
      );
    } finally {
      if (mounted) setState(() => _isClearingCache = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final prefs = ref.watch(posPreferencesProvider);
    final config = ref.watch(posAppConfigProvider);
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final isMy = prefs.locale == AppLocaleCode.my;
    final domainCode = (session?.domainCode.trim().isNotEmpty ?? false)
        ? session!.domainCode.trim()
        : config.defaultDomainCode;

    return Scaffold(
      key: const ValueKey<String>('pos-sync-data-screen'),
      backgroundColor: colors.canvas,
      appBar: AppBar(
        title: Text(
          isMy ? 'အော့ဖ်လိုင်း ဒေတာနှင့် စစ်ဆေးရန်' : 'Offline Storage & Diagnostics',
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
        ),
      ),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: EdgeInsets.zero,
          children: <Widget>[
            VelaResponsiveContainer(
              maxWidth: VelaConstants.maxDetailWidth,
              padding: EdgeInsets.all(responsive.pagePadding),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  VelaMetricStrip(
                    isMyanmar: isMy,
                    items: <VelaMetricItem>[
                      VelaMetricItem(
                        label: isMy ? 'ကုန်ပစ္စည်း' : 'Catalog',
                        value: '${workspace.catalog.length}',
                      ),
                      VelaMetricItem(
                        label: isMy ? 'ဖောက်သည်' : 'Customers',
                        value: '${workspace.customers.length}',
                      ),
                      VelaMetricItem(
                        label: isMy ? 'စင့်ခ်ရန်ကျန်' : 'Pending Outbox',
                        value: '${workspace.pendingOutboxCount}',
                        tone: workspace.pendingOutboxCount > 0
                            ? VelaStatusTone.warning
                            : VelaStatusTone.success,
                      ),
                      VelaMetricItem(
                        label: isMy ? 'ဘောင်ချာမှတ်တမ်း' : 'Receipts',
                        value: '${workspace.receiptArchive.length}',
                      ),
                    ],
                  ),
                  if (workspace.lastDeltaSyncedAtIso != null) ...<Widget>[
                    const SizedBox(height: AppSpacing.xs + 2),
                    Text(
                      isMy
                          ? 'နောက်ဆုံး Delta စင့်ခ်: ${DateFormatter.formatDateTime(workspace.lastDeltaSyncedAtIso!)}'
                          : 'Last delta sync cursor: ${DateFormatter.formatDateTime(workspace.lastDeltaSyncedAtIso!)}',
                      style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                    ),
                  ],
                  const SizedBox(height: AppSpacing.xs + 2),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Icon(Icons.verified_outlined, size: 16, color: colors.success),
                      const SizedBox(width: AppSpacing.xs),
                      Expanded(
                        child: Text(
                          isMy
                              ? 'ဆာဗာသို့ မပို့ရသေးသော အော့ဖ်လိုင်းအရောင်းများကို အမြဲထိန်းသိမ်းထားပါသည်။'
                              : 'Unsynced offline sales are always preserved.',
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  VelaCard(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        VelaButton(
                          key: const ValueKey<String>('pos-settings-sync-catalog-button'),
                          label: isMy ? 'ကုန်ပစ္စည်း ယခုစင့်ခ်လုပ်မည်' : 'Sync Catalog Now',
                          icon: Icons.sync_rounded,
                          variant: VelaButtonVariant.primary,
                          fullWidth: true,
                          isLoading: workspace.isSyncingCatalog,
                          isMyanmar: isMy,
                          onPressed: workspace.isSyncingCatalog
                              ? null
                              : () async {
                                  await ref
                                      .read(posWorkspaceControllerProvider.notifier)
                                      .syncCatalog();
                                  if (!context.mounted) return;
                                  final latest = ref.read(posWorkspaceControllerProvider);
                                  VelaToast.show(
                                    context,
                                    title: isMy ? 'ကုန်ပစ္စည်း စင့်ခ်ပြီးပါပြီ' : 'Catalog synced',
                                    description:
                                        '${latest.catalog.length} ${isMy ? 'မျိုး' : 'items'}',
                                    tone: VelaStatusTone.success,
                                    isMyanmar: isMy,
                                  );
                                },
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        VelaButton(
                          key: const ValueKey<String>('pos-settings-clear-cache-button'),
                          label: isMy ? 'စက်တွင်း Cache ရှင်းမည်' : 'Clear Local Cache',
                          icon: Icons.cleaning_services_outlined,
                          variant: VelaButtonVariant.secondary,
                          fullWidth: true,
                          isLoading: _isClearingCache,
                          isMyanmar: isMy,
                          onPressed: _isClearingCache
                              ? null
                              : () => unawaited(_confirmClearLocalCache(isMy)),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        VelaButton(
                          key: const ValueKey<String>('pos-settings-diagnostics-button'),
                          label: isMy
                              ? 'စစ်ဆေးချက်နှင့် အမှားမှတ်တမ်းများ'
                              : 'Diagnostics & Error Logs',
                          icon: Icons.bug_report_outlined,
                          variant: VelaButtonVariant.secondary,
                          fullWidth: true,
                          isMyanmar: isMy,
                          onPressed: () => unawaited(
                            showStaffDiagnosticsSheet(
                              context,
                              activeServerUrl: config.apiBaseUrl,
                              appVersion: config.appVersion,
                              domainCode: domainCode,
                              isReleaseMode: widget.isReleaseMode,
                              isMy: isMy,
                            ),
                          ),
                        ),
                        if (!widget.isReleaseMode) ...<Widget>[
                          const SizedBox(height: AppSpacing.sm),
                          VelaButton(
                            key: const ValueKey<String>('pos-settings-dev-server-button'),
                            label: 'Dev Server: ${config.apiBaseUrl}',
                            icon: Icons.dns_outlined,
                            variant: VelaButtonVariant.tonal,
                            fullWidth: true,
                            onPressed: () => showPosDevServerSheet(context),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  VelaCard(
                    key: const ValueKey<String>('pos-settings-app-version-row'),
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.md,
                      vertical: AppSpacing.sm + 4,
                    ),
                    child: Row(
                      children: <Widget>[
                        ExcludeSemantics(
                          child: Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: colors.surfaceSubtle,
                              shape: BoxShape.circle,
                            ),
                            alignment: Alignment.center,
                            child: Icon(
                              Icons.info_outline_rounded,
                              size: 19,
                              color: colors.textMuted,
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                isMy ? 'အက်ပ်ဗားရှင်း' : 'App Version',
                                style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                              ),
                              Text(
                                'Vela POS v${config.appVersion}${domainCode.isNotEmpty ? ' · $domainCode' : ''}',
                                style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SettingsSwitchTile extends StatelessWidget {
  const _SettingsSwitchTile({
    super.key,
    required this.title,
    this.subtitle,
    required this.value,
    required this.onChanged,
    required this.isMy,
    required this.enableHaptics,
  });

  final String title;
  final String? subtitle;
  final bool value;
  final ValueChanged<bool> onChanged;
  final bool isMy;
  final bool enableHaptics;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return InkWell(
      borderRadius: BorderRadius.circular(AppRadius.sm),
      onTap: () => onChanged(!value),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs + 2),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(title, style: AppTypography.body(colors.textPrimary, myanmar: isMy)),
                    if (subtitle != null && subtitle!.isNotEmpty) ...<Widget>[
                      const SizedBox(height: 2),
                      Text(
                        subtitle!,
                        style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              VelaSwitch(
                value: value,
                onChanged: onChanged,
                semanticLabel: title,
                enableHaptics: enableHaptics,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
