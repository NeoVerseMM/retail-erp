import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../dialogs/vela_dialogs.dart';
import '../enums/vela_enums.dart';
import '../logging/vela_api_log_store.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'vela_button.dart';
import 'vela_card.dart';
import 'vela_feedback.dart';
import 'vela_loading.dart';
import 'vela_metric_strip.dart';
import 'vela_search_field.dart';
import 'vela_segmented_control.dart';
import 'vela_status_badge.dart';

/// User-friendly local SQLite API Activity Logs viewer shared by **Vela** and
/// **Vela POS** (`ADR-0023` & `ADR-0027`, zero `BackdropFilter`).
///
/// Presents persisted API calls with human-readable action names, status badges,
/// latency timings, copyable `requestId`s, search & status filters, sanitized
/// JSON request/response inspection, and explicit manual Refresh / Copy / Clear
/// actions.
class VelaApiLogsScreen extends StatefulWidget {
  const VelaApiLogsScreen({
    super.key,
    required this.store,
    this.activeServerUrl,
    this.isMyanmar = false,
    this.showAppBar = true,
  });

  final VelaApiLogStore store;
  final String? activeServerUrl;
  final bool isMyanmar;
  final bool showAppBar;

  @override
  State<VelaApiLogsScreen> createState() => _VelaApiLogsScreenState();
}

class _VelaApiLogsScreenState extends State<VelaApiLogsScreen> {
  final TextEditingController _searchController = TextEditingController();
  VelaApiLogFilter _filter = VelaApiLogFilter.all;
  String _search = '';
  bool _isLoading = true;
  List<VelaApiLogRecord> _records = const <VelaApiLogRecord>[];
  VelaApiLogStats _stats = const VelaApiLogStats();

