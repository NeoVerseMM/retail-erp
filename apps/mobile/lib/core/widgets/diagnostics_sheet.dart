import 'dart:async';

import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../config/server_url_controller.dart';
import '../di/core_providers.dart';
import '../l10n/app_l10n.dart';
import 'app_bottom_sheet_scaffold.dart';
import 'app_button.dart';
import 'app_card.dart';
import 'app_feedback.dart';
import 'app_layout_primitives.dart';
import 'app_status_badge.dart';
import 'app_text_field.dart';

enum _LogFilter { all, errors, http }

Future<void> showDiagnosticsSheet(BuildContext context, {bool isReleaseMode = kReleaseMode}) {
  return showAppModalBottomSheet<void>(
    context: context,
    builder: (_) => DiagnosticsSheet(isReleaseMode: isReleaseMode),
  );
}

/// Navigates to the full-page Diagnostics / Support route when a [GoRouter] is
/// in scope, falling back to [showDiagnosticsSheet] in isolated test harnesses.
void openCustomerDiagnostics(
  BuildContext context, {
  bool isReleaseMode = kReleaseMode,
  bool authenticated = false,
}) {
  final router = GoRouter.maybeOf(context);
  if (router != null) {
    unawaited(
      router.push(authenticated ? '/portal/diagnostics' : '/diagnostics', extra: isReleaseMode),
    );
    return;
  }
  unawaited(showDiagnosticsSheet(context, isReleaseMode: isReleaseMode));
}

/// Navigates to the full-page local SQLite API Activity Logs route
/// (`/settings/api-logs`) when a [GoRouter] is in scope, falling back to a
/// standard Material route in isolated widget tests without a router.
void openCustomerApiLogs(BuildContext context) {
  final router = GoRouter.maybeOf(context);
  if (router != null) {
    unawaited(router.push('/settings/api-logs'));
    return;
  }
  final container = ProviderScope.containerOf(context, listen: false);
  final store = container.read(velaApiLogStoreProvider);
  final activeServerUrl = container.read(appConfigProvider).apiBaseUrl;
  unawaited(
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext routeContext) => VelaApiLogsScreen(
          store: store,
          activeServerUrl: activeServerUrl,
          isMyanmar: routeContext.isMyanmarLocale,
        ),
      ),
    ),
  );
}

/// Modal bottom sheet exposing runtime dev server URL overrides (`!isReleaseMode`),
/// `/api/v1/health` connectivity testing, and sanitized error/HTTP diagnostics logs.
/// In release builds (`isReleaseMode == true`), shows only safe customer support metadata
/// (app version, configured tenant code, and copyable latest `requestId`).
class DiagnosticsSheet extends StatelessWidget {
  const DiagnosticsSheet({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AppBottomSheetScaffold(
      title: isReleaseMode ? l10n.supportInfoTitle : l10n.diagnosticsTitle,
      enableSelectionArea: true,
      child: CustomerDiagnosticsBody(isReleaseMode: isReleaseMode),
    );
  }
}

/// Reusable Diagnostics / Support body shared by [CustomerDiagnosticsScreen]
/// and [DiagnosticsSheet].
class CustomerDiagnosticsBody extends ConsumerStatefulWidget {
  const CustomerDiagnosticsBody({super.key, this.isReleaseMode = kReleaseMode});

  final bool isReleaseMode;

  @override
  ConsumerState<CustomerDiagnosticsBody> createState() => _CustomerDiagnosticsBodyState();
}

class _CustomerDiagnosticsBodyState extends ConsumerState<CustomerDiagnosticsBody> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _urlController;
  bool _userEditedUrl = false;
  _LogFilter _filter = _LogFilter.all;
  String? _serverFeedback;
  String? _logFeedback;

  @override
  void initState() {
    super.initState();
    final initialUrl = ref.read(serverUrlControllerProvider).activeUrl;
    _urlController = TextEditingController(text: initialUrl);
  }

  @override
  void dispose() {
    _urlController.dispose();
    super.dispose();
  }

