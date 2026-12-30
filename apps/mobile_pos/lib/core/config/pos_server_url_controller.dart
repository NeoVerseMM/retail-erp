import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import 'pos_app_config.dart';

const String posDevServerUrlPrefsKey = 'velapos_dev_api_base_url';

/// Synchronously preloaded dev API base URL populated in `main()` before `runApp`
/// so frame 0 (`posAppConfigProvider` & `posApiClientProvider`) immediately targets
/// the saved LAN IP before `StaffAuthController.build()` calls `restoreSession()`.
final preloadedPosServerUrlProvider = Provider<String?>((ref) => null);

String? normalizePosDevServerUrl(String raw) {
  final trimmed = raw.trim().replaceAll(RegExp(r'/+$'), '');
  if (trimmed.isEmpty) return null;
  final uri = Uri.tryParse(trimmed);
  if (uri == null || !uri.hasScheme || !uri.hasAuthority) return null;
  final scheme = uri.scheme.toLowerCase();
  if (scheme != 'http' && scheme != 'https') return null;
  if (uri.host.trim().isEmpty || uri.userInfo.isNotEmpty) return null;
  if (uri.hasPort && (uri.port <= 0 || uri.port > 65535)) return null;
  final cleanPath = uri.path.replaceAll(RegExp(r'/+$'), '');
  return Uri(
    scheme: scheme,
    host: uri.host,
    port: uri.hasPort ? uri.port : null,
    path: cleanPath,
  ).toString();
}

/// Resolves active POS API base URL while strictly locking release builds to compile-time config.
String resolveEffectivePosServerUrl({
  required String defaultUrl,
  String? savedOverrideUrl,
  bool isReleaseMode = kReleaseMode,
}) {
  if (isReleaseMode) {
    return defaultUrl;
  }
  final normalizedOverride = savedOverrideUrl == null
      ? null
      : normalizePosDevServerUrl(savedOverrideUrl);
  return normalizedOverride ?? defaultUrl;
}

@immutable
class PosServerUrlState {
  const PosServerUrlState({
    required this.activeUrl,
    required this.defaultUrl,
    this.isOverridden = false,
    this.isLoaded = false,
    this.isTesting = false,
    this.lastTestOk,
    this.lastTestMessage,
  });

  final String activeUrl;
  final String defaultUrl;
  final bool isOverridden;
  final bool isLoaded;
  final bool isTesting;
  final bool? lastTestOk;
  final String? lastTestMessage;

  PosServerUrlState copyWith({
    String? activeUrl,
    bool? isOverridden,
    bool? isLoaded,
    bool? isTesting,
    bool? lastTestOk,
    String? lastTestMessage,
    bool clearTest = false,
  }) => PosServerUrlState(
    activeUrl: activeUrl ?? this.activeUrl,
    defaultUrl: defaultUrl,
    isOverridden: isOverridden ?? this.isOverridden,
    isLoaded: isLoaded ?? this.isLoaded,
    isTesting: isTesting ?? this.isTesting,
    lastTestOk: clearTest ? null : (lastTestOk ?? this.lastTestOk),
    lastTestMessage: clearTest ? null : (lastTestMessage ?? this.lastTestMessage),
  );
}

class PosServerUrlController extends Notifier<PosServerUrlState> {
  @override
  PosServerUrlState build() {
    final defaultUrl = PosAppConfig.fromEnvironment().apiBaseUrl;
    if (kReleaseMode) {
      return PosServerUrlState(
        activeUrl: defaultUrl,
        defaultUrl: defaultUrl,
        isOverridden: false,
        isLoaded: true,
      );
    }

    final preloaded = ref.watch(preloadedPosServerUrlProvider);
    final resolved = resolveEffectivePosServerUrl(
      defaultUrl: defaultUrl,
      savedOverrideUrl: preloaded,
      isReleaseMode: false,
    );
    if (preloaded == null) {
      Future<void>.microtask(_hydrate);
    }
    return PosServerUrlState(
      activeUrl: resolved,
      defaultUrl: defaultUrl,
      isOverridden: resolved != defaultUrl,
      isLoaded: preloaded != null,
    );
  }