  @override
  void initState() {
    super.initState();
    unawaited(_loadLogs());
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadLogs() async {
    setState(() => _isLoading = true);
    final results = await Future.wait<Object>(<Future<Object>>[
      widget.store.query(filter: _filter, search: _search),
      widget.store.getStats(),
    ]);
    if (!mounted) return;
    setState(() {
      _records = results[0] as List<VelaApiLogRecord>;
      _stats = results[1] as VelaApiLogStats;
      _isLoading = false;
    });
  }

  Future<void> _copyReport() async {
    final report = await widget.store.exportReadableReport(activeServerUrl: widget.activeServerUrl);
    await Clipboard.setData(ClipboardData(text: report));
    if (!mounted) return;
    VelaToast.show(
      context,
      title: widget.isMyanmar ? 'API မှတ်တမ်း ကူးယူပြီးပါပြီ' : 'API report copied',
      description: widget.isMyanmar
          ? 'လျှို့ဝှက်အချက်အလက်များ ဖယ်ရှားပြီးသားဖြစ်ပါသည်'
          : 'Sanitized report copied to clipboard.',
      tone: VelaStatusTone.success,
      isMyanmar: widget.isMyanmar,
    );
  }

  Future<void> _confirmClear() async {
    final confirmed = await showVelaConfirmDialog(
      context: context,
      title: widget.isMyanmar ? 'API မှတ်တမ်းများ ဖျက်မည်လား?' : 'Clear API logs?',
      message: widget.isMyanmar
          ? 'စက်တွင်းသိမ်းဆည်းထားသော API လှုပ်ရှားမှုမှတ်တမ်းအားလုံးကို ဖျက်ပစ်မည်ဖြစ်ပါသည်။'
          : 'This removes all locally saved API activity logs on this device.',
      confirmLabel: widget.isMyanmar ? 'ဖျက်မည်' : 'Clear Logs',
      cancelLabel: widget.isMyanmar ? 'မလုပ်တော့ပါ' : 'Cancel',
      tone: VelaDialogTone.danger,
      isMyanmar: widget.isMyanmar,
    );
    if (confirmed != true || !mounted) return;
    await widget.store.clear();
    await _loadLogs();
    if (!mounted) return;
    VelaToast.show(
      context,
      title: widget.isMyanmar ? 'မှတ်တမ်းများ ရှင်းလင်းပြီးပါပြီ' : 'API logs cleared',
      tone: VelaStatusTone.info,
      isMyanmar: widget.isMyanmar,
    );
  }

  void _openRecordDetail(VelaApiLogRecord record) {
    final isMy = widget.isMyanmar || context.isMyanmarLocale;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
      builder: (BuildContext sheetCtx) => _ApiLogDetailSheet(record: record, isMyanmar: isMy),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isMy = widget.isMyanmar || context.isMyanmarLocale;

    final Widget content = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: EdgeInsets.fromLTRB(
            responsive.pagePadding,
            AppSpacing.sm,
            responsive.pagePadding,
            AppSpacing.xs,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              VelaMetricStrip(
                isMyanmar: isMy,
                items: <VelaMetricItem>[
                  VelaMetricItem(
                    label: isMy ? 'စုစုပေါင်း' : 'Total',
                    value: '${_stats.total}',
                    icon: Icons.history_rounded,
                  ),
                  VelaMetricItem(
                    label: isMy ? 'အောင်မြင်' : 'Success',
                    value: '${_stats.successCount}',
                    tone: VelaStatusTone.success,
                  ),
                  VelaMetricItem(
                    label: isMy ? 'အမှားများ' : 'Errors',
                    value: '${_stats.errorCount}',
                    tone: _stats.errorCount > 0 ? VelaStatusTone.danger : VelaStatusTone.neutral,
                  ),
                  VelaMetricItem(
                    label: isMy ? 'ပျမ်းမျှ' : 'Avg Speed',
                    value: _stats.avgDurationMs > 0 ? '${_stats.avgDurationMs}' : '—',
                    unitSuffix: _stats.avgDurationMs > 0 ? 'ms' : null,
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.sm),
              VelaSearchField(
                fieldKey: const ValueKey<String>('vela-api-logs-search'),
                controller: _searchController,
                hintText: isMy
                    ? 'လုပ်ဆောင်ချက်၊ Endpoint သို့မဟုတ် Request ID ရှာပါ...'
                    : 'Search action, endpoint, status, or Request ID...',
                isMyanmar: isMy,
                onChanged: (String value) {
                  _search = value;
                  unawaited(_loadLogs());
                },
                onClear: () {
                  _search = '';
                  unawaited(_loadLogs());
                },
              ),
              const SizedBox(height: AppSpacing.sm),
              VelaSegmentedControl<VelaApiLogFilter>(
                key: const ValueKey<String>('vela-api-logs-filter'),
                selectedValue: _filter,
                isMyanmar: isMy,
                options: <VelaSegmentOption<VelaApiLogFilter>>[
                  VelaSegmentOption<VelaApiLogFilter>(
                    value: VelaApiLogFilter.all,
                    label: isMy ? 'အားလုံး' : 'All',
                  ),
                  VelaSegmentOption<VelaApiLogFilter>(
                    value: VelaApiLogFilter.errors,
                    label: isMy ? 'အမှား' : 'Errors',
                  ),
                  VelaSegmentOption<VelaApiLogFilter>(
                    value: VelaApiLogFilter.success,
                    label: isMy ? 'အောင်မြင်' : 'Success',
                  ),
                  VelaSegmentOption<VelaApiLogFilter>(
                    value: VelaApiLogFilter.slow,
                    label: isMy ? 'နှေးကွေး' : 'Slow',
                  ),
                ],
                onChanged: (VelaApiLogFilter next) {
                  setState(() => _filter = next);
                  unawaited(_loadLogs());
                },
              ),
            ],
          ),
        ),
        Expanded(
          child: _isLoading
              ? Padding(
                  padding: EdgeInsets.all(responsive.pagePadding),
                  child: const VelaListSkeleton(itemCount: 5),
                )
              : _records.isEmpty
              ? Center(
                  child: Padding(
                    padding: EdgeInsets.all(responsive.pagePadding),
                    child: VelaEmptyState(
                      icon: Icons.receipt_long_outlined,
                      title: isMy ? 'API မှတ်တမ်း မရှိသေးပါ' : 'No API activity recorded yet',
                      subtitle: isMy
                          ? 'ဆာဗာနှင့် ချိတ်ဆက်လုပ်ဆောင်မှုများကို ဤနေရာတွင် အလိုအလျောက် မှတ်တမ်းတင်ပေးမည်။'
                          : 'Requests and responses will appear here in a clean, readable format.',
                      isMyanmar: isMy,
                    ),
                  ),
                )
              : ListView.separated(
                  padding: EdgeInsets.fromLTRB(
                    responsive.pagePadding,
                    AppSpacing.xs,
                    responsive.pagePadding,
                    MediaQuery.paddingOf(context).bottom + AppSpacing.xl,
                  ),
                  itemCount: _records.length,
                  separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.xs + 2),
                  itemBuilder: (BuildContext ctx, int index) {
                    final record = _records[index];
                    return _ApiLogListCard(
                      record: record,
                      isMyanmar: isMy,
                      onTap: () => _openRecordDetail(record),
                    );
                  },
                ),
        ),
      ],
    );

    if (!widget.showAppBar) {
      return content;
    }

    return Scaffold(
      backgroundColor: colors.canvas,
      appBar: AppBar(
        title: Text(
          isMy ? 'API လှုပ်ရှားမှု မှတ်တမ်း' : 'API Activity Logs',
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
        ),
        actions: <Widget>[
          IconButton(
            key: const ValueKey<String>('vela-api-logs-refresh'),
            tooltip: isMy ? 'ပြန်လည်ဖတ်မည်' : 'Refresh logs',
            onPressed: _loadLogs,
            icon: const Icon(Icons.refresh_rounded),
          ),
          IconButton(
            key: const ValueKey<String>('vela-api-logs-copy'),
            tooltip: isMy ? 'မှတ်တမ်း ကူးယူမည်' : 'Copy sanitized report',
            onPressed: _records.isEmpty ? null : _copyReport,
            icon: const Icon(Icons.copy_all_rounded),
          ),
          IconButton(
            key: const ValueKey<String>('vela-api-logs-clear'),
            tooltip: isMy ? 'မှတ်တမ်း ဖျက်မည်' : 'Clear logs',
            onPressed: _stats.total == 0 ? null : _confirmClear,
            icon: Icon(Icons.delete_outline_rounded, color: colors.danger),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: VelaConstants.maxShellContentWidth),
            child: content,
          ),
        ),
      ),
    );
  }
}