  Future<void> _saveUrl() async {
    final l10n = context.l10n;
    final form = _formKey.currentState;
    if (form == null || !form.validate()) {
      setState(() => _serverFeedback = null);
      return;
    }
    final normalized = normalizeDevServerUrl(_urlController.text);
    if (normalized == null) {
      return;
    }
    final ok = await ref.read(serverUrlControllerProvider.notifier).saveUrl(normalized);
    if (!mounted || !ok) {
      return;
    }
    _userEditedUrl = false;
    _urlController.text = normalized;
    setState(() {
      _serverFeedback = l10n.serverUrlSavedMessage;
    });
  }

  Future<void> _resetUrl() async {
    final l10n = context.l10n;
    await ref.read(serverUrlControllerProvider.notifier).resetUrl();
    if (!mounted) {
      return;
    }
    final activeUrl = ref.read(serverUrlControllerProvider).activeUrl;
    _userEditedUrl = false;
    _urlController.text = activeUrl;
    _formKey.currentState?.validate();
    setState(() {
      _serverFeedback = l10n.serverUrlResetMessage;
    });
  }

  Future<void> _testConnection() async {
    final form = _formKey.currentState;
    if (form == null || !form.validate()) {
      setState(() => _serverFeedback = null);
      return;
    }
    final normalized = normalizeDevServerUrl(_urlController.text);
    if (normalized == null) {
      return;
    }
    setState(() {
      _serverFeedback = null;
    });
    await ref
        .read(serverUrlControllerProvider.notifier)
        .testConnection(normalized, widget.isReleaseMode);
  }

  Future<void> _copyReferenceId(String requestId) async {
    final l10n = context.l10n;
    await Clipboard.setData(ClipboardData(text: requestId));
    if (!mounted) {
      return;
    }
    setState(() {
      _logFeedback = l10n.referenceIdCopiedMessage;
    });
    VelaToast.show(
      context,
      title: l10n.referenceIdCopiedMessage,
      tone: VelaStatusTone.success,
      isMyanmar: context.isMyanmarLocale,
    );
  }

