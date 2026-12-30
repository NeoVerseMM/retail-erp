import 'dart:async';

import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../../../core/preferences/pos_preferences_controller.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../data/remote_staff_profile_repository.dart';
import '../domain/staff_profile_models.dart';
import '../domain/staff_profile_repository.dart';

/// Opens the opaque Material 3 **Vela POS Staff Profile & Settings Hub** bottom sheet.
///
/// All callbacks are optional so host shells can wire counter operations, cache
/// controls, refresh-token lookup, and sign-out cleanly without tight coupling.
/// Note: navigation callbacks ([onOpenDevServer], [onOpenShift], [onOpenPinSwitch],
/// [onSignOut]) are invoked directly without automatically popping this sheet, so
/// callers decide whether to pop first or present a stacked modal.
Future<void> showStaffProfileSettingsSheet({
  required BuildContext context,
  required StaffSession session,
  VoidCallback? onOpenDevServer,
  VoidCallback? onOpenShift,
  VoidCallback? onOpenPinSwitch,
  VoidCallback? onSignOut,
  VoidCallback? onForceSignOut,
  Future<void> Function()? onClearLocalCache,
  Future<void> Function()? onForceResync,
  void Function(StaffProfile updated)? onProfileUpdated,
  Future<String?> Function()? readCurrentRefreshToken,
  int cachedCatalogCount = 0,
  int cachedCustomerCount = 0,
  int pendingOutboxCount = 0,
  String? activeBranchName,
  String activeServerUrl = '',
  String appVersion = '1.0.0+1',
  bool isReleaseMode = kReleaseMode,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: context.appColors.canvas,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => SizedBox(
      height: MediaQuery.sizeOf(sheetCtx).height * 0.92,
      child: StaffProfileSettingsSheet(
        session: session,
        onOpenDevServer: onOpenDevServer,
        onOpenShift: onOpenShift,
        onOpenPinSwitch: onOpenPinSwitch,
        onSignOut: onSignOut,
        onForceSignOut: onForceSignOut,
        onClearLocalCache: onClearLocalCache,
        onForceResync: onForceResync,
        onProfileUpdated: onProfileUpdated,
        readCurrentRefreshToken: readCurrentRefreshToken,
        cachedCatalogCount: cachedCatalogCount,
        cachedCustomerCount: cachedCustomerCount,
        pendingOutboxCount: pendingOutboxCount,
        activeBranchName: activeBranchName,
        activeServerUrl: activeServerUrl,
        appVersion: appVersion,
        isReleaseMode: isReleaseMode,
      ),
    ),
  );
}

/// Opaque Material 3 Staff Profile & Settings Hub widget backed by
/// `/api/v1/users/me/*` and [posPreferencesProvider].
class StaffProfileSettingsSheet extends ConsumerStatefulWidget {
  const StaffProfileSettingsSheet({
    super.key,
    required this.session,
    this.onOpenDevServer,
    this.onOpenShift,
    this.onOpenPinSwitch,
    this.onSignOut,
    this.onForceSignOut,
    this.onClearLocalCache,
    this.onForceResync,
    this.onProfileUpdated,
    this.readCurrentRefreshToken,
    this.cachedCatalogCount = 0,
    this.cachedCustomerCount = 0,
    this.pendingOutboxCount = 0,
    this.activeBranchName,
    this.activeServerUrl = '',
    this.appVersion = '1.0.0+1',
    this.isReleaseMode = kReleaseMode,
    this.fullPage = false,
  });

  final StaffSession session;
  final VoidCallback? onOpenDevServer;
  final VoidCallback? onOpenShift;
  final VoidCallback? onOpenPinSwitch;
  final VoidCallback? onSignOut;
  final VoidCallback? onForceSignOut;
  final Future<void> Function()? onClearLocalCache;
  final Future<void> Function()? onForceResync;
  final void Function(StaffProfile updated)? onProfileUpdated;
  final Future<String?> Function()? readCurrentRefreshToken;
  final int cachedCatalogCount;
  final int cachedCustomerCount;
  final int pendingOutboxCount;
  final String? activeBranchName;
  final String activeServerUrl;
  final String appVersion;
  final bool isReleaseMode;
  final bool fullPage;

  @override
  ConsumerState<StaffProfileSettingsSheet> createState() => _StaffProfileSettingsSheetState();
}

class _StaffProfileSettingsSheetState extends ConsumerState<StaffProfileSettingsSheet> {
  final TextEditingController _fullNameController = TextEditingController();
  final TextEditingController _phoneController = TextEditingController();

  StaffProfile? _profile;
  StaffMfaStatus? _mfaStatus;
  bool _isLoadingRemote = true;
  String? _remoteLoadError;

  bool _isEditingProfile = false;
  bool _isSavingProfile = false;
  String? _editProfileError;

  bool _isResyncing = false;
  bool _isClearingCache = false;

  String? _bannerMessage;
  bool _bannerIsError = false;

  String get _effectiveFullName {
    final live = _profile?.fullName.trim();
    if (live != null && live.isNotEmpty) return live;
    return widget.session.fullName.trim();
  }

  String get _effectiveEmail {
    final live = _profile?.email.trim();
    if (live != null && live.isNotEmpty) return live;
    return widget.session.email.trim();
  }

  String? get _effectivePhone {
    final live = _profile?.phone?.trim();
    if (live != null && live.isNotEmpty) return live;
    return null;
  }

  @override
  void initState() {
    super.initState();
    _fullNameController.text = widget.session.fullName;
    Future<void>.microtask(_loadRemoteData);
  }