class _ApiLogListCard extends StatelessWidget {
  const _ApiLogListCard({required this.record, required this.isMyanmar, required this.onTap});

  final VelaApiLogRecord record;
  final bool isMyanmar;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final title = isMyanmar
        ? VelaApiLogFormatter.friendlyTitle(record.method, record.endpointPath, isMyanmar: true)
        : record.friendlyTitle;
    final ({String label, VelaStatusTone tone}) statusBadge = _statusMeta(record, isMyanmar);
    final Color methodColor = switch (record.method.toUpperCase()) {
      'POST' => colors.accent,
      'PATCH' || 'PUT' => colors.warning,
      'DELETE' => colors.danger,
      _ => colors.success,
    };

    return VelaCard(
      onTap: onTap,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: methodColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(AppRadius.xs),
                ),
                child: Text(
                  record.method.toUpperCase(),
                  style: AppTypography.label(methodColor).copyWith(fontSize: 10.5),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.bodyStrong(
                    colors.textPrimary,
                    myanmar: isMyanmar,
                  ).copyWith(fontSize: 13.5),
                ),
              ),
              const SizedBox(width: 6),
              VelaStatusBadge(
                label: statusBadge.label,
                tone: statusBadge.tone,
                compact: true,
                isMyanmar: isMyanmar,
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  record.endpointPath,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.caption(colors.textMuted).copyWith(fontSize: 11.5),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '${record.durationMs != null ? '${record.durationMs} ms · ' : ''}${_formatClock(record.timestamp)}',
                style: AppTypography.caption(colors.textMuted)
                    .copyWith(fontSize: 11, fontFeatures: AppTypography.tabularFeatures),
              ),
            ],
          ),
          if (record.errorMessage != null && record.errorMessage!.isNotEmpty) ...<Widget>[
            const SizedBox(height: 4),
            Text(
              record.errorMessage!,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.caption(
                colors.danger,
                myanmar: isMyanmar,
              ).copyWith(fontSize: 11.5),
            ),
          ],
        ],
      ),
    );
  }
}

class _ApiLogDetailSheet extends StatelessWidget {
  const _ApiLogDetailSheet({required this.record, required this.isMyanmar});