  Future<void> _copyLogs(String activeServerUrl) async {
    final l10n = context.l10n;
    final text = ref.read(appLoggerProvider).exportPlainText(activeServerUrl: activeServerUrl);
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) {
      return;
    }
    setState(() {
      _logFeedback = l10n.logsCopiedMessage;
    });
    VelaToast.show(
      context,
      title: l10n.logsCopiedMessage,
      tone: VelaStatusTone.success,
      isMyanmar: context.isMyanmarLocale,
    );
  }

  void _clearLogs() {
    final l10n = context.l10n;
    ref.read(appLoggerProvider).clear();
    setState(() {
      _logFeedback = l10n.logsClearedMessage;
    });
  }

  String? _resolveLatestRequestId(List<AppLogEntry> entries) {
    for (var i = entries.length - 1; i >= 0; i--) {
      final candidate = entries[i].requestId;
      if (candidate != null && candidate.trim().isNotEmpty) {
        return candidate.trim();
      }
    }
    return ref.read(appLoggerProvider).latestRequestId;
  }

  Widget _buildReleaseSupportCard({
    required BuildContext context,
    required AppL10n l10n,
    required bool isMyanmar,
    required String appVersion,
    required String tenantCode,
    required String? latestRequestId,
  }) {
    final colors = context.appColors;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Semantics(
            header: true,
            child: Text(
              l10n.supportSummaryTitle,
              style: AppTypography.withMyanmarSafety(
                AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            l10n.supportSummaryDescription,
            style: AppTypography.withMyanmarSafety(
              AppTypography.helperText(colors.textSecondary, myanmar: isMyanmar),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            l10n.appVersionLabel,
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
            ),
          ),
          const SizedBox(height: 2),
          Text(appVersion, style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar)),
          const SizedBox(height: AppSpacing.sm),
          Text(
            l10n.configuredTenantCodeLabel,
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
            ),
          ),
          const SizedBox(height: 2),
          Text(tenantCode, style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar)),
          const SizedBox(height: AppSpacing.sm),
          Text(
            l10n.latestRequestIdLabel,
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(AppSpacing.sm),
            decoration: BoxDecoration(
              color: colors.surfaceSubtle,
              borderRadius: BorderRadius.circular(AppRadius.metricIcon),
              border: Border.all(color: colors.border, width: 1),
            ),
            child: Text(
              latestRequestId ?? l10n.noRecentRequestIdLabel,
              style: AppTypography.withMyanmarSafety(
                AppTypography.caption(
                  latestRequestId != null ? colors.textPrimary : colors.textMuted,
                  myanmar: isMyanmar,
                ),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          AppButton(
            label: l10n.copyReferenceIdLabel,
            icon: Icons.content_copy_outlined,
            variant: AppButtonVariant.secondary,
            fullWidth: true,
            onPressed: latestRequestId == null ? null : () => _copyReferenceId(latestRequestId),
          ),
          if (_logFeedback != null) ...<Widget>[
            const SizedBox(height: AppSpacing.sm),
            _DiagnosticsStatusBanner(isSuccess: true, title: _logFeedback!),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;
    final config = ref.watch(appConfigProvider);
    final entries = ref.watch(appLogEntriesProvider);

    if (widget.isReleaseMode) {
      final latestRequestId = _resolveLatestRequestId(entries);
      return Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          SizedBox(height: responsive.spacing(AppSpacing.sm)),
          _buildReleaseSupportCard(
            context: context,
            l10n: l10n,
            isMyanmar: isMyanmar,
            appVersion: config.appVersion,
            tenantCode: config.tenantCode,
            latestRequestId: latestRequestId,
          ),
        ],
      );
    }

    final serverState = ref.watch(serverUrlControllerProvider);

    if (!_userEditedUrl && serverState.isLoaded && _urlController.text != serverState.activeUrl) {
      _urlController.text = serverState.activeUrl;
    }

    final errorCount = entries.where((e) => e.isErrorEntry).length;
    final httpCount = entries.where((e) => e.isHttpEntry).length;
    final filtered = switch (_filter) {
      _LogFilter.all => entries,
      _LogFilter.errors => entries.where((e) => e.isErrorEntry).toList(growable: false),
      _LogFilter.http => entries.where((e) => e.isHttpEntry).toList(growable: false),
    };
    final newestFirst = filtered.reversed.toList(growable: false);

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (!widget.isReleaseMode) ...<Widget>[
          SizedBox(height: responsive.spacing(AppSpacing.sm)),
          AppCard(
            padding: EdgeInsets.all(responsive.cardPadding),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                AppResponsiveHeader(
                  rowCrossAxisAlignment: CrossAxisAlignment.center,
                  leading: Semantics(
                    header: true,
                    child: Text(
                      l10n.serverConnectionTitle,
                      style: AppTypography.sectionTitle(
                        colors.textPrimary,
                        myanmar: isMyanmar,
                      ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
                    ),
                  ),
                  trailing: AppStatusBadge(
                    label: serverState.isOverridden ? l10n.customUrlBadge : l10n.defaultUrlBadge,
                    icon: serverState.isOverridden ? Icons.edit_outlined : Icons.link_outlined,
                    tone: serverState.isOverridden ? AppStatusTone.info : AppStatusTone.neutral,
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  '${l10n.activeServerUrlLabel}:',
                  style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                ),
                const SizedBox(height: 2),
                Text(
                  serverState.activeUrl,
                  style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  '${l10n.configuredTenantCodeLabel}: ${config.tenantCode}',
                  style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  l10n.serverUrlLanHelper,
                  style: AppTypography.helperText(colors.textSecondary, myanmar: isMyanmar),
                ),
                const SizedBox(height: AppSpacing.md),
                Form(
                  key: _formKey,
                  child: AppTextField(
                    label: l10n.serverUrlInputLabel,
                    hintText: l10n.serverUrlHint,
                    controller: _urlController,
                    enabled: !serverState.isTesting,
                    keyboardType: TextInputType.url,
                    textInputAction: TextInputAction.done,
                    prefixIcon: const Icon(Icons.dns_outlined),
                    validator: (value) => normalizeDevServerUrl(value ?? '') == null
                        ? l10n.serverUrlInvalidError
                        : null,
                    onChanged: (_) {
                      _userEditedUrl = true;
                      if (_serverFeedback != null) {
                        setState(() {
                          _serverFeedback = null;
                        });
                      }
                    },
                    onFieldSubmitted: (_) => _saveUrl(),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                Wrap(
                  spacing: AppSpacing.sm,
                  runSpacing: AppSpacing.sm,
                  children: <Widget>[
                    AppButton(
                      label: l10n.saveLabel,
                      icon: Icons.save_outlined,
                      onPressed: serverState.isTesting ? null : _saveUrl,
                    ),
                    AppButton(
                      label: l10n.testConnectionLabel,
                      icon: Icons.network_check_outlined,
                      variant: AppButtonVariant.secondary,
                      isLoading: serverState.isTesting,
                      onPressed: _testConnection,
                    ),
                    AppButton(
                      label: l10n.resetLabel,
                      icon: Icons.restart_alt_outlined,
                      variant: AppButtonVariant.ghost,
                      onPressed: (!serverState.isTesting && serverState.isOverridden)
                          ? _resetUrl
                          : null,
                    ),
                  ],
                ),
                if (_serverFeedback != null) ...<Widget>[
                  const SizedBox(height: AppSpacing.sm),
                  _DiagnosticsStatusBanner(
                    isSuccess: true,
                    title: _serverFeedback!,
                    detail: serverState.activeUrl,
                  ),
                ],
                if (serverState.lastTestResult != null) ...<Widget>[
                  const SizedBox(height: AppSpacing.sm),
                  _DiagnosticsStatusBanner(
                    isSuccess: serverState.lastTestResult!.ok,
                    title: serverState.lastTestResult!.ok
                        ? '${l10n.connectionSuccessLabel} (${serverState.lastTestResult!.latencyMs} ms)'
                        : l10n.connectionFailedLabel,
                    detail: serverState.lastTestResult!.detail,
                  ),
                ],
              ],
            ),
          ),
        ],
        SizedBox(height: responsive.sectionGap),
        AppButton(
          key: const ValueKey<String>('customer-diagnostics-api-logs-button'),
          label: l10n.apiActivityLogsLabel,
          icon: Icons.history_rounded,
          variant: AppButtonVariant.secondary,
          compact: true,
          fullWidth: true,
          onPressed: () => openCustomerApiLogs(context),
        ),
        SizedBox(height: responsive.sectionGap),
        AppResponsiveHeader(
          rowCrossAxisAlignment: CrossAxisAlignment.center,
          leading: Semantics(
            header: true,
            child: Text(
              '${l10n.errorAndNetworkLogsTitle} (${filtered.length})',
              style: AppTypography.sectionTitle(
                colors.textPrimary,
                myanmar: isMyanmar,
              ).copyWith(fontSize: context.velaFont(16, min: 14, max: 19)),
            ),
          ),
          trailing: Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: <Widget>[
              AppButton(
                label: l10n.copyLogsLabel,
                icon: Icons.copy_all_outlined,
                variant: AppButtonVariant.secondary,
                onPressed: () => _copyLogs(serverState.activeUrl),
              ),
              AppButton(
                label: l10n.clearLogsLabel,
                icon: Icons.delete_outline,
                variant: AppButtonVariant.ghost,
                onPressed: entries.isEmpty ? null : _clearLogs,
              ),
            ],
          ),
        ),
        if (_logFeedback != null) ...<Widget>[
          const SizedBox(height: AppSpacing.sm),
          _DiagnosticsStatusBanner(isSuccess: true, title: _logFeedback!),
        ],
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: <Widget>[
            FilterChip(
              label: Text('${l10n.logFilterAll} (${entries.length})'),
              selected: _filter == _LogFilter.all,
              onSelected: (_) => setState(() => _filter = _LogFilter.all),
            ),
            FilterChip(
              label: Text('${l10n.logFilterErrors} ($errorCount)'),
              selected: _filter == _LogFilter.errors,
              onSelected: (_) => setState(() => _filter = _LogFilter.errors),
            ),
            FilterChip(
              label: Text('${l10n.logFilterHttp} ($httpCount)'),
              selected: _filter == _LogFilter.http,
              onSelected: (_) => setState(() => _filter = _LogFilter.http),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        if (newestFirst.isEmpty)
          AppEmptyState(
            icon: Icons.receipt_long_outlined,
            title: l10n.noLogsTitle,
            message: l10n.noLogsMessage,
          )
        else
          ListView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            padding: EdgeInsets.zero,
            itemCount: newestFirst.length,
            itemBuilder: (context, index) => Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: _LogEntryCard(entry: newestFirst[index]),
            ),
          ),
      ],
    );
  }
}