  @override
  void dispose() {
    _fullNameController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _loadRemoteData() async {
    if (!mounted) return;
    setState(() {
      _isLoadingRemote = true;
      _remoteLoadError = null;
    });

    final repo = ref.read(staffProfileRepositoryProvider);
    StaffProfile? loadedProfile = _profile;
    StaffMfaStatus? loadedMfa = _mfaStatus;
    String? loadError;

    try {
      loadedProfile = await repo.getProfile();
    } on PosApiException catch (err) {
      loadError = err.message;
    } catch (_) {
      loadError = 'Unable to load latest staff profile.';
    }

    try {
      loadedMfa = await repo.getMfaStatus();
    } on PosApiException catch (err) {
      loadError ??= err.message;
    } catch (_) {
      loadError ??= 'Unable to load two-factor authentication status.';
    }

    if (!mounted) return;
    setState(() {
      _profile = loadedProfile;
      _mfaStatus = loadedMfa;
      _isLoadingRemote = false;
      _remoteLoadError = loadError;
      if (!_isEditingProfile && loadedProfile != null) {
        _fullNameController.text = loadedProfile.fullName;
        _phoneController.text = loadedProfile.phone ?? '';
      }
    });
  }

  void _showBanner(String message, {bool isError = false}) {
    if (!mounted) return;
    setState(() {
      _bannerMessage = message;
      _bannerIsError = isError;
    });
  }

  void _toggleEditProfile() {
    setState(() {
      _isEditingProfile = !_isEditingProfile;
      _editProfileError = null;
      if (_isEditingProfile) {
        _fullNameController.text = _effectiveFullName;
        _phoneController.text = _effectivePhone ?? '';
      }
    });
  }

  Future<void> _saveProfile(bool isMy) async {
    final trimmedName = _fullNameController.text.trim();
    final normalizedPhone = StaffProfileValidation.normalizePhone(_phoneController.text);

    if (!StaffProfileValidation.isValidFullName(trimmedName)) {
      setState(() {
        _editProfileError = isMy
            ? 'အမည်အပြည့်အစုံ ထည့်သွင်းပါ (စာလုံး ၁–၁၆၀)။'
            : 'Full name is required (1 to 160 characters).';
      });
      return;
    }
    if (!StaffProfileValidation.isValidPhone(normalizedPhone)) {
      setState(() {
        _editProfileError = isMy
            ? 'ဖုန်းနံပါတ်သည် စာလုံး ၃၂ လုံးထက် မပိုရပါ။'
            : 'Phone number must be 32 characters or fewer.';
      });
      return;
    }

    setState(() {
      _isSavingProfile = true;
      _editProfileError = null;
    });

    try {
      final updated = await ref
          .read(staffProfileRepositoryProvider)
          .updateProfile(
            UpdateStaffProfileRequest(
              fullName: trimmedName,
              phone: normalizedPhone.isEmpty ? null : normalizedPhone,
              clearPhone: normalizedPhone.isEmpty,
            ),
          );
      if (!mounted) return;
      unawaited(HapticFeedback.lightImpact());
      setState(() {
        _profile = updated;
        _isSavingProfile = false;
        _isEditingProfile = false;
        _editProfileError = null;
        _fullNameController.text = updated.fullName;
        _phoneController.text = updated.phone ?? '';
      });
      widget.onProfileUpdated?.call(updated);
      _showBanner(isMy ? 'ဝန်ထမ်းပရိုဖိုင် သိမ်းဆည်းပြီးပါပြီ။' : 'Profile updated successfully.');
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isSavingProfile = false;
        _editProfileError = _friendlyApiError(err, isMy);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isSavingProfile = false;
        _editProfileError = isMy
            ? 'ပရိုဖိုင် သိမ်းဆည်းမှု မအောင်မြင်ပါ။'
            : 'Failed to save profile. Please try again.';
      });
    }
  }

  Future<void> _openChangePasswordDialog(bool isMy) async {
    final result = await showDialog<ChangePasswordResult>(
      context: context,
      builder: (dialogCtx) => _ChangePasswordDialog(
        repository: ref.read(staffProfileRepositoryProvider),
        readCurrentRefreshToken: widget.readCurrentRefreshToken,
        isMy: isMy,
      ),
    );
    if (result == null || !mounted) return;
    final count = result.revokedOtherSessionsCount;
    final msg = isMy
        ? (count > 0
              ? 'စကားဝှက် ပြောင်းလဲပြီးပါပြီ။ အခြားစက် $count ခုမှ အကောင့်ထွက်လိုက်ပါပြီ။'
              : 'စကားဝှက် အောင်မြင်စွာ ပြောင်းလဲပြီးပါပြီ။')
        : (count > 0
              ? 'Password updated. Revoked $count other active ${count == 1 ? 'session' : 'sessions'}.'
              : 'Password updated successfully.');
    _showBanner(msg);
  }

  Future<void> _openSetPosPinDialog(bool isMy) async {
    final result = await showDialog<PosPinStatusResult>(
      context: context,
      builder: (dialogCtx) =>
          _SetPosPinDialog(repository: ref.read(staffProfileRepositoryProvider), isMy: isMy),
    );
    if (result == null || !mounted) return;
    _showBanner(
      isMy ? 'ကောင်တာ POS PIN သတ်မှတ်ပြီးပါပြီ။' : 'Counter POS PIN updated successfully.',
    );
  }

  Future<void> _handleMfaTap(bool isMy) async {
    final status = _mfaStatus;
    if (status == null) {
      await _loadRemoteData();
      return;
    }

    if (!status.enabled) {
      final enabledResult = await showDialog<MfaToggleResult>(
        context: context,
        builder: (dialogCtx) =>
            _EnrollMfaDialog(repository: ref.read(staffProfileRepositoryProvider), isMy: isMy),
      );
      if (enabledResult != null && enabledResult.enabled && mounted) {
        setState(() {
          _mfaStatus = StaffMfaStatus(enabled: true, required: status.required);
        });
        _showBanner(
          isMy
              ? 'Two-Factor Authentication (2FA) ဖွင့်ပြီးပါပြီ။'
              : 'Two-factor authentication (2FA) enabled.',
        );
      }
      return;
    }

    if (status.required) {
      _showBanner(
        isMy
            ? 'သင့်အကောင့်ရာထူးအတွက် 2FA မဖြစ်မနေ ဖွင့်ထားရန် လိုအပ်ပါသည်။'
            : 'Two-factor authentication is required for your role and cannot be disabled.',
      );
      return;
    }

    final disabledResult = await showDialog<MfaToggleResult>(
      context: context,
      builder: (dialogCtx) =>
          _DisableMfaDialog(repository: ref.read(staffProfileRepositoryProvider), isMy: isMy),
    );
    if (disabledResult != null && !disabledResult.enabled && mounted) {
      setState(() {
        _mfaStatus = StaffMfaStatus(enabled: false, required: status.required);
      });
      _showBanner(
        isMy
            ? 'Two-Factor Authentication (2FA) ပိတ်လိုက်ပါပြီ။'
            : 'Two-factor authentication (2FA) disabled.',
      );
    }
  }

  Future<void> _openRevokeAllSessionsDialog(bool isMy) async {
    final result = await showDialog<RevokeAllSessionsResult>(
      context: context,
      builder: (dialogCtx) => _RevokeAllSessionsDialog(
        repository: ref.read(staffProfileRepositoryProvider),
        isMy: isMy,
      ),
    );
    if (result == null || !mounted) return;
    final count = result.revokedSessionsCount;
    _showBanner(
      isMy
          ? 'စက်အားလုံး ($count) မှ အကောင့်ထွက်လိုက်ပါပြီ။'
          : 'Signed out all devices ($count ${count == 1 ? 'session' : 'sessions'} revoked).',
    );
    // Server-side revocation already succeeded — unconditionally wipe local tokens & cache.
    (widget.onForceSignOut ?? widget.onSignOut)?.call();
  }

  Future<void> _handleForceResync(bool isMy) async {
    final callback = widget.onForceResync;
    if (callback == null || _isResyncing) return;
    setState(() => _isResyncing = true);
    try {
      await callback();
      if (!mounted) return;
      _showBanner(
        isMy ? 'ဒေတာအားလုံး ပြန်လည်ချိတ်ဆက်ပြီးပါပြီ။' : 'Full catalog & customer resync complete.',
      );
    } on PosApiException catch (err) {
      if (!mounted) return;
      _showBanner(_friendlyApiError(err, isMy), isError: true);
    } catch (_) {
      if (!mounted) return;
      _showBanner(
        isMy ? 'ပြန်လည်ချိတ်ဆက်မှု မအောင်မြင်ပါ။' : 'Unable to complete resync. Please try again.',
        isError: true,
      );
    } finally {
      if (mounted) {
        setState(() => _isResyncing = false);
      }
    }
  }

  Future<void> _handleClearLocalCache(bool isMy) async {
    final callback = widget.onClearLocalCache;
    if (callback == null || _isClearingCache) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) {
        final colors = dialogCtx.appColors;
        return AlertDialog(
          title: Text(
            isMy ? 'စက်တွင်း Cache ရှင်းလင်းမလား?' : 'Clear Local Cache?',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          content: Text(
            isMy
                ? 'သိမ်းဆည်းထားသော ကုန်ပစ္စည်းနှင့် ဖောက်သည်စာရင်း cache ကို ရှင်းလင်းပြီး ပြန်လည်ရယူပါမည်။ ဆာဗာသို့ မပို့ရသေးသော အော့ဖ်လိုင်းအရောင်းများကို အမြဲထိန်းသိမ်းထားပါသည်။'
                : 'Cached products and customers on this device will be cleared. Unsynced offline sales are always preserved.',
            style: AppTypography.body(colors.textSecondary, myanmar: isMy),
          ),
          actions: <Widget>[
            TextButton(
              key: const ValueKey<String>('clear-cache-cancel-button'),
              style: TextButton.styleFrom(
                minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
              ),
              onPressed: () => Navigator.of(dialogCtx).pop(false),
              child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
            ),
            FilledButton(
              key: const ValueKey<String>('clear-cache-confirm-button'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                backgroundColor: colors.primary,
                foregroundColor: colors.onPrimary,
                shape: AppRadius.pillShape,
              ),
              onPressed: () => Navigator.of(dialogCtx).pop(true),
              child: Text(isMy ? 'ရှင်းလင်းမည်' : 'Clear Cache'),
            ),
          ],
        );
      },
    );

    if (confirmed != true || !mounted) return;

    setState(() => _isClearingCache = true);
    try {
      await callback();
      if (!mounted) return;
      _showBanner(
        isMy
            ? 'စက်တွင်း Cache ရှင်းလင်းပြီးပါပြီ။ အော့ဖ်လိုင်းအရောင်းများကို ထိန်းသိမ်းထားပါသည်။'
            : 'Local cache cleared. Unsynced offline sales are preserved.',
      );
    } on PosApiException catch (err) {
      if (!mounted) return;
      _showBanner(_friendlyApiError(err, isMy), isError: true);
    } catch (_) {
      if (!mounted) return;
      _showBanner(
        isMy ? 'Cache ရှင်းလင်းမှု မအောင်မြင်ပါ။' : 'Failed to clear local cache.',
        isError: true,
      );
    } finally {
      if (mounted) {
        setState(() => _isClearingCache = false);
      }
    }
  }

  Future<void> _openDiagnosticsSheet(bool isMy) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.appColors.canvas,
      sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
      builder: (sheetCtx) => SizedBox(
        height: MediaQuery.sizeOf(sheetCtx).height * 0.88,
        child: _StaffDiagnosticsSheet(
          activeServerUrl: widget.activeServerUrl,
          appVersion: widget.appVersion,
          domainCode: widget.session.domainCode,
          isReleaseMode: widget.isReleaseMode,
          isMy: isMy,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final initials = _extractMonogramInitials(_effectiveFullName);

    final refreshAction = IconButton(
      key: const ValueKey<String>('staff-profile-refresh-button'),
      tooltip: isMy ? 'ပြန်လည်စစ်ဆေးရန်' : 'Refresh profile',
      constraints: const BoxConstraints(
        minWidth: AppTouchTarget.minSize,
        minHeight: AppTouchTarget.minSize,
      ),
      onPressed: _isLoadingRemote ? null : _loadRemoteData,
      icon: _isLoadingRemote
          ? SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2, color: colors.accent),
            )
          : const Icon(Icons.refresh_rounded),
    );

    final bodyContent = Column(
      children: <Widget>[
        if (!widget.fullPage)
          // Top drag handle & pinned sheet header
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.sm,
              AppSpacing.sm,
              AppSpacing.xs,
            ),
            child: Column(
              children: <Widget>[
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: highContrast ? colors.controlBorder : colors.border,
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
                Row(
                  children: <Widget>[
                    Expanded(
                      child: Semantics(
                        header: true,
                        child: Text(
                          isMy ? 'အကောင့်နှင့် ဆက်တင်များ' : 'Account & Settings',
                          style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                        ),
                      ),
                    ),
                    refreshAction,
                    IconButton(
                      key: const ValueKey<String>('staff-profile-close-button'),
                      tooltip: isMy ? 'ပိတ်ရန်' : 'Close',
                      constraints: const BoxConstraints(
                        minWidth: AppTouchTarget.minSize,
                        minHeight: AppTouchTarget.minSize,
                      ),
                      onPressed: () => Navigator.of(context).maybePop(),
                      icon: const Icon(Icons.close_rounded),
                    ),
                  ],
                ),
              ],
            ),
          ),
        if (_bannerMessage != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.xs,
              AppSpacing.lg,
              AppSpacing.xs,
            ),
            child: Align(
              alignment: Alignment.topCenter,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 680),
                child: _InlineStatusBanner(
                  key: const ValueKey<String>('staff-profile-status-banner'),
                  message: _bannerMessage!,
                  isError: _bannerIsError,
                  isMy: isMy,
                  onDismiss: () => setState(() => _bannerMessage = null),
                ),
              ),
            ),
          ),
        if (_remoteLoadError != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.xs,
              AppSpacing.lg,
              AppSpacing.xs,
            ),
            child: Align(
              alignment: Alignment.topCenter,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 680),
                child: _InlineStatusBanner(
                  key: const ValueKey<String>('staff-profile-load-error-banner'),
                  message: _remoteLoadError!,
                  isError: true,
                  isMy: isMy,
                  actionLabel: isMy ? 'ပြန်စမ်း' : 'Retry',
                  onAction: _loadRemoteData,
                ),
              ),
            ),
          ),
        Expanded(
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 680),
              child: ListView(
                key: const ValueKey<String>('staff-profile-scroll-list'),
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  AppSpacing.sm,
                  AppSpacing.lg,
                  AppSpacing.xxl,
                ),
                children: <Widget>[
                  // 1. Profile Header & Edit Profile Card
                  _buildProfileHeaderCard(context, isMy: isMy, initials: initials),

                  // Optional Counter Shortcuts when provided by host shell
                  if (widget.onOpenShift != null || widget.onOpenPinSwitch != null) ...<Widget>[
                    const SizedBox(height: AppSpacing.lg),
                    _SectionHeader(
                      title: isMy ? 'ကောင်တာ လုပ်ငန်းများ' : 'Counter Operations',
                      isMy: isMy,
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    _GroupedSurfaceCard(
                      children: <Widget>[
                        if (widget.onOpenShift != null)
                          _SettingsActionRow(
                            key: const ValueKey<String>('profile-open-shift-tile'),
                            icon: Icons.point_of_sale_rounded,
                            iconBg: colors.accentSoft,
                            iconColor: colors.accent,
                            title: isMy ? 'ကောင်တာအဆိုင်း စီမံရန်' : 'Cashier Shift',
                            subtitle: isMy
                                ? 'ငွေသေတ္တာဖွင့်ခြင်း၊ ငွေထည့်/ထုတ်နှင့် အဆိုင်းပိတ်ခြင်း'
                                : 'Open drawer, cash movements & shift close',
                            isMy: isMy,
                            onTap: widget.onOpenShift!,
                          ),
                        if (widget.onOpenPinSwitch != null)
                          _SettingsActionRow(
                            key: const ValueKey<String>('profile-open-pin-switch-tile'),
                            icon: Icons.dialpad_rounded,
                            iconBg: colors.accentSoft,
                            iconColor: colors.accent,
                            title: isMy ? 'ဝန်ထမ်း PIN အမြန်ပြောင်းရန်' : 'Quick Staff PIN Switch',
                            subtitle: isMy
                                ? 'ကောင်တာစက်ပေါ်တွင် ဝန်ထမ်းအမြန်ပြောင်းလဲရန်'
                                : 'Switch active cashier at the counter terminal',
                            isMy: isMy,
                            onTap: widget.onOpenPinSwitch!,
                          ),
                      ],
                    ),
                  ],

                  // 2. Preferences Section (Server-Synced)
                  const SizedBox(height: AppSpacing.lg),
                  _SectionHeader(
                    title: isMy ? 'အပြင်အဆင်နှင့် ဘာသာစကား' : 'Preferences',
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        if (prefs.isSyncing) ...<Widget>[
                          SizedBox(
                            width: 12,
                            height: 12,
                            child: CircularProgressIndicator(strokeWidth: 2, color: colors.accent),
                          ),
                          const SizedBox(width: 5),
                          Text(
                            isMy ? 'စင့်ခ်လုပ်နေသည်...' : 'Syncing...',
                            style: AppTypography.caption(colors.accent, myanmar: isMy),
                          ),
                        ] else if (prefs.hasPendingServerSync) ...<Widget>[
                          Icon(Icons.cloud_upload_outlined, size: 15, color: colors.warning),
                          const SizedBox(width: 4),
                          Text(
                            isMy ? 'အွန်လိုင်းရောက်မှ စင့်ခ်မည်' : 'Pending sync',
                            style: AppTypography.caption(colors.warning, myanmar: isMy),
                          ),
                        ] else ...<Widget>[
                          Icon(Icons.cloud_done_outlined, size: 15, color: colors.textMuted),
                          const SizedBox(width: 4),
                          Text(
                            isMy ? 'စက်အားလုံးနှင့် ချိတ်ဆက်ထားသည်' : 'Synced with server',
                            style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                          ),
                        ],
                      ],
                    ),
                    isMy: isMy,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  _buildPreferencesCard(context, prefs: prefs, isMy: isMy),

                  // 3. Security & Counter Access Section
                  const SizedBox(height: AppSpacing.lg),
                  _SectionHeader(
                    title: isMy ? 'လုံခြုံရေးနှင့် ကောင်တာဝင်ခွင့်' : 'Security & Counter Access',
                    isMy: isMy,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  _buildSecurityCard(context, isMy: isMy),

                  // 4. Offline Storage, Diagnostics & About Section
                  const SizedBox(height: AppSpacing.lg),
                  _SectionHeader(
                    title: isMy
                        ? 'အော့ဖ်လိုင်း ဒေတာနှင့် စစ်ဆေးရန်'
                        : 'Offline Storage & Diagnostics',
                    isMy: isMy,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  _buildOfflineAndDiagnosticsCard(context, isMy: isMy),

                  // 5. Sign Out CTA
                  if (widget.onSignOut != null) ...<Widget>[
                    const SizedBox(height: AppSpacing.lg),
                    SizedBox(
                      height: 52,
                      child: FilledButton.tonalIcon(
                        key: const ValueKey<String>('profile-sign-out-button'),
                        onPressed: widget.onSignOut,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                          backgroundColor: colors.dangerSoft,
                          foregroundColor: colors.danger,
                          shape: AppRadius.pillShape,
                          side: highContrast
                              ? BorderSide(color: colors.dangerBorder, width: 1)
                              : BorderSide.none,
                        ),
                        icon: const Icon(Icons.logout_rounded),
                        label: Text(
                          isMy ? 'အကောင့်ထွက်မည်' : 'Sign Out',
                          style: AppTypography.buttonLabel(colors.danger, myanmar: isMy),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ],
    );

    if (widget.fullPage) {
      return Scaffold(
        key: const ValueKey<String>('pos-profile-settings-screen'),
        backgroundColor: colors.canvas,
        appBar: AppBar(
          title: Text(
            isMy ? 'အကောင့်နှင့် ဆက်တင်များ' : 'Account & Settings',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          actions: <Widget>[refreshAction],
        ),
        body: SafeArea(top: false, child: bodyContent),
      );
    }

    return Material(
      color: colors.canvas,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.only(bottom: bottomInset),
          child: bodyContent,
        ),
      ),
    );
  }

  Widget _buildProfileHeaderCard(
    BuildContext context, {
    required bool isMy,
    required String initials,
  }) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final branchLabel = widget.activeBranchName?.trim();

    return _SurfaceCardContainer(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              ExcludeSemantics(
                child: Container(
                  width: 54,
                  height: 54,
                  decoration: BoxDecoration(
                    color: colors.accentSoft,
                    shape: BoxShape.circle,
                    border: highContrast
                        ? Border.all(color: colors.accent, width: 1.5)
                        : Border.all(color: colors.accentSoftBorder, width: 1),
                  ),
                  alignment: Alignment.center,
                  child: initials.isNotEmpty
                      ? Text(initials, style: AppTypography.sectionTitle(colors.accent))
                      : Icon(Icons.person_rounded, size: 26, color: colors.accent),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      _effectiveFullName,
                      key: const ValueKey<String>('profile-header-fullname'),
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _effectiveEmail,
                      key: const ValueKey<String>('profile-header-email'),
                      style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: <Widget>[
                        Icon(Icons.phone_outlined, size: 14, color: colors.textMuted),
                        const SizedBox(width: 4),
                        Expanded(
                          child: Text(
                            _effectivePhone ??
                                (isMy ? 'ဖုန်းနံပါတ် မထည့်ရသေးပါ' : 'No phone number added'),
                            key: const ValueKey<String>('profile-header-phone'),
                            style: AppTypography.caption(
                              _effectivePhone != null ? colors.textSecondary : colors.textMuted,
                              myanmar: isMy,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.xs,
            children: <Widget>[
              _MetaChip(
                icon: Icons.storefront_outlined,
                label: '${widget.session.shopName} (${widget.session.domainCode})',
                bg: colors.surfaceSubtle,
                fg: colors.textPrimary,
                isMy: isMy,
              ),
              if (branchLabel != null && branchLabel.isNotEmpty)
                _MetaChip(
                  icon: Icons.location_on_outlined,
                  label: branchLabel,
                  bg: colors.accentSoft,
                  fg: colors.accent,
                  isMy: isMy,
                ),
              _MetaChip(
                icon: Icons.percent_rounded,
                label: isMy
                    ? 'အများဆုံး လျှော့ဈေး ${widget.session.maxDiscountPercent}%'
                    : 'Max Discount ${widget.session.maxDiscountPercent}%',
                bg: colors.warningSoft,
                fg: colors.warning,
                isMy: isMy,
                tabular: true,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          SizedBox(
            height: AppTouchTarget.minSize,
            child: OutlinedButton.icon(
              key: const ValueKey<String>('profile-edit-toggle-button'),
              onPressed: _isSavingProfile ? null : _toggleEditProfile,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                shape: AppRadius.pillShape,
                side: BorderSide(color: highContrast ? colors.controlBorder : colors.border),
              ),
              icon: Icon(
                _isEditingProfile ? Icons.expand_less_rounded : Icons.edit_outlined,
                size: 18,
              ),
              label: Text(
                _isEditingProfile
                    ? (isMy ? 'ပြင်ဆင်မှု ပိတ်မည်' : 'Close Editor')
                    : (isMy ? 'ပရိုဖိုင် ပြင်ဆင်ရန်' : 'Edit Profile'),
                style: AppTypography.buttonLabel(colors.textPrimary, myanmar: isMy),
              ),
            ),
          ),
          AnimatedSize(
            duration: AppMotion.duration(context, AppMotion.normal),
            curve: AppMotion.curve(context),
            alignment: Alignment.topCenter,
            child: _isEditingProfile
                ? Padding(
                    padding: const EdgeInsets.only(top: AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        Divider(color: highContrast ? colors.controlBorder : colors.border),
                        const SizedBox(height: AppSpacing.md),
                        if (_editProfileError != null) ...<Widget>[
                          _InlineStatusBanner(
                            key: const ValueKey<String>('profile-edit-error-banner'),
                            message: _editProfileError!,
                            isError: true,
                            isMy: isMy,
                          ),
                          const SizedBox(height: AppSpacing.md),
                        ],
                        TextField(
                          key: const ValueKey<String>('profile-edit-fullname-input'),
                          controller: _fullNameController,
                          enabled: !_isSavingProfile,
                          textInputAction: TextInputAction.next,
                          decoration: InputDecoration(
                            labelText: isMy ? 'အမည်အပြည့်အစုံ' : 'Full Name',
                            prefixIcon: const Icon(Icons.badge_outlined),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        TextField(
                          key: const ValueKey<String>('profile-edit-phone-input'),
                          controller: _phoneController,
                          enabled: !_isSavingProfile,
                          keyboardType: TextInputType.phone,
                          textInputAction: TextInputAction.done,
                          onSubmitted: (_) => _saveProfile(isMy),
                          decoration: InputDecoration(
                            labelText: isMy
                                ? 'ဖုန်းနံပါတ် (ချန်လှပ်နိုင်)'
                                : 'Phone Number (optional)',
                            hintText: isMy ? 'ဥပမာ - 09250001001' : 'e.g. 09250001001',
                            helperText: isMy
                                ? 'မြန်မာဂဏန်း (၀-၉) ကို အလိုအလျောက် ပြောင်းလဲပေးသည်'
                                : 'Myanmar digits (၀–၉) are normalized automatically',
                            prefixIcon: const Icon(Icons.phone_outlined),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: OutlinedButton(
                                key: const ValueKey<String>('profile-edit-cancel-button'),
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                                  shape: AppRadius.pillShape,
                                ),
                                onPressed: _isSavingProfile ? null : _toggleEditProfile,
                                child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
                              ),
                            ),
                            const SizedBox(width: AppSpacing.sm),
                            Expanded(
                              child: FilledButton(
                                key: const ValueKey<String>('profile-edit-save-button'),
                                style: FilledButton.styleFrom(
                                  minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                                  backgroundColor: colors.primary,
                                  foregroundColor: colors.onPrimary,
                                  shape: AppRadius.pillShape,
                                ),
                                onPressed: _isSavingProfile ? null : () => _saveProfile(isMy),
                                child: _isSavingProfile
                                    ? SizedBox(
                                        width: 18,
                                        height: 18,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                          color: colors.onPrimary,
                                        ),
                                      )
                                    : Text(isMy ? 'သိမ်းမည်' : 'Save Changes'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  )
                : const SizedBox.shrink(),
          ),
        ],
      ),
    );
  }

  Widget _buildPreferencesCard(
    BuildContext context, {
    required PosPreferencesState prefs,
    required bool isMy,
  }) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final prefsNotifier = ref.read(posPreferencesProvider.notifier);

    return _SurfaceCardContainer(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (prefs.errorMessage != null && prefs.errorMessage!.isNotEmpty) ...<Widget>[
            _InlineStatusBanner(
              message: prefs.errorMessage!,
              isError: true,
              isMy: isMy,
              onDismiss: prefsNotifier.clearError,
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          Text(
            isMy ? 'အရောင်အပြင်အဆင်' : 'Appearance',
            style: AppTypography.label(colors.textSecondary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              _AccessibleChoiceChip(
                key: const ValueKey<String>('profile-pref-theme-light'),
                label: isMy ? 'အလင်း' : 'Light',
                icon: Icons.light_mode_outlined,
                selected: prefs.themeMode == AppThemePreference.light,
                onSelected: () => prefsNotifier.setThemeMode(AppThemePreference.light),
              ),
              _AccessibleChoiceChip(
                key: const ValueKey<String>('profile-pref-theme-dark'),
                label: isMy ? 'အမှောင်' : 'Dark',
                icon: Icons.dark_mode_outlined,
                selected: prefs.themeMode == AppThemePreference.dark,
                onSelected: () => prefsNotifier.setThemeMode(AppThemePreference.dark),
              ),
              _AccessibleChoiceChip(
                key: const ValueKey<String>('profile-pref-theme-system'),
                label: isMy ? 'စနစ်အတိုင်း' : 'System',
                icon: Icons.settings_suggest_outlined,
                selected: prefs.themeMode == AppThemePreference.system,
                onSelected: () => prefsNotifier.setThemeMode(AppThemePreference.system),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          Divider(color: highContrast ? colors.controlBorder : colors.border),
          const SizedBox(height: AppSpacing.md),
          Text(
            isMy ? 'ဘာသာစကား' : 'Language',
            style: AppTypography.label(colors.textSecondary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              _AccessibleChoiceChip(
                key: const ValueKey<String>('profile-pref-locale-en'),
                label: 'English',
                icon: Icons.translate_outlined,
                selected: prefs.locale == AppLocaleCode.en,
                onSelected: () => prefsNotifier.setLocale(AppLocaleCode.en),
              ),
              _AccessibleChoiceChip(
                key: const ValueKey<String>('profile-pref-locale-my'),
                label: 'မြန်မာ',
                icon: Icons.translate_outlined,
                selected: prefs.locale == AppLocaleCode.my,
                onSelected: () => prefsNotifier.setLocale(AppLocaleCode.my),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          Divider(color: highContrast ? colors.controlBorder : colors.border),
          const SizedBox(height: AppSpacing.md),
          Text(
            isMy ? 'ဇယားနှင့် စာရင်းအကွာအဝေး' : 'Display Density (Synced)',
            style: AppTypography.label(colors.textSecondary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              _AccessibleChoiceChip(
                key: const ValueKey<String>('profile-pref-density-comfortable'),
                label: isMy ? 'ပုံမှန်' : 'Comfortable',
                icon: Icons.view_agenda_outlined,
                selected: !prefs.compactDensity,
                onSelected: () => prefsNotifier.setCompactDensity(false),
              ),
              _AccessibleChoiceChip(
                key: const ValueKey<String>('profile-pref-density-compact'),
                label: isMy ? 'ကျစ်လစ်' : 'Compact',
                icon: Icons.view_headline_rounded,
                selected: prefs.compactDensity,
                onSelected: () => prefsNotifier.setCompactDensity(true),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          Divider(color: highContrast ? colors.controlBorder : colors.border),
          const SizedBox(height: AppSpacing.xs),
          SwitchListTile(
            key: const ValueKey<String>('profile-pref-autoprint-switch'),
            contentPadding: EdgeInsets.zero,
            value: prefs.autoPrintReceipts,
            onChanged: (v) => prefsNotifier.setAutoPrintReceipts(v),
            title: Text(
              isMy ? 'အရောင်းပြီးတိုင်း ဘောင်ချာအလိုအလျောက်ပရင့်မည်' : 'Auto-Print Receipt on Sale',
              style: AppTypography.body(colors.textPrimary, myanmar: isMy),
            ),
          ),
          SwitchListTile(
            key: const ValueKey<String>('profile-pref-haptics-switch'),
            contentPadding: EdgeInsets.zero,
            value: prefs.hapticsEnabled,
            onChanged: (v) => prefsNotifier.setHapticsEnabled(v),
            title: Text(
              isMy ? 'ထိတွေ့တုန်ခါမှု (Haptic Feedback)' : 'Haptic Feedback',
              style: AppTypography.body(colors.textPrimary, myanmar: isMy),
            ),
          ),
          SwitchListTile(
            key: const ValueKey<String>('profile-pref-scanbeep-switch'),
            contentPadding: EdgeInsets.zero,
            value: prefs.scanBeepEnabled,
            onChanged: (v) => prefsNotifier.setScanBeepEnabled(v),
            title: Text(
              isMy ? 'Barcode စကင်န်ဖတ်အသံ' : 'Barcode Scan Beep',
              style: AppTypography.body(colors.textPrimary, myanmar: isMy),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSecurityCard(BuildContext context, {required bool isMy}) {
    final colors = context.appColors;
    final mfa = _mfaStatus;

    final Widget mfaTrailingBadge;
    if (_isLoadingRemote && mfa == null) {
      mfaTrailingBadge = SizedBox(
        width: 16,
        height: 16,
        child: CircularProgressIndicator(strokeWidth: 2, color: colors.textMuted),
      );
    } else if (mfa != null && mfa.enabled) {
      mfaTrailingBadge = _StatusPill(
        key: const ValueKey<String>('profile-mfa-status-chip'),
        label: isMy ? 'ဖွင့်ထားသည်' : 'Enabled',
        icon: Icons.verified_user_rounded,
        bg: colors.successSoft,
        fg: colors.success,
        borderColor: colors.successBorder,
        isMy: isMy,
      );
    } else {
      mfaTrailingBadge = _StatusPill(
        key: const ValueKey<String>('profile-mfa-status-chip'),
        label: isMy ? 'မဖွင့်ရသေးပါ' : 'Not Enabled',
        icon: Icons.shield_outlined,
        bg: colors.surfaceSubtle,
        fg: colors.textSecondary,
        borderColor: colors.border,
        isMy: isMy,
      );
    }

    return _GroupedSurfaceCard(
      children: <Widget>[
        _SettingsActionRow(
          key: const ValueKey<String>('profile-security-change-password-tile'),
          icon: Icons.lock_reset_rounded,
          iconBg: colors.accentSoft,
          iconColor: colors.accent,
          title: isMy ? 'စကားဝှက် ပြောင်းလဲရန်' : 'Change Password',
          subtitle: isMy
              ? 'စကားဝှက်အသစ် သတ်မှတ်ပြီး အခြားစက်များမှ ထွက်မည်'
              : 'Update password & revoke other active sessions',
          isMy: isMy,
          onTap: () => _openChangePasswordDialog(isMy),
        ),
        _SettingsActionRow(
          key: const ValueKey<String>('profile-security-pos-pin-tile'),
          icon: Icons.pin_outlined,
          iconBg: colors.accentSoft,
          iconColor: colors.accent,
          title: isMy ? 'ကောင်တာ POS PIN သတ်မှတ်ရန်' : 'Counter POS PIN',
          subtitle: isMy
              ? 'ကောင်တာ ဝန်ထမ်းအမြန်ပြောင်းရန် ဂဏန်း ၆–၈ လုံး PIN'
              : '6–8 digit PIN for fast counter switching',
          isMy: isMy,
          onTap: () => _openSetPosPinDialog(isMy),
        ),
        _SettingsActionRow(
          key: const ValueKey<String>('profile-security-mfa-tile'),
          icon: Icons.security_rounded,
          iconBg: (mfa?.enabled ?? false) ? colors.successSoft : colors.warningSoft,
          iconColor: (mfa?.enabled ?? false) ? colors.success : colors.warning,
          title: isMy ? 'Two-Factor Authentication (2FA)' : 'Two-Factor Authentication',
          subtitle: (mfa?.enabled ?? false)
              ? (mfa!.required
                    ? (isMy
                          ? 'သင့်အကောင့်ရာထူးအတွက် မဖြစ်မနေ လိုအပ်သည်'
                          : 'Required for your account role')
                    : (isMy
                          ? 'Authenticator အက်ပ်ဖြင့် ကာကွယ်ထားသည်'
                          : 'Tap to manage or disable 2FA'))
              : (isMy
                    ? 'Authenticator အက်ပ်ဖြင့် လုံခြုံရေးတိုးမြှင့်ပါ'
                    : 'Set up TOTP authenticator protection'),
          trailing: mfaTrailingBadge,
          isMy: isMy,
          onTap: () => _handleMfaTap(isMy),
        ),
        _SettingsActionRow(
          key: const ValueKey<String>('profile-security-revoke-all-tile'),
          icon: Icons.devices_other_rounded,
          iconBg: colors.dangerSoft,
          iconColor: colors.danger,
          title: isMy ? 'စက်အားလုံးမှ အကောင့်ထွက်မည်' : 'Sign Out All Devices',
          titleColor: colors.danger,
          subtitle: isMy
              ? 'လက်ရှိစက်အပါအဝင် ဝင်ရောက်ထားသော စက်အားလုံးကို ပိတ်သိမ်းမည်'
              : 'Immediately revoke all active sessions across devices',
          isMy: isMy,
          onTap: () => _openRevokeAllSessionsDialog(isMy),
        ),
      ],
    );
  }

  Widget _buildOfflineAndDiagnosticsCard(BuildContext context, {required bool isMy}) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;

    return _SurfaceCardContainer(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.lg,
              AppSpacing.md,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(
                  key: const ValueKey<String>('profile-offline-stats-row'),
                  children: <Widget>[
                    Expanded(
                      child: _CompactStatTile(
                        label: isMy ? 'ကုန်ပစ္စည်း Cache' : 'Cached Products',
                        value: '${widget.cachedCatalogCount}',
                        valueColor: colors.textPrimary,
                        isMy: isMy,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: _CompactStatTile(
                        label: isMy ? 'ဖောက်သည် Cache' : 'Cached Customers',
                        value: '${widget.cachedCustomerCount}',
                        valueColor: colors.textPrimary,
                        isMy: isMy,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: _CompactStatTile(
                        label: isMy ? 'မပို့ရသေး' : 'Pending Outbox',
                        value: '${widget.pendingOutboxCount}',
                        valueColor: widget.pendingOutboxCount > 0 ? colors.warning : colors.success,
                        isMy: isMy,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.sm),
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
                        style: AppTypography.helperText(colors.textSecondary, myanmar: isMy),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          Divider(height: 1, color: highContrast ? colors.controlBorder : colors.border),
          if (widget.onForceResync != null) ...<Widget>[
            _SettingsActionRow(
              key: const ValueKey<String>('profile-force-resync-tile'),
              icon: Icons.sync_rounded,
              iconBg: colors.accentSoft,
              iconColor: colors.accent,
              title: isMy ? 'ဒေတာအားလုံး ပြန်လည်ချိတ်ဆက်မည်' : 'Force Full Resync',
              subtitle: isMy
                  ? 'ကုန်ပစ္စည်း၊ ဖောက်သည်နှင့် မပို့ရသေးသော အရောင်းများကို ချိတ်ဆက်မည်'
                  : 'Refresh catalog, customers & flush pending offline sales',
              trailing: _isResyncing
                  ? SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: colors.accent),
                    )
                  : null,
              isMy: isMy,
              onTap: _isResyncing ? null : () => _handleForceResync(isMy),
            ),
            Divider(
              height: 1,
              indent: 68,
              color: highContrast ? colors.controlBorder : colors.border,
            ),
          ],
          if (widget.onClearLocalCache != null) ...<Widget>[
            _SettingsActionRow(
              key: const ValueKey<String>('profile-clear-cache-tile'),
              icon: Icons.cleaning_services_outlined,
              iconBg: colors.warningSoft,
              iconColor: colors.warning,
              title: isMy ? 'စက်တွင်း Cache ရှင်းလင်းမည်' : 'Clear Local Cache',
              subtitle: isMy
                  ? 'ကုန်ပစ္စည်းနှင့် ဖောက်သည် cache ကိုသာ ရှင်းမည် (အော့ဖ်လိုင်းအရောင်း မပျက်ပါ)'
                  : 'Clear catalog/customer cache (unsynced sales preserved)',
              trailing: _isClearingCache
                  ? SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: colors.warning),
                    )
                  : null,
              isMy: isMy,
              onTap: _isClearingCache ? null : () => _handleClearLocalCache(isMy),
            ),
            Divider(
              height: 1,
              indent: 68,
              color: highContrast ? colors.controlBorder : colors.border,
            ),
          ],
          _SettingsActionRow(
            key: const ValueKey<String>('profile-diagnostics-tile'),
            icon: Icons.bug_report_outlined,
            iconBg: colors.surfaceSubtle,
            iconColor: colors.textSecondary,
            title: isMy ? 'စစ်ဆေးချက်နှင့် မှတ်တမ်းများ' : 'Diagnostics & Recent Logs',
            subtitle: isMy
                ? 'လုံခြုံစွာ စစ်ထုတ်ထားသော စနစ်မှတ်တမ်းများ ကြည့်ရှု/ကူးယူရန်'
                : 'Inspect & copy sanitized diagnostics for support',
            isMy: isMy,
            onTap: () => _openDiagnosticsSheet(isMy),
          ),
          if (!widget.isReleaseMode && widget.onOpenDevServer != null) ...<Widget>[
            Divider(
              height: 1,
              indent: 68,
              color: highContrast ? colors.controlBorder : colors.border,
            ),
            _SettingsActionRow(
              key: const ValueKey<String>('profile-dev-server-tile'),
              icon: Icons.dns_outlined,
              iconBg: colors.surfaceSubtle,
              iconColor: colors.textSecondary,
              title: isMy ? 'Dev ဆာဗာ URL' : 'Dev Server URL',
              subtitle: widget.activeServerUrl.isNotEmpty
                  ? widget.activeServerUrl
                  : (isMy
                        ? 'စမ်းသပ်ဆာဗာ လိပ်စာ ပြောင်းလဲရန်'
                        : 'Configure development API endpoint'),
              isMy: isMy,
              onTap: widget.onOpenDevServer!,
            ),
          ],
          Divider(
            height: 1,
            indent: 68,
            color: highContrast ? colors.controlBorder : colors.border,
          ),
          Padding(
            key: const ValueKey<String>('profile-app-version-row'),
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
            child: Row(
              children: <Widget>[
                ExcludeSemantics(
                  child: Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(color: colors.surfaceSubtle, shape: BoxShape.circle),
                    alignment: Alignment.center,
                    child: Icon(Icons.info_outline_rounded, size: 20, color: colors.textMuted),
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
                        'Vela POS v${widget.appVersion} · ${widget.session.domainCode}',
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
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Security Modal Dialogs
// ─────────────────────────────────────────────────────────────────────────────

class _ChangePasswordDialog extends StatefulWidget {
  const _ChangePasswordDialog({
    required this.repository,
    required this.readCurrentRefreshToken,
    required this.isMy,
  });

  final StaffProfileRepository repository;
  final Future<String?> Function()? readCurrentRefreshToken;
  final bool isMy;

  @override
  State<_ChangePasswordDialog> createState() => _ChangePasswordDialogState();
}

class _ChangePasswordDialogState extends State<_ChangePasswordDialog> {
  final TextEditingController _currentController = TextEditingController();
  final TextEditingController _newController = TextEditingController();
  final TextEditingController _confirmController = TextEditingController();

  bool _obscureCurrent = true;
  bool _obscureNew = true;
  bool _obscureConfirm = true;
  bool _isBusy = false;
  String? _errorMessage;

  @override
  void dispose() {
    _currentController.dispose();
    _newController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final isMy = widget.isMy;
    final currentPassword = _currentController.text;
    final newPassword = _newController.text;
    final confirmPassword = _confirmController.text;

    if (!StaffProfileValidation.isValidCurrentPassword(currentPassword)) {
      setState(() {
        _errorMessage = isMy ? 'လက်ရှိစကားဝှက် ထည့်သွင်းပါ။' : 'Enter your current password.';
      });
      return;
    }
    if (!StaffProfileValidation.isValidNewPassword(newPassword)) {
      setState(() {
        _errorMessage = isMy
            ? 'စကားဝှက်အသစ်သည် အနည်းဆုံး စာလုံး ၁၀ လုံး ရှိရမည်။'
            : 'New password must be at least 10 characters.';
      });
      return;
    }
    if (newPassword == currentPassword) {
      setState(() {
        _errorMessage = isMy
            ? 'စကားဝှက်အသစ်သည် လက်ရှိစကားဝှက်နှင့် မတူညီရပါ။'
            : 'New password must be different from your current password.';
      });
      return;
    }
    if (confirmPassword != newPassword) {
      setState(() {
        _errorMessage = isMy
            ? 'အတည်ပြု စကားဝှက် မကိုက်ညီပါ။'
            : 'Confirm password does not match new password.';
      });
      return;
    }

    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });

    try {
      String? refreshToken;
      if (widget.readCurrentRefreshToken != null) {
        try {
          refreshToken = await widget.readCurrentRefreshToken!();
        } catch (_) {
          // Proceed cleanly without keeping-current-session hint if keystore lookup fails.
        }
      }
      final result = await widget.repository.changePassword(
        ChangePasswordRequest(
          currentPassword: currentPassword,
          newPassword: newPassword,
          currentRefreshToken: refreshToken,
        ),
      );
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = _friendlyApiError(err, isMy);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = isMy
            ? 'စကားဝှက် ပြောင်းလဲမှု မအောင်မြင်ပါ။'
            : 'Failed to change password. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;

    return AlertDialog(
      title: Text(
        isMy ? 'စကားဝှက် ပြောင်းလဲရန်' : 'Change Password',
        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              if (_errorMessage != null) ...<Widget>[
                _InlineStatusBanner(
                  key: const ValueKey<String>('change-password-error-banner'),
                  message: _errorMessage!,
                  isError: true,
                  isMy: isMy,
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              TextField(
                key: const ValueKey<String>('change-password-current-input'),
                controller: _currentController,
                enabled: !_isBusy,
                obscureText: _obscureCurrent,
                autocorrect: false,
                enableSuggestions: false,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: isMy ? 'လက်ရှိစကားဝှက်' : 'Current Password',
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    tooltip: _obscureCurrent ? 'Show password' : 'Hide password',
                    onPressed: () => setState(() => _obscureCurrent = !_obscureCurrent),
                    icon: Icon(
                      _obscureCurrent ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('change-password-new-input'),
                controller: _newController,
                enabled: !_isBusy,
                obscureText: _obscureNew,
                autocorrect: false,
                enableSuggestions: false,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: isMy ? 'စကားဝှက်အသစ်' : 'New Password',
                  helperText: isMy ? 'အနည်းဆုံး စာလုံး ၁၀ လုံး' : 'At least 10 characters',
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    tooltip: _obscureNew ? 'Show password' : 'Hide password',
                    onPressed: () => setState(() => _obscureNew = !_obscureNew),
                    icon: Icon(
                      _obscureNew ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('change-password-confirm-input'),
                controller: _confirmController,
                enabled: !_isBusy,
                obscureText: _obscureConfirm,
                autocorrect: false,
                enableSuggestions: false,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                decoration: InputDecoration(
                  labelText: isMy ? 'စကားဝှက်အသစ် အတည်ပြုရန်' : 'Confirm New Password',
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    tooltip: _obscureConfirm ? 'Show password' : 'Hide password',
                    onPressed: () => setState(() => _obscureConfirm = !_obscureConfirm),
                    icon: Icon(
                      _obscureConfirm ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          key: const ValueKey<String>('change-password-cancel-button'),
          style: TextButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
          ),
          onPressed: _isBusy ? null : () => Navigator.of(context).pop(),
          child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
        ),
        FilledButton(
          key: const ValueKey<String>('change-password-submit-button'),
          style: FilledButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
            backgroundColor: colors.primary,
            foregroundColor: colors.onPrimary,
            shape: AppRadius.pillShape,
          ),
          onPressed: _isBusy ? null : _submit,
          child: _isBusy
              ? SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: colors.onPrimary),
                )
              : Text(isMy ? 'ပြောင်းလဲမည်' : 'Update Password'),
        ),
      ],
    );
  }
}

class _SetPosPinDialog extends StatefulWidget {
  const _SetPosPinDialog({required this.repository, required this.isMy});

  final StaffProfileRepository repository;
  final bool isMy;

  @override
  State<_SetPosPinDialog> createState() => _SetPosPinDialogState();
}

class _SetPosPinDialogState extends State<_SetPosPinDialog> {
  final TextEditingController _passwordController = TextEditingController();
  final TextEditingController _pinController = TextEditingController();
  final TextEditingController _confirmPinController = TextEditingController();

  bool _obscurePassword = true;
  bool _obscurePin = true;
  bool _isBusy = false;
  String? _errorMessage;

  @override
  void dispose() {
    _passwordController.dispose();
    _pinController.dispose();
    _confirmPinController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final isMy = widget.isMy;
    final currentPassword = _passwordController.text;
    final normalizedPin = StaffProfileValidation.normalizePosPin(_pinController.text);
    final normalizedConfirm = StaffProfileValidation.normalizePosPin(_confirmPinController.text);

    if (!StaffProfileValidation.isValidCurrentPassword(currentPassword)) {
      setState(() {
        _errorMessage = isMy ? 'လက်ရှိစကားဝှက် ထည့်သွင်းပါ။' : 'Enter your current password.';
      });
      return;
    }
    if (!StaffProfileValidation.isValidPosPin(normalizedPin)) {
      setState(() {
        _errorMessage = isMy
            ? 'POS PIN သည် ဂဏန်း ၆ လုံးမှ ၈ လုံး ဖြစ်ရမည်။'
            : 'POS PIN must be 6 to 8 digits.';
      });
      return;
    }
    if (normalizedConfirm != normalizedPin) {
      setState(() {
        _errorMessage = isMy ? 'အတည်ပြု PIN မကိုက်ညီပါ။' : 'Confirm PIN does not match.';
      });
      return;
    }

    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });

    try {
      final result = await widget.repository.setMyPosPin(
        SetPosPinRequest(currentPassword: currentPassword, pin: normalizedPin),
      );
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = _friendlyApiError(err, isMy);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = isMy
            ? 'ကောင်တာ POS PIN သတ်မှတ်မှု မအောင်မြင်ပါ။'
            : 'Failed to update POS PIN. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;

    return AlertDialog(
      title: Text(
        isMy ? 'ကောင်တာ POS PIN သတ်မှတ်ရန်' : 'Set Counter POS PIN',
        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                isMy
                    ? 'စကားဝှက်ဖြင့် ဝင်ရောက်ထားမှသာ POS PIN သတ်မှတ်နိုင်ပါသည်။ မြန်မာဂဏန်း (၀-၉) များကို အလိုအလျောက် ပြောင်းလဲပေးသည်။'
                    : 'Requires a password-authenticated session. Myanmar digits (၀–၉) are normalized automatically.',
                style: AppTypography.helperText(colors.textSecondary, myanmar: isMy),
              ),
              const SizedBox(height: AppSpacing.md),
              if (_errorMessage != null) ...<Widget>[
                _InlineStatusBanner(
                  key: const ValueKey<String>('pos-pin-error-banner'),
                  message: _errorMessage!,
                  isError: true,
                  isMy: isMy,
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              TextField(
                key: const ValueKey<String>('pos-pin-current-password-input'),
                controller: _passwordController,
                enabled: !_isBusy,
                obscureText: _obscurePassword,
                autocorrect: false,
                enableSuggestions: false,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: isMy ? 'လက်ရှိစကားဝှက်' : 'Current Password',
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                    onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                    icon: Icon(
                      _obscurePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('pos-pin-new-input'),
                controller: _pinController,
                enabled: !_isBusy,
                obscureText: _obscurePin,
                autocorrect: false,
                enableSuggestions: false,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: isMy ? 'POS PIN အသစ် (ဂဏန်း ၆–၈ လုံး)' : 'New POS PIN (6–8 digits)',
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    tooltip: _obscurePin ? 'Show PIN' : 'Hide PIN',
                    onPressed: () => setState(() => _obscurePin = !_obscurePin),
                    icon: Icon(
                      _obscurePin ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('pos-pin-confirm-input'),
                controller: _confirmPinController,
                enabled: !_isBusy,
                obscureText: _obscurePin,
                autocorrect: false,
                enableSuggestions: false,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                decoration: InputDecoration(
                  labelText: isMy ? 'POS PIN အတည်ပြုရန်' : 'Confirm POS PIN',
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          key: const ValueKey<String>('pos-pin-cancel-button'),
          style: TextButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
          ),
          onPressed: _isBusy ? null : () => Navigator.of(context).pop(),
          child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
        ),
        FilledButton(
          key: const ValueKey<String>('pos-pin-submit-button'),
          style: FilledButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
            backgroundColor: colors.primary,
            foregroundColor: colors.onPrimary,
            shape: AppRadius.pillShape,
          ),
          onPressed: _isBusy ? null : _submit,
          child: _isBusy
              ? SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: colors.onPrimary),
                )
              : Text(isMy ? 'PIN သိမ်းမည်' : 'Save PIN'),
        ),
      ],
    );
  }
}

class _EnrollMfaDialog extends StatefulWidget {
  const _EnrollMfaDialog({required this.repository, required this.isMy});

  final StaffProfileRepository repository;
  final bool isMy;

  @override
  State<_EnrollMfaDialog> createState() => _EnrollMfaDialogState();
}

class _EnrollMfaDialogState extends State<_EnrollMfaDialog> {
  final TextEditingController _passwordController = TextEditingController();
  final TextEditingController _codeController = TextEditingController();

  MfaEnrollmentChallenge? _challenge;
  bool _obscurePassword = true;
  bool _isBusy = false;
  bool _secretCopied = false;
  String? _errorMessage;

  @override
  void dispose() {
    _passwordController.dispose();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _startEnrollment() async {
    final isMy = widget.isMy;
    final password = _passwordController.text;
    if (!StaffProfileValidation.isValidCurrentPassword(password)) {
      setState(() {
        _errorMessage = isMy ? 'လက်ရှိစကားဝှက် ထည့်သွင်းပါ။' : 'Enter your current password.';
      });
      return;
    }

    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });

    try {
      final challenge = await widget.repository.enrollMfa(currentPassword: password);
      if (!mounted) return;
      setState(() {
        _challenge = challenge;
        _isBusy = false;
        _errorMessage = null;
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = _friendlyApiError(err, isMy);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = isMy
            ? '2FA စတင်သတ်မှတ်မှု မအောင်မြင်ပါ။'
            : 'Unable to start 2FA enrollment. Please try again.';
      });
    }
  }

  Future<void> _copySecret() async {
    final secret = _challenge?.secret;
    if (secret == null || secret.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: secret));
    if (!mounted) return;
    unawaited(HapticFeedback.selectionClick());
    setState(() => _secretCopied = true);
  }

  Future<void> _confirmEnrollment() async {
    final challenge = _challenge;
    final isMy = widget.isMy;
    if (challenge == null) return;

    final normalizedCode = StaffProfileValidation.normalizeTotpCode(_codeController.text);
    if (!StaffProfileValidation.isValidTotpCode(normalizedCode)) {
      setState(() {
        _errorMessage = isMy
            ? 'ဂဏန်း ၆ လုံး အတည်ပြုကုဒ် ထည့်သွင်းပါ။'
            : 'Enter the 6-digit verification code from your authenticator app.';
      });
      return;
    }

    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });

    try {
      final result = await widget.repository.confirmMfa(
        ConfirmMfaRequest(enrollmentToken: challenge.enrollmentToken, code: normalizedCode),
      );
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = _friendlyApiError(err, isMy);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = isMy
            ? '2FA အတည်ပြုမှု မအောင်မြင်ပါ။'
            : 'Failed to verify authenticator code. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;
    final challenge = _challenge;

    return AlertDialog(
      title: Text(
        isMy ? 'Two-Factor Authentication (2FA) ဖွင့်ရန်' : 'Set Up 2FA',
        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              if (_errorMessage != null) ...<Widget>[
                _InlineStatusBanner(
                  key: const ValueKey<String>('mfa-enroll-error-banner'),
                  message: _errorMessage!,
                  isError: true,
                  isMy: isMy,
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              if (challenge == null) ...<Widget>[
                Text(
                  isMy ? 'Authenticator အက်ပ်ဖြင့် 2FA စတင်ရန် လက်ရှိစကားဝှက်ကို အတည်ပြုပါ။' : 'Verify your current password to generate a TOTP setup key for your authenticator app.',
                  style: AppTypography.body(colors.textSecondary, myanmar: isMy),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  key: const ValueKey<String>('mfa-enroll-password-input'),
                  controller: _passwordController,
                  enabled: !_isBusy,
                  obscureText: _obscurePassword,
                  autocorrect: false,
                  enableSuggestions: false,
                  textInputAction: TextInputAction.done,
                  onSubmitted: (_) => _startEnrollment(),
                  decoration: InputDecoration(
                    labelText: isMy ? 'လက်ရှိစကားဝှက်' : 'Current Password',
                    suffixIcon: IconButton(
                      constraints: const BoxConstraints(
                        minWidth: AppTouchTarget.minSize,
                        minHeight: AppTouchTarget.minSize,
                      ),
                      tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                      onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                      icon: Icon(
                        _obscurePassword
                            ? Icons.visibility_outlined
                            : Icons.visibility_off_outlined,
                      ),
                    ),
                  ),
                ),
              ] else ...<Widget>[
                Text(
                  isMy
                      ? 'အောက်ပါ Setup Key ကို ကူးယူ၍ Google Authenticator သို့မဟုတ် Password Manager တွင် ထည့်သွင်းပြီး ထွက်ပေါ်လာသော ဂဏန်း ၆ လုံး ကုဒ်ကို ရိုက်ထည့်ပါ။'
                      : 'Copy this Base32 setup key into your authenticator app (Google Authenticator, 1Password, Apple Passwords), then enter the 6-digit verification code.',
                  style: AppTypography.body(colors.textSecondary, myanmar: isMy),
                ),
                const SizedBox(height: AppSpacing.md),
                Container(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  decoration: BoxDecoration(
                    color: colors.surfaceSubtle,
                    borderRadius: BorderRadius.circular(AppRadius.control),
                    border: Border.all(color: colors.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      Text(
                        isMy ? 'Setup Key (Base32)' : 'Setup Key (Base32)',
                        style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                      ),
                      const SizedBox(height: 4),
                      SelectableText(
                        challenge.secret,
                        key: const ValueKey<String>('mfa-enroll-secret-text'),
                        style: AppTypography.bodyStrong(
                          colors.textPrimary,
                        ).copyWith(letterSpacing: 1.2, fontFeatures: AppTypography.tabularFeatures),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      SizedBox(
                        height: AppTouchTarget.minSize,
                        child: OutlinedButton.icon(
                          key: const ValueKey<String>('mfa-enroll-copy-secret-button'),
                          onPressed: _copySecret,
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                            shape: AppRadius.pillShape,
                          ),
                          icon: Icon(
                            _secretCopied ? Icons.check_rounded : Icons.content_copy_outlined,
                            size: 18,
                          ),
                          label: Text(
                            _secretCopied
                                ? (isMy ? 'ကူးယူပြီးပါပြီ' : 'Secret Copied')
                                : (isMy ? 'Setup Key ကူးယူမည်' : 'Copy Setup Key'),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  key: const ValueKey<String>('mfa-enroll-code-input'),
                  controller: _codeController,
                  enabled: !_isBusy,
                  autocorrect: false,
                  enableSuggestions: false,
                  keyboardType: TextInputType.number,
                  textInputAction: TextInputAction.done,
                  onSubmitted: (_) => _confirmEnrollment(),
                  decoration: InputDecoration(
                    labelText: isMy ? 'ဂဏန်း ၆ လုံး အတည်ပြုကုဒ်' : '6-Digit Verification Code',
                    hintText: '123456',
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          key: const ValueKey<String>('mfa-enroll-cancel-button'),
          style: TextButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
          ),
          onPressed: _isBusy ? null : () => Navigator.of(context).pop(),
          child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
        ),
        FilledButton(
          key: ValueKey<String>(
            challenge == null ? 'mfa-enroll-start-button' : 'mfa-enroll-confirm-button',
          ),
          style: FilledButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
            backgroundColor: colors.primary,
            foregroundColor: colors.onPrimary,
            shape: AppRadius.pillShape,
          ),
          onPressed: _isBusy ? null : (challenge == null ? _startEnrollment : _confirmEnrollment),
          child: _isBusy
              ? SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: colors.onPrimary),
                )
              : Text(
                  challenge == null
                      ? (isMy ? 'ဆက်လုပ်မည်' : 'Continue')
                      : (isMy ? 'အတည်ပြုပြီး ဖွင့်မည်' : 'Confirm & Enable'),
                ),
        ),
      ],
    );
  }
}

class _DisableMfaDialog extends StatefulWidget {
  const _DisableMfaDialog({required this.repository, required this.isMy});

  final StaffProfileRepository repository;
  final bool isMy;

  @override
  State<_DisableMfaDialog> createState() => _DisableMfaDialogState();
}

class _DisableMfaDialogState extends State<_DisableMfaDialog> {
  final TextEditingController _passwordController = TextEditingController();
  final TextEditingController _codeController = TextEditingController();

  bool _obscurePassword = true;
  bool _isBusy = false;
  String? _errorMessage;

  @override
  void dispose() {
    _passwordController.dispose();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final isMy = widget.isMy;
    final currentPassword = _passwordController.text;
    final normalizedCode = StaffProfileValidation.normalizeTotpCode(_codeController.text);

    if (!StaffProfileValidation.isValidCurrentPassword(currentPassword)) {
      setState(() {
        _errorMessage = isMy ? 'လက်ရှိစကားဝှက် ထည့်သွင်းပါ။' : 'Enter your current password.';
      });
      return;
    }
    if (!StaffProfileValidation.isValidTotpCode(normalizedCode)) {
      setState(() {
        _errorMessage = isMy
            ? 'ဂဏန်း ၆ လုံး Authenticator ကုဒ် ထည့်သွင်းပါ။'
            : 'Enter the 6-digit authenticator code.';
      });
      return;
    }

    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });

    try {
      final result = await widget.repository.disableMfa(
        DisableMfaRequest(currentPassword: currentPassword, code: normalizedCode),
      );
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = _friendlyApiError(err, isMy);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = isMy
            ? '2FA ပိတ်သိမ်းမှု မအောင်မြင်ပါ။'
            : 'Failed to disable 2FA. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;

    return AlertDialog(
      title: Text(
        isMy ? 'Two-Factor Authentication (2FA) ပိတ်ရန်' : 'Disable 2FA',
        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                isMy
                    ? '2FA ပိတ်ရန် လက်ရှိစကားဝှက်နှင့် Authenticator အက်ပ်မှ ဂဏန်း ၆ လုံး ကုဒ်ကို ထည့်သွင်းပါ။'
                    : 'Enter your current password and a live 6-digit authenticator code to disable two-factor authentication.',
                style: AppTypography.body(colors.textSecondary, myanmar: isMy),
              ),
              const SizedBox(height: AppSpacing.md),
              if (_errorMessage != null) ...<Widget>[
                _InlineStatusBanner(
                  key: const ValueKey<String>('mfa-disable-error-banner'),
                  message: _errorMessage!,
                  isError: true,
                  isMy: isMy,
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              TextField(
                key: const ValueKey<String>('mfa-disable-password-input'),
                controller: _passwordController,
                enabled: !_isBusy,
                obscureText: _obscurePassword,
                autocorrect: false,
                enableSuggestions: false,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: isMy ? 'လက်ရှိစကားဝှက်' : 'Current Password',
                  suffixIcon: IconButton(
                    constraints: const BoxConstraints(
                      minWidth: AppTouchTarget.minSize,
                      minHeight: AppTouchTarget.minSize,
                    ),
                    tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                    onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                    icon: Icon(
                      _obscurePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const ValueKey<String>('mfa-disable-code-input'),
                controller: _codeController,
                enabled: !_isBusy,
                autocorrect: false,
                enableSuggestions: false,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                decoration: InputDecoration(
                  labelText: isMy
                      ? 'ဂဏန်း ၆ လုံး Authenticator ကုဒ်'
                      : '6-Digit Authenticator Code',
                  hintText: '123456',
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          key: const ValueKey<String>('mfa-disable-cancel-button'),
          style: TextButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
          ),
          onPressed: _isBusy ? null : () => Navigator.of(context).pop(),
          child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
        ),
        FilledButton(
          key: const ValueKey<String>('mfa-disable-submit-button'),
          style: FilledButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
            backgroundColor: colors.dangerSolid,
            foregroundColor: colors.onDanger,
            shape: AppRadius.pillShape,
          ),
          onPressed: _isBusy ? null : _submit,
          child: _isBusy
              ? SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: colors.onDanger),
                )
              : Text(isMy ? '2FA ပိတ်မည်' : 'Disable 2FA'),
        ),
      ],
    );
  }
}

class _RevokeAllSessionsDialog extends StatefulWidget {
  const _RevokeAllSessionsDialog({required this.repository, required this.isMy});

  final StaffProfileRepository repository;
  final bool isMy;

  @override
  State<_RevokeAllSessionsDialog> createState() => _RevokeAllSessionsDialogState();
}

class _RevokeAllSessionsDialogState extends State<_RevokeAllSessionsDialog> {
  bool _isBusy = false;
  String? _errorMessage;

  Future<void> _confirm() async {
    setState(() {
      _isBusy = true;
      _errorMessage = null;
    });
    try {
      final result = await widget.repository.revokeAllSessions();
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      Navigator.of(context).pop(result);
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = _friendlyApiError(err, widget.isMy);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _errorMessage = widget.isMy
            ? 'စက်အားလုံးမှ ထွက်ခွာမှု မအောင်မြင်ပါ။'
            : 'Failed to revoke all sessions. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;

    return AlertDialog(
      title: Text(
        isMy ? 'စက်အားလုံးမှ အကောင့်ထွက်မလား?' : 'Sign Out All Devices?',
        style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                isMy
                    ? 'ဤစက်အပါအဝင် သင့်အကောင့်ဖြင့် ဝင်ရောက်ထားသော Web နှင့် Mobile စက်အားလုံးမှ ချက်ချင်းထွက်ခွာသွားပါမည်။'
                    : 'Every active web and mobile session for your account — including this device — will be immediately revoked and signed out.',
                style: AppTypography.body(colors.textSecondary, myanmar: isMy),
              ),
              if (_errorMessage != null) ...<Widget>[
                const SizedBox(height: AppSpacing.md),
                _InlineStatusBanner(
                  key: const ValueKey<String>('revoke-all-error-banner'),
                  message: _errorMessage!,
                  isError: true,
                  isMy: isMy,
                ),
              ],
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          key: const ValueKey<String>('revoke-all-cancel-button'),
          style: TextButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
          ),
          onPressed: _isBusy ? null : () => Navigator.of(context).pop(),
          child: Text(isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
        ),
        FilledButton(
          key: const ValueKey<String>('revoke-all-confirm-button'),
          style: FilledButton.styleFrom(
            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
            backgroundColor: colors.dangerSolid,
            foregroundColor: colors.onDanger,
            shape: AppRadius.pillShape,
          ),
          onPressed: _isBusy ? null : _confirm,
          child: _isBusy
              ? SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: colors.onDanger),
                )
              : Text(isMy ? 'အားလုံးမှ ထွက်မည်' : 'Sign Out All'),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Sanitized Diagnostics & AppLogger Viewer Sheet
// ─────────────────────────────────────────────────────────────────────────────

enum _DiagnosticsLogFilter { all, errors, http }

class _StaffDiagnosticsSheet extends ConsumerStatefulWidget {
  const _StaffDiagnosticsSheet({
    required this.activeServerUrl,
    required this.appVersion,
    required this.domainCode,
    required this.isReleaseMode,
    required this.isMy,
  });

  final String activeServerUrl;
  final String appVersion;
  final String domainCode;
  final bool isReleaseMode;
  final bool isMy;

  @override
  ConsumerState<_StaffDiagnosticsSheet> createState() => _StaffDiagnosticsSheetState();
}

class _StaffDiagnosticsSheetState extends ConsumerState<_StaffDiagnosticsSheet> {
  _DiagnosticsLogFilter _filter = _DiagnosticsLogFilter.all;
  String? _feedbackMessage;

  Future<void> _copyDiagnostics() async {
    final logger = ref.read(appLoggerProvider);
    final payload = logger.exportPlainText(
      activeServerUrl: widget.isReleaseMode ? null : widget.activeServerUrl,
    );
    await Clipboard.setData(ClipboardData(text: payload));
    if (!mounted) return;
    unawaited(HapticFeedback.selectionClick());
    setState(() {
      _feedbackMessage = widget.isMy
          ? 'စစ်ဆေးချက်မှတ်တမ်းများကို Clipboard သို့ ကူးယူပြီးပါပြီ။'
          : 'Sanitized diagnostics copied to clipboard.';
    });
  }

  void _clearLogs() {
    ref.read(appLoggerProvider).clear();
    setState(() {
      _feedbackMessage = widget.isMy
          ? 'မှတ်တမ်းများ ရှင်းလင်းပြီးပါပြီ။'
          : 'Diagnostic logs cleared.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isMy = widget.isMy;
    final entries = ref.watch(appLogEntriesProvider);
    final latestRequestId = ref.watch(appLoggerProvider).latestRequestId;

    final errorCount = entries.where((e) => e.isErrorEntry).length;
    final httpCount = entries.where((e) => e.isHttpEntry).length;
    final filtered = switch (_filter) {
      _DiagnosticsLogFilter.all => entries,
      _DiagnosticsLogFilter.errors => entries.where((e) => e.isErrorEntry).toList(growable: false),
      _DiagnosticsLogFilter.http => entries.where((e) => e.isHttpEntry).toList(growable: false),
    };
    final newestFirst = filtered.reversed.toList(growable: false);

    return Material(
      color: colors.canvas,
      child: SafeArea(
        top: false,
        child: Column(
          children: <Widget>[
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                AppSpacing.sm,
                AppSpacing.sm,
                AppSpacing.xs,
              ),
              child: Column(
                children: <Widget>[
                  Center(
                    child: Container(
                      width: 36,
                      height: 4,
                      decoration: BoxDecoration(
                        color: highContrast ? colors.controlBorder : colors.border,
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Row(
                    children: <Widget>[
                      Expanded(
                        child: Semantics(
                          header: true,
                          child: Text(
                            isMy ? 'စစ်ဆေးချက်နှင့် မှတ်တမ်းများ' : 'Diagnostics & Recent Logs',
                            style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                          ),
                        ),
                      ),
                      IconButton(
                        key: const ValueKey<String>('diagnostics-close-button'),
                        tooltip: isMy ? 'ပိတ်ရန်' : 'Close',
                        constraints: const BoxConstraints(
                          minWidth: AppTouchTarget.minSize,
                          minHeight: AppTouchTarget.minSize,
                        ),
                        onPressed: () => Navigator.of(context).pop(),
                        icon: const Icon(Icons.close_rounded),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  AppSpacing.sm,
                  AppSpacing.lg,
                  AppSpacing.xxl,
                ),
                children: <Widget>[
                  _SurfaceCardContainer(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        Text(
                          'Vela POS v${widget.appVersion} · ${widget.domainCode}',
                          style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                        ),
                        if (!widget.isReleaseMode && widget.activeServerUrl.isNotEmpty) ...<Widget>[
                          const SizedBox(height: 4),
                          Text(
                            'API: ${sanitizeLogText(widget.activeServerUrl)}',
                            style: AppTypography.caption(colors.textSecondary),
                          ),
                        ],
                        if (latestRequestId != null && latestRequestId.isNotEmpty) ...<Widget>[
                          const SizedBox(height: 4),
                          Text(
                            'Latest Request ID: $latestRequestId',
                            style: AppTypography.caption(colors.textMuted),
                          ),
                        ],
                        const SizedBox(height: AppSpacing.md),
                        Wrap(
                          spacing: AppSpacing.sm,
                          runSpacing: AppSpacing.sm,
                          children: <Widget>[
                            FilledButton.icon(
                              key: const ValueKey<String>('diagnostics-copy-button'),
                              onPressed: _copyDiagnostics,
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(
                                  AppTouchTarget.minSize,
                                  AppTouchTarget.minSize,
                                ),
                                backgroundColor: colors.primary,
                                foregroundColor: colors.onPrimary,
                                shape: AppRadius.pillShape,
                              ),
                              icon: const Icon(Icons.copy_all_outlined, size: 18),
                              label: Text(isMy ? 'မှတ်တမ်း ကူးယူမည်' : 'Copy Diagnostics'),
                            ),
                            OutlinedButton.icon(
                              key: const ValueKey<String>('diagnostics-clear-button'),
                              onPressed: entries.isEmpty ? null : _clearLogs,
                              style: OutlinedButton.styleFrom(
                                minimumSize: const Size(
                                  AppTouchTarget.minSize,
                                  AppTouchTarget.minSize,
                                ),
                                shape: AppRadius.pillShape,
                              ),
                              icon: const Icon(Icons.delete_outline_rounded, size: 18),
                              label: Text(isMy ? 'ရှင်းမည်' : 'Clear Logs'),
                            ),
                          ],
                        ),
                        if (_feedbackMessage != null) ...<Widget>[
                          const SizedBox(height: AppSpacing.md),
                          _InlineStatusBanner(
                            key: const ValueKey<String>('diagnostics-feedback-banner'),
                            message: _feedbackMessage!,
                            isError: false,
                            isMy: isMy,
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Wrap(
                    spacing: AppSpacing.sm,
                    runSpacing: AppSpacing.sm,
                    children: <Widget>[
                      _AccessibleChoiceChip(
                        key: const ValueKey<String>('diagnostics-filter-all'),
                        label: '${isMy ? 'အားလုံး' : 'All'} (${entries.length})',
                        icon: Icons.list_alt_rounded,
                        selected: _filter == _DiagnosticsLogFilter.all,
                        onSelected: () => setState(() => _filter = _DiagnosticsLogFilter.all),
                      ),
                      _AccessibleChoiceChip(
                        key: const ValueKey<String>('diagnostics-filter-errors'),
                        label: '${isMy ? 'အမှားများ' : 'Errors'} ($errorCount)',
                        icon: Icons.error_outline_rounded,
                        selected: _filter == _DiagnosticsLogFilter.errors,
                        onSelected: () => setState(() => _filter = _DiagnosticsLogFilter.errors),
                      ),
                      _AccessibleChoiceChip(
                        key: const ValueKey<String>('diagnostics-filter-http'),
                        label: 'HTTP ($httpCount)',
                        icon: Icons.http_rounded,
                        selected: _filter == _DiagnosticsLogFilter.http,
                        onSelected: () => setState(() => _filter = _DiagnosticsLogFilter.http),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  if (newestFirst.isEmpty)
                    _SurfaceCardContainer(
                      padding: const EdgeInsets.all(AppSpacing.xl),
                      child: Column(
                        children: <Widget>[
                          Icon(Icons.receipt_long_outlined, size: 32, color: colors.textMuted),
                          const SizedBox(height: AppSpacing.sm),
                          Text(
                            isMy ? 'မှတ်တမ်း မရှိသေးပါ။' : 'No diagnostic logs recorded yet.',
                            textAlign: TextAlign.center,
                            style: AppTypography.body(colors.textSecondary, myanmar: isMy),
                          ),
                        ],
                      ),
                    )
                  else
                    for (final entry in newestFirst) ...<Widget>[
                      _DiagnosticEntryCard(entry: entry, isMy: isMy),
                      const SizedBox(height: AppSpacing.sm),
                    ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DiagnosticEntryCard extends StatelessWidget {
  const _DiagnosticEntryCard({required this.entry, required this.isMy});

  final AppLogEntry entry;
  final bool isMy;

  String _formatClock(DateTime dt) {
    final local = dt.toLocal();
    final hh = local.hour.toString().padLeft(2, '0');
    final mm = local.minute.toString().padLeft(2, '0');
    final ss = local.second.toString().padLeft(2, '0');
    return '$hh:$mm:$ss';
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (Color bg, Color fg, Color border, IconData icon) = switch (entry.level) {
      AppLogLevel.error => (
        colors.dangerSoft,
        colors.danger,
        colors.dangerBorder,
        Icons.error_outline_rounded,
      ),
      AppLogLevel.warn => (
        colors.warningSoft,
        colors.warning,
        colors.warningBorder,
        Icons.warning_amber_rounded,
      ),
      AppLogLevel.info => (
        colors.accentSoft,
        colors.accent,
        colors.accentSoftBorder,
        Icons.info_outline_rounded,
      ),
      AppLogLevel.debug => (
        colors.surfaceSubtle,
        colors.textSecondary,
        colors.border,
        Icons.terminal_rounded,
      ),
    };

    final meta = <String>[
      if (entry.method != null) entry.method!,
      if (entry.statusCode != null) 'HTTP ${entry.statusCode}',
      if (entry.durationMs != null) '${entry.durationMs}ms',
      if (entry.requestId != null) 'req=${entry.requestId}',
    ];

    return _SurfaceCardContainer(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              _StatusPill(
                label: entry.level.label,
                icon: icon,
                bg: bg,
                fg: fg,
                borderColor: border,
                isMy: false,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  '[${entry.tag}]',
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.label(colors.textSecondary),
                ),
              ),
              Text(_formatClock(entry.timestamp), style: AppTypography.caption(colors.textMuted)),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            entry.message,
            style: AppTypography.withMyanmarSafety(
              AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
            ),
          ),
          if (meta.isNotEmpty) ...<Widget>[
            const SizedBox(height: 4),
            Text(meta.join(' · '), style: AppTypography.caption(colors.textSecondary)),
          ],
          if (entry.errorDetail != null && entry.errorDetail!.isNotEmpty) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            Text(
              entry.errorDetail!,
              maxLines: 4,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.caption(entry.isErrorEntry ? colors.danger : colors.textMuted),
            ),
          ],
        ],
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Opaque Native Material 3 Indigo Ledger Primitives
// ─────────────────────────────────────────────────────────────────────────────

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, required this.isMy, this.trailing});

  final String title;
  final bool isMy;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
      child: Wrap(
        spacing: AppSpacing.sm,
        runSpacing: AppSpacing.xs,
        crossAxisAlignment: WrapCrossAlignment.center,
        alignment: WrapAlignment.spaceBetween,
        children: <Widget>[
          Semantics(
            header: true,
            child: Text(
              title,
              style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
            ),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

class _SurfaceCardContainer extends StatelessWidget {
  const _SurfaceCardContainer({required this.child, required this.padding});

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;

    return Material(
      color: colors.surface,
      elevation: 0,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
        side: highContrast ? BorderSide(color: colors.controlBorder, width: 1) : BorderSide.none,
      ),
      child: Padding(padding: padding, child: child),
    );
  }
}

class _GroupedSurfaceCard extends StatelessWidget {
  const _GroupedSurfaceCard({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;

    return _SurfaceCardContainer(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          for (var i = 0; i < children.length; i++) ...<Widget>[
            if (i > 0)
              Divider(
                height: 1,
                indent: 68,
                color: highContrast ? colors.controlBorder : colors.border,
              ),
            children[i],
          ],
        ],
      ),
    );
  }
}

class _SettingsActionRow extends StatelessWidget {
  const _SettingsActionRow({
    super.key,
    required this.icon,
    required this.iconBg,
    required this.iconColor,
    required this.title,
    required this.subtitle,
    required this.isMy,
    this.titleColor,
    this.trailing,
    this.onTap,
  });

  final IconData icon;
  final Color iconBg;
  final Color iconColor;
  final String title;
  final String subtitle;
  final bool isMy;
  final Color? titleColor;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
          child: Row(
            children: <Widget>[
              ExcludeSemantics(
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(color: iconBg, shape: BoxShape.circle),
                  alignment: Alignment.center,
                  child: Icon(icon, size: 20, color: iconColor),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      title,
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.bodyStrong(titleColor ?? colors.textPrimary, myanmar: isMy),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              if (trailing != null) ...<Widget>[trailing!, const SizedBox(width: AppSpacing.xs)],
              Icon(Icons.chevron_right_rounded, color: colors.textMuted, size: 20),
            ],
          ),
        ),
      ),
    );
  }
}

class _CompactStatTile extends StatelessWidget {
  const _CompactStatTile({
    required this.label,
    required this.value,
    required this.valueColor,
    required this.isMy,
  });

  final String label;
  final String value;
  final Color valueColor;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.control),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(value, style: AppTypography.financialAmount(valueColor, myanmar: isMy)),
          const SizedBox(height: 2),
          Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.helperText(colors.textSecondary, myanmar: isMy),
          ),
        ],
      ),
    );
  }
}

class _MetaChip extends StatelessWidget {
  const _MetaChip({
    required this.icon,
    required this.label,
    required this.bg,
    required this.fg,
    required this.isMy,
    this.tabular = false,
  });

  final IconData icon;
  final String label;
  final Color bg;
  final Color fg;
  final bool isMy;
  final bool tabular;

  @override
  Widget build(BuildContext context) {
    final baseStyle = AppTypography.caption(fg, myanmar: isMy).copyWith(
      fontWeight: FontWeight.w600,
      fontFeatures: tabular ? AppTypography.tabularFeatures : null,
    );
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(AppRadius.pill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 14, color: fg),
          const SizedBox(width: 5),
          Flexible(
            child: Text(label, style: baseStyle, overflow: TextOverflow.ellipsis),
          ),
        ],
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({
    super.key,
    required this.label,
    required this.icon,
    required this.bg,
    required this.fg,
    required this.borderColor,
    required this.isMy,
  });

  final String label;
  final IconData icon;
  final Color bg;
  final Color fg;
  final Color borderColor;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    final highContrast = context.isHighContrast;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppRadius.pill),
        border: highContrast ? Border.all(color: borderColor, width: 1) : null,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 14, color: fg),
          const SizedBox(width: 4),
          Text(label, style: AppTypography.label(fg, myanmar: isMy)),
        ],
      ),
    );
  }
}

class _AccessibleChoiceChip extends StatelessWidget {
  const _AccessibleChoiceChip({
    super.key,
    required this.label,
    required this.icon,
    required this.selected,
    required this.onSelected,
  });

  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onSelected;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return ChoiceChip(
      avatar: Icon(
        selected ? Icons.check_circle_rounded : icon,
        size: 18,
        color: selected ? colors.accent : colors.textSecondary,
      ),
      label: Text(
        label,
        style: AppTypography.withMyanmarSafety(
          AppTypography.label(selected ? colors.accent : colors.textPrimary, myanmar: true),
        ),
      ),
      selected: selected,
      showCheckmark: false,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      onSelected: (_) => onSelected(),
    );
  }
}

class _InlineStatusBanner extends StatelessWidget {
  const _InlineStatusBanner({
    super.key,
    required this.message,
    required this.isError,
    required this.isMy,
    this.actionLabel,
    this.onAction,
    this.onDismiss,
  });

  final String message;
  final bool isError;
  final bool isMy;
  final String? actionLabel;
  final VoidCallback? onAction;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final bg = isError ? colors.dangerSoft : colors.successSoft;
    final fg = isError ? colors.danger : colors.success;
    final border = isError ? colors.dangerBorder : colors.successBorder;
    final icon = isError ? Icons.error_outline_rounded : Icons.check_circle_outline_rounded;

    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppRadius.control),
          border: Border.all(color: border),
        ),
        child: Row(
          children: <Widget>[
            Icon(icon, size: 18, color: fg),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(message, style: AppTypography.body(fg, myanmar: isMy)),
            ),
            if (actionLabel != null && onAction != null)
              TextButton(
                style: TextButton.styleFrom(
                  foregroundColor: fg,
                  minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                ),
                onPressed: onAction,
                child: Text(actionLabel!),
              ),
            if (onDismiss != null)
              IconButton(
                tooltip: isMy ? 'ပိတ်ရန်' : 'Dismiss',
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: onDismiss,
                icon: Icon(Icons.close_rounded, size: 18, color: fg),
              ),
          ],
        ),
      ),
    );
  }
}

String _extractMonogramInitials(String? fullName) {
  final trimmed = fullName?.trim();
  if (trimmed == null || trimmed.isEmpty) {
    return '';
  }
  final parts = trimmed.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList(growable: false);
  if (parts.isEmpty) return '';
  final latin = RegExp(r'[A-Za-z0-9]');
  final latinLetters = parts
      .map((p) => p.split('').firstWhere((ch) => latin.hasMatch(ch), orElse: () => ''))
      .where((c) => c.isNotEmpty)
      .toList(growable: false);
  if (latinLetters.length >= 2) {
    return '${latinLetters.first}${latinLetters.last}'.toUpperCase();
  }
  if (latinLetters.length == 1) {
    return latinLetters.first.toUpperCase();
  }
  return '';
}

String _friendlyApiError(PosApiException err, bool isMy) {
  if (err.code == 'PASSWORD_SESSION_REQUIRED' ||
      (err.statusCode == 403 && err.message.toLowerCase().contains('password'))) {
    return isMy
        ? 'ဤလုံခြုံရေးလုပ်ဆောင်ချက်အတွက် အီးမေးလ်နှင့် စကားဝှက်ဖြင့် ဝင်ရောက်ထားရန် လိုအပ်ပါသည် (ကောင်တာ PIN ဖြင့် မပြုလုပ်နိုင်ပါ)။'
        : 'This security action requires a password sign-in. Sign out and sign in with your email and password (not Counter PIN).';
  }
  if (err.code == 'INVALID_CURRENT_PASSWORD') {
    return isMy ? 'လက်ရှိစကားဝှက် မမှန်ကန်ပါ။' : 'Current password is incorrect.';
  }
  if (err.code == 'INVALID_MFA_CODE') {
    return isMy
        ? 'ဂဏန်း ၆ လုံး ကုဒ် မမှန်ကန်ပါ။ Authenticator အက်ပ်တွင် ပြန်စစ်၍ ထပ်ကြိုးစားပါ။'
        : 'Invalid 6-digit authenticator code. Check your app and try again.';
  }
  if (err.code == 'PASSWORD_UNCHANGED') {
    return isMy
        ? 'စကားဝှက်အသစ်သည် လက်ရှိစကားဝှက်နှင့် မတူညီရပါ။'
        : 'New password must be different from your current password.';
  }
  return err.message;
}
