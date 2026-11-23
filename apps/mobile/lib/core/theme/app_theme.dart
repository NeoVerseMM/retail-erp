import 'package:material_ui/material_ui.dart';

import '../preferences/preferences_models.dart';
import 'app_tokens.dart';

extension AppThemeBuildContext on BuildContext {
  AppSemanticColors get appColors =>
      Theme.of(this).extension<AppSemanticColors>() ?? AppSemanticColors.light;

  bool get isMyanmarLocale => Localizations.maybeLocaleOf(this)?.languageCode == 'my';
}

abstract final class AppTheme {
  static ThemeData light({AppLocaleCode locale = AppLocaleCode.en}) =>
      _buildTheme(Brightness.light, AppSemanticColors.light, locale: locale);

  static ThemeData dark({AppLocaleCode locale = AppLocaleCode.en}) =>
      _buildTheme(Brightness.dark, AppSemanticColors.dark, locale: locale);

  static ThemeData _buildTheme(
    Brightness brightness,
    AppSemanticColors colors, {
    AppLocaleCode locale = AppLocaleCode.en,
  }) {
    final isDark = brightness == Brightness.dark;
    final isMyanmar = locale == AppLocaleCode.my;
    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: colors.primary,
      onPrimary: colors.onPrimary,
      secondary: colors.accent,
      onSecondary: isDark ? AppPalette.darkOnDanger : Colors.white,
      error: colors.danger,
      onError: colors.onDanger,
      surface: colors.surface,
      onSurface: colors.textPrimary,
      surfaceContainerHighest: colors.surfaceSubtle,
      outline: colors.controlBorder,
      outlineVariant: colors.border,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: colors.canvas,
      extensions: <ThemeExtension<dynamic>>[colors],
      cardTheme: CardThemeData(
        color: colors.surface,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: BorderSide(color: colors.border, width: 1),
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: colors.surface,
        foregroundColor: colors.textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleSpacing: 14,
        titleTextStyle: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
        shape: Border(bottom: BorderSide(color: colors.border, width: 1)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: colors.accentSoft,
        indicatorShape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
        ),
        height: isMyanmar ? 72 : 62,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        iconTheme: WidgetStateProperty.resolveWith<IconThemeData>((states) {
          if (states.contains(WidgetState.selected)) {
            return IconThemeData(color: colors.accent, size: 22);
          }
          return IconThemeData(color: colors.textMuted, size: 22);
        }),
        labelTextStyle: WidgetStateProperty.resolveWith<TextStyle>((states) {
          if (states.contains(WidgetState.selected)) {
            return AppTypography.label(colors.accent, myanmar: isMyanmar);
          }
          return AppTypography.caption(colors.textMuted, myanmar: isMyanmar);
        }),
      ),
      chipTheme: ChipThemeData(
        brightness: brightness,
        color: WidgetStateProperty.resolveWith<Color?>((states) {
          if (states.contains(WidgetState.selected)) {
            return colors.accentSoft;
          }
          return colors.surface;
        }),
        backgroundColor: colors.surface,
        selectedColor: colors.accentSoft,
        secondarySelectedColor: colors.accentSoft,
        checkmarkColor: colors.accent,
        deleteIconColor: colors.textSecondary,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        labelPadding: const EdgeInsets.symmetric(horizontal: 4),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.badge)),
        side: WidgetStateBorderSide.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return BorderSide(color: colors.accent, width: 1.5);
          }
          return BorderSide(
            color: isDark ? colors.border : colors.controlBorder.withValues(alpha: 0.55),
          );
        }),
        labelStyle: AppTypography.label(colors.textPrimary, myanmar: isMyanmar).copyWith(
          color: WidgetStateColor.resolveWith((states) {
            if (states.contains(WidgetState.selected)) {
              return colors.accent;
            }
            return colors.textPrimary;
          }),
        ),
        secondaryLabelStyle: AppTypography.label(colors.accent, myanmar: isMyanmar),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          backgroundColor: WidgetStateProperty.resolveWith<Color?>((states) {
            if (states.contains(WidgetState.selected)) {
              return colors.accentSoft;
            }
            return colors.surfaceSubtle;
          }),
          foregroundColor: WidgetStateProperty.resolveWith<Color?>((states) {
            if (states.contains(WidgetState.selected)) {
              return colors.accent;
            }
            return colors.textPrimary;
          }),
          side: WidgetStatePropertyAll(BorderSide(color: colors.border)),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.control)),
          ),
          textStyle: WidgetStateProperty.resolveWith<TextStyle>((states) {
            final fg = states.contains(WidgetState.selected) ? colors.accent : colors.textPrimary;
            return AppTypography.label(fg, myanmar: isMyanmar);
          }),
        ),
      ),
      dividerTheme: DividerThemeData(color: colors.border, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationTheme(
        isDense: true,
        filled: true,
        fillColor: colors.surfaceSubtle,
        constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        prefixIconConstraints: const BoxConstraints(
          minWidth: 42,
          minHeight: AppTouchTarget.minSize,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.accent, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.danger),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.danger, width: 1.5),
        ),
        hintStyle: AppTypography.body(colors.textMuted, myanmar: isMyanmar),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.sheet)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.sheet),
          side: BorderSide(color: colors.border),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: isDark ? colors.surfaceSubtle : colors.textPrimary,
        contentTextStyle: AppTypography.body(
          isDark ? colors.textPrimary : colors.onPrimary,
          myanmar: isMyanmar,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          side: isDark ? BorderSide(color: colors.border) : BorderSide.none,
        ),
      ),
      textTheme: TextTheme(
        headlineMedium: AppTypography.displayHero(colors.textPrimary, myanmar: isMyanmar),
        headlineSmall: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
        titleLarge: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
        titleMedium: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMyanmar),
        titleSmall: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
        bodyLarge: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
        bodyMedium: AppTypography.body(colors.textPrimary, myanmar: isMyanmar),
        labelLarge: AppTypography.label(colors.textPrimary, myanmar: isMyanmar),
        bodySmall: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
      ),
    );
  }
}