class _DiagnosticsStatusBanner extends StatelessWidget {
  const _DiagnosticsStatusBanner({required this.isSuccess, required this.title, this.detail});

  final bool isSuccess;
  final String title;
  final String? detail;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final bg = isSuccess ? colors.successSoft : colors.dangerSoft;
    final fg = isSuccess ? colors.success : colors.danger;
    final border = isSuccess ? colors.successBorder : colors.dangerBorder;
    final icon = isSuccess ? Icons.check_circle_outline : Icons.error_outline;

    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppRadius.control),
          border: Border.all(color: border, width: 1),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Icon(icon, size: 18, color: fg),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(title, style: AppTypography.bodyStrong(fg, myanmar: isMyanmar)),
                  if (detail != null && detail!.trim().isNotEmpty) ...<Widget>[
                    const SizedBox(height: 2),
                    Text(
                      detail!,
                      style: AppTypography.caption(colors.textPrimary, myanmar: isMyanmar),
                    ),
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

class _LogEntryCard extends StatelessWidget {
  const _LogEntryCard({required this.entry});

  final AppLogEntry entry;

  AppStatusBadge _badgeForLevel(AppLogLevel level) => switch (level) {
    AppLogLevel.error => const AppStatusBadge(
      label: 'Error',
      icon: Icons.error_outline,
      tone: AppStatusTone.danger,
    ),
    AppLogLevel.warn => const AppStatusBadge(
      label: 'Warn',
      icon: Icons.warning_amber_rounded,
      tone: AppStatusTone.warning,
    ),
    AppLogLevel.info => const AppStatusBadge(
      label: 'Info',
      icon: Icons.info_outline,
      tone: AppStatusTone.info,
    ),
    AppLogLevel.debug => const AppStatusBadge(
      label: 'Debug',
      icon: Icons.terminal_outlined,
      tone: AppStatusTone.neutral,
    ),
  };

  String _formatTimestamp(DateTime dt) {
    final local = dt.toLocal();
    final hh = local.hour.toString().padLeft(2, '0');
    final mm = local.minute.toString().padLeft(2, '0');
    final ss = local.second.toString().padLeft(2, '0');
    final ms = local.millisecond.toString().padLeft(3, '0');
    return '$hh:$mm:$ss.$ms';
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final metaParts = <String>[
      if (entry.method != null) entry.method!,
      if (entry.statusCode != null) 'HTTP ${entry.statusCode}',
      if (entry.durationMs != null) '${entry.durationMs} ms',
    ];

    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          AppResponsiveHeader(
            rowCrossAxisAlignment: CrossAxisAlignment.center,
            leading: Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.xs,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                _badgeForLevel(entry.level),
                Text(
                  '[${entry.tag}]',
                  style: AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
                ),
              ],
            ),
            trailing: Text(
              _formatTimestamp(entry.timestamp),
              style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            entry.message,
            style: AppTypography.withMyanmarSafety(
              AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
            ),
          ),
          if (metaParts.isNotEmpty) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            Text(
              metaParts.join(' • '),
              style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
            ),
          ],
          if (entry.url != null) ...<Widget>[
            const SizedBox(height: 2),
            Text(
              entry.url!,
              style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
            ),
          ],
          if (entry.requestId != null) ...<Widget>[
            const SizedBox(height: 2),
            Text(
              'req: ${entry.requestId!}',
              style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
            ),
          ],
          if (entry.errorType != null || entry.errorDetail != null) ...<Widget>[
            const SizedBox(height: AppSpacing.sm),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.sm),
              decoration: BoxDecoration(
                color: colors.surfaceSubtle,
                borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                border: Border.all(color: colors.border, width: 1),
              ),
              child: Text(
                <String>[
                  if (entry.errorType != null) '[${entry.errorType!}]',
                  if (entry.errorDetail != null) entry.errorDetail!,
                ].join(' '),
                style: AppTypography.withMyanmarSafety(
                  AppTypography.caption(
                    entry.level == AppLogLevel.error ? colors.danger : colors.textPrimary,
                    myanmar: isMyanmar,
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