  Future<void> _hydrate() async {
    if (kReleaseMode) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(posDevServerUrlPrefsKey);
      final resolved = resolveEffectivePosServerUrl(
        defaultUrl: state.defaultUrl,
        savedOverrideUrl: saved,
        isReleaseMode: false,
      );
      if (ref.mounted && (resolved != state.activeUrl || !state.isLoaded)) {
        state = state.copyWith(
          activeUrl: resolved,
          isOverridden: resolved != state.defaultUrl,
          isLoaded: true,
        );
      }
    } catch (_) {
      // Keep build default if SharedPreferences is unavailable.
      if (ref.mounted && !state.isLoaded) {
        state = state.copyWith(isLoaded: true);
      }
    }
  }

  Future<bool> saveUrl(String raw) async {
    if (kReleaseMode) return false;
    final normalized = normalizePosDevServerUrl(raw);
    if (normalized == null) return false;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (normalized == state.defaultUrl) {
        await prefs.remove(posDevServerUrlPrefsKey);
      } else {
        await prefs.setString(posDevServerUrlPrefsKey, normalized);
      }
    } catch (_) {
      // Allow in-memory override even if persistence fails.
    }
    if (!ref.mounted) return false;
    state = state.copyWith(
      activeUrl: normalized,
      isOverridden: normalized != state.defaultUrl,
      isLoaded: true,
      clearTest: true,
    );
    return true;
  }

  Future<void> resetUrl() async {
    if (kReleaseMode) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(posDevServerUrlPrefsKey);
    } catch (_) {}
    if (!ref.mounted) return;
    state = state.copyWith(
      activeUrl: state.defaultUrl,
      isOverridden: false,
      isLoaded: true,
      clearTest: true,
    );
  }

  Future<bool> testConnection(String candidateRaw) async {
    final normalized = kReleaseMode ? state.activeUrl : normalizePosDevServerUrl(candidateRaw);
    if (normalized == null) {
      state = state.copyWith(
        isTesting: false,
        lastTestOk: false,
        lastTestMessage: 'Enter a valid http:// or https:// URL first.',
      );
      return false;
    }

    state = state.copyWith(isTesting: true, clearTest: true);
    final dio = Dio(
      BaseOptions(
        baseUrl: normalized,
        connectTimeout: const Duration(seconds: 5),
        receiveTimeout: const Duration(seconds: 5),
        headers: const <String, Object?>{
          'Accept': 'application/json',
          'x-client-platform': 'mobile',
        },
      ),
    );
    final watch = Stopwatch()..start();
    try {
      final res = await dio.get<dynamic>('/api/v1/health');
      watch.stop();
      final status = res.statusCode ?? 200;
      final ok = status >= 200 && status < 300;
      if (ref.mounted) {
        state = state.copyWith(
          isTesting: false,
          lastTestOk: ok,
          lastTestMessage: ok
              ? 'Connected · HTTP $status (${watch.elapsedMilliseconds} ms)'
              : 'Unexpected HTTP $status',
        );
      }
      return ok;
    } catch (err) {
      watch.stop();
      if (ref.mounted) {
        state = state.copyWith(
          isTesting: false,
          lastTestOk: false,
          lastTestMessage: 'Unable to reach $normalized (${watch.elapsedMilliseconds} ms)',
        );
      }
      return false;
    } finally {
      dio.close();
    }
  }
}

final posServerUrlControllerProvider = NotifierProvider<PosServerUrlController, PosServerUrlState>(
  PosServerUrlController.new,
);

/// Clean modal bottom sheet allowing developers to configure & test a local LAN
/// backend IP (`http://192.168.x.x:4000`) in non-release debug builds.
Future<void> showPosDevServerSheet(BuildContext context) {
  if (kReleaseMode) return Future<void>.value();
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (_) => const _PosDevServerSheet(),
  );
}

