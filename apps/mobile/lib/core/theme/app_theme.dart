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
      onSecondary: isDark ? AppPalette.darkOnPrimary : Colors.white,
      error: colors.danger,
      onError: colors.onDanger,
      surface: colors.surface,
      onSurface: colors.textPrimary,
      surfaceContainerHighest: colors.surfaceSubtle,
      outline: colors.controlBorder,
      outlineVariant: colors.controlBorder,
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
        titleTextStyle: AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
        shape: Border(bottom: BorderSide(color: colors.border, width: 1)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colors.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: colors.accentSoft,
        height: isMyanmar ? 92 : 80,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        iconTheme: WidgetStateProperty.resolveWith<IconThemeData>((states) {
          if (states.contains(WidgetState.selected)) {
            return IconThemeData(color: colors.accent, size: 24);
          }
          return IconThemeData(color: colors.textSecondary, size: 24);
        }),
        labelTextStyle: WidgetStateProperty.resolveWith<TextStyle>((states) {
          if (states.contains(WidgetState.selected)) {
            return AppTypography.label(colors.accent, myanmar: isMyanmar);
          }
          return AppTypography.caption(colors.textSecondary, myanmar: isMyanmar);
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
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.badge)),
        side: WidgetStateBorderSide.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return BorderSide(color: colors.accent, width: 2.0);
          }
          return BorderSide(color: colors.controlBorder);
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
      dividerTheme: DividerThemeData(color: colors.border, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: colors.surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.md,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.controlBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: colors.controlBorder),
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