  final VelaApiLogRecord record;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final statusBadge = _statusMeta(record, isMyanmar);
    final title = isMyanmar
        ? VelaApiLogFormatter.friendlyTitle(record.method, record.endpointPath, isMyanmar: true)
        : record.friendlyTitle;

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.72,
      minChildSize: 0.45,
      maxChildSize: 0.94,
      builder: (BuildContext ctx, ScrollController scrollController) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.sm,
            AppSpacing.lg,
            AppSpacing.lg,
          ),
          child: Column(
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
              const SizedBox(height: AppSpacing.sm),
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      title,
                      style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
                    ),
                  ),
                  VelaStatusBadge(
                    label: statusBadge.label,
                    tone: statusBadge.tone,
                    compact: true,
                    isMyanmar: isMyanmar,
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.sm),
              Expanded(
                child: ListView(
                  controller: scrollController,
                  children: <Widget>[
                    _DetailKv(
                      label: isMyanmar ? 'Endpoint' : 'Endpoint',
                      value: '${record.method} ${record.endpointPath}',
                    ),
                    _DetailKv(
                      label: isMyanmar ? 'အချိန်' : 'Timestamp',
                      value: record.timestamp.toLocal().toString().split('.').first,
                    ),
                    if (record.durationMs != null)
                      _DetailKv(
                        label: isMyanmar ? 'ကြာချိန်' : 'Response Time',
                        value: '${record.durationMs} ms',
                      ),
                    if (record.errorCode != null && record.errorCode!.isNotEmpty)
                      _DetailKv(
                        label: isMyanmar ? 'အမှားကုဒ်' : 'Error Code',
                        value: record.errorCode!,
                      ),
                    if (record.requestId != null && record.requestId!.isNotEmpty)
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: _DetailKv(label: 'Request ID', value: record.requestId!),
                          ),
                          VelaButton(
                            label: isMyanmar ? 'ကူးယူ' : 'Copy',
                            size: VelaButtonSize.compact,
                            variant: VelaButtonVariant.tonal,
                            icon: Icons.copy_rounded,
                            onPressed: () {
                              unawaited(Clipboard.setData(ClipboardData(text: record.requestId!)));
                              VelaToast.show(
                                context,
                                title: isMyanmar ? 'Request ID ကူးယူပြီး' : 'Request ID copied',
                                tone: VelaStatusTone.success,
                                isMyanmar: isMyanmar,
                              );
                            },
                          ),
                        ],
                      ),
                    if (record.errorMessage != null && record.errorMessage!.isNotEmpty) ...<Widget>[
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        isMyanmar ? 'အမှားအသေးစိတ်' : 'Error Message',
                        style: AppTypography.label(colors.danger, myanmar: isMyanmar),
                      ),
                      const SizedBox(height: 4),
                      _CodeBlock(text: record.errorMessage!, borderColor: colors.dangerBorder),
                    ],
                    if (record.requestPreview != null &&
                        record.requestPreview!.isNotEmpty) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        isMyanmar
                            ? 'ပေးပို့သော အချက်အလက် (Sanitized)'
                            : 'Request Payload (Sanitized)',
                        style: AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
                      ),
                      const SizedBox(height: 4),
                      _CodeBlock(text: record.requestPreview!),
                    ],
                    if (record.responsePreview != null &&
                        record.responsePreview!.isNotEmpty) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        isMyanmar
                            ? 'ပြန်လည်ရရှိသော အချက်အလက် (Sanitized)'
                            : 'Response Summary (Sanitized)',
                        style: AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
                      ),
                      const SizedBox(height: 4),
                      _CodeBlock(text: record.responsePreview!),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DetailKv extends StatelessWidget {
  const _DetailKv({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(label, style: AppTypography.caption(colors.textMuted).copyWith(fontSize: 11)),
          const SizedBox(height: 1),
          SelectableText(
            value,
            style: AppTypography.bodyStrong(colors.textPrimary).copyWith(fontSize: 13),
          ),
        ],
      ),
    );
  }
}

class _CodeBlock extends StatelessWidget {
  const _CodeBlock({required this.text, this.borderColor});

  final String text;
  final Color? borderColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.sm),
        border: Border.all(color: borderColor ?? colors.border),
      ),
      child: SelectableText(
        text,
        style: TextStyle(
          fontFamily: 'monospace',
          fontSize: 11.5,
          height: 1.45,
          color: colors.textPrimary,
        ),
      ),
    );
  }
}

({String label, VelaStatusTone tone}) _statusMeta(VelaApiLogRecord record, bool isMyanmar) {
  if (record.isOffline) {
    return (label: isMyanmar ? 'အော့ဖ်လိုင်း' : 'Offline', tone: VelaStatusTone.warning);
  }
  final code = record.statusCode;
  if (code == null) {
    return record.isError
        ? (label: isMyanmar ? 'အမှား' : 'Error', tone: VelaStatusTone.danger)
        : (label: 'OK', tone: VelaStatusTone.success);
  }
  if (code >= 200 && code < 300) {
    return (label: '$code OK', tone: VelaStatusTone.success);
  }
  if (code >= 400 && code < 500) {
    return (label: '$code', tone: VelaStatusTone.warning);
  }
  return (label: '$code', tone: VelaStatusTone.danger);
}

String _formatClock(DateTime dt) {
  final local = dt.toLocal();
  String two(int v) => v.toString().padLeft(2, '0');
  return '${two(local.hour)}:${two(local.minute)}:${two(local.second)}';
}