class _PosDevServerSheet extends ConsumerStatefulWidget {
  const _PosDevServerSheet();

  @override
  ConsumerState<_PosDevServerSheet> createState() => _PosDevServerSheetState();
}

class _PosDevServerSheetState extends ConsumerState<_PosDevServerSheet> {
  late final TextEditingController _urlController;
  String? _validationError;

  @override
  void initState() {
    super.initState();
    _urlController = TextEditingController(
      text: ref.read(posServerUrlControllerProvider).activeUrl,
    );
  }

  @override
  void dispose() {
    _urlController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final serverState = ref.watch(posServerUrlControllerProvider);
    final controller = ref.read(posServerUrlControllerProvider.notifier);

    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.xl,
        AppSpacing.md,
        AppSpacing.xl,
        MediaQuery.viewInsetsOf(context).bottom + AppSpacing.xl,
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
                child: Text(
                  'Dev Server Connection',
                  style: AppTypography.pageTitle(colors.textPrimary),
                ),
              ),
              IconButton(
                tooltip: 'Close',
                constraints: const BoxConstraints(
                  minWidth: AppTouchTarget.minSize,
                  minHeight: AppTouchTarget.minSize,
                ),
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close_rounded),
              ),
            ],
          ),
          Text(
            'Enter your Mac LAN backend URL (e.g. http://192.168.206.191:4000) to sign in from a phone on the same Wi-Fi.',
            style: AppTypography.caption(colors.textSecondary),
          ),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            key: const ValueKey<String>('pos-dev-server-url-input'),
            controller: _urlController,
            keyboardType: TextInputType.url,
            autocorrect: false,
            decoration: InputDecoration(
              labelText: 'Backend API Base URL',
              hintText: 'http://192.168.206.191:4000',
              prefixIcon: const Icon(Icons.dns_outlined),
              errorText: _validationError,
            ),
          ),
          if (serverState.lastTestMessage != null) ...<Widget>[
            const SizedBox(height: AppSpacing.sm),
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: serverState.lastTestOk == true ? colors.successSoft : colors.dangerSoft,
                borderRadius: BorderRadius.circular(AppRadius.sm),
                border: Border.all(
                  color: serverState.lastTestOk == true
                      ? colors.successBorder
                      : colors.dangerBorder,
                ),
              ),
              child: Text(
                serverState.lastTestMessage!,
                style: AppTypography.caption(
                  serverState.lastTestOk == true ? colors.success : colors.danger,
                ),
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          Row(
            children: <Widget>[
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: serverState.isTesting
                      ? null
                      : () => controller.testConnection(_urlController.text),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                    shape: AppRadius.pillShape,
                  ),
                  icon: serverState.isTesting
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.wifi_tethering_rounded, size: 18),
                  label: const Text('Test'),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: FilledButton.icon(
                  key: const ValueKey<String>('pos-dev-server-save-button'),
                  onPressed: () async {
                    final saved = await controller.saveUrl(_urlController.text);
                    if (!saved) {
                      setState(() {
                        _validationError = 'Enter a valid http:// or https:// URL';
                      });
                      return;
                    }
                    if (context.mounted) Navigator.of(context).pop();
                  },
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(AppTouchTarget.minSize),
                    shape: AppRadius.pillShape,
                  ),
                  icon: const Icon(Icons.check_rounded, size: 18),
                  label: const Text('Save URL'),
                ),
              ),
            ],
          ),
          if (serverState.isOverridden) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            TextButton(
              onPressed: () async {
                await controller.resetUrl();
                _urlController.text = ref.read(posServerUrlControllerProvider).activeUrl;
                setState(() => _validationError = null);
              },
              child: const Text('Reset to Default URL'),
            ),
          ],
        ],
      ),
    );
  }
}
